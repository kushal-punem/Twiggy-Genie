import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  isToolUIPart,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { chatMessages } from "../db/schema";
import { getProfile } from "../domain/accounts";
import { viewCart } from "../domain/cart";
import { mealFor } from "../domain/mealtime";
import { approvedConfirmation, pendingConfirmation, textOf } from "./gate";
import { configuredModels, type Model, withFallback } from "./model";
import { replyLanguage } from "./language";
import { lastOffers } from "./offers";
import { languageNote, systemPrompt } from "./prompt";
import { asksForSuggestion } from "./suggestion";
import { genieTools } from "./tools";

export const chatInput = z.strictObject({ message: z.string().trim().min(1).max(1000) });

/** Stops a confused model from calling tools forever. The last step must answer in words. */
const MAX_STEPS = 8;
const MODEL_HISTORY = 12;
const SHOWN_HISTORY = 100;
const APOLOGY =
  "I can't reach my AI models right now, so I haven't done anything more. Your cart is saved. Please try again in a minute.";

/** What a reply took, for the eval report. */
export type GenieMetadata = {
  models: string[];
  steps: number;
  inputTokens: number;
  outputTokens: number;
  ms: number;
};
export type GenieMessage = UIMessage<GenieMetadata>;

export async function loadChat(db: Db, userId: string, limit = SHOWN_HISTORY) {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.userId, userId))
    .orderBy(desc(chatMessages.createdAt), asc(chatMessages.role))
    .limit(limit);
  return rows.reverse().map(({ id, role, parts }): GenieMessage => ({
    id,
    role,
    parts: parts as GenieMessage["parts"],
  }));
}

export async function clearChat(db: Db, userId: string) {
  await db.delete(chatMessages).where(eq(chatMessages.userId, userId));
}

/** Tool calls, and the step markers that keep them in order. Reasoning is dropped. */
const isToolStep = (part: GenieMessage["parts"][number]) =>
  isToolUIPart(part) || part.type === "step-start";

/** Keeps tool results only for the last two replies. Older ones cost tokens and are out of date. */
function trimHistory(history: GenieMessage[]) {
  const recent = history.filter(({ role }) => role === "assistant").slice(-2);
  return history
    .map((message) => ({
      ...message,
      parts: message.parts.filter(
        (part) => part.type === "text" || (isToolStep(part) && recent.includes(message)),
      ),
    }))
    .filter(({ parts }) => parts.length > 0);
}

/**
 * One turn of the chat. History comes from the database, never from the browser, because the
 * gate relies on it to know what the user was really shown.
 */
export async function chat(
  db: Db,
  userId: string,
  text: string,
  models?: Model[],
  now = new Date(),
) {
  const started = performance.now();
  const [history, profile, cart] = await Promise.all([
    loadChat(db, userId, MODEL_HISTORY),
    getProfile(db, userId),
    viewCart(db, userId),
  ]);
  const approvedId = approvedConfirmation(history, text);
  const tools = await genieTools(userId, approvedId);
  const withoutPlace = Object.keys(tools).filter((name) => name !== "place_order");

  const [{ id }] = await db
    .insert(chatMessages)
    .values({ userId, role: "user", parts: [{ type: "text", text }] })
    .returning({ id: chatMessages.id });
  const earlier = trimHistory(history);
  const newest = (words: string): GenieMessage => ({
    id,
    role: "user",
    parts: [{ type: "text", text: words }],
  });
  const messages = [...earlier, newest(text)];
  const language = replyLanguage(messages.filter(({ role }) => role === "user").map(textOf));
  const meal = approvedId === null && asksForSuggestion(text) ? mealFor(text, now) : null;
  const forModels = [...earlier, newest(text + languageNote(language))];

  const used = new Set<string>();
  const result = streamText({
    model: withFallback(models ?? configuredModels(), (modelId) => used.add(modelId)),
    instructions: systemPrompt({
      profile,
      cart,
      approved: approvedId !== null,
      awaitingYes: pendingConfirmation(history) !== null,
      offers: lastOffers(history),
      language,
      meal,
    }),
    messages: await convertToModelMessages(forModels, { tools, ignoreIncompleteToolCalls: true }),
    tools,
    temperature: 0.2,
    // Our own fallback already retries.
    maxRetries: 0,
    timeout: { totalMs: 120_000, chunkMs: 20_000 },
    stopWhen: isStepCount(MAX_STEPS),
    prepareStep: ({ stepNumber }) => {
      // The only moment the model can order: the first step after a real yes.
      if (approvedId !== null && stepNumber === 0) {
        return { toolChoice: { type: "tool", toolName: "place_order" } };
      }
      // Asked for ideas in the middle of a chat, a model once made up dishes instead of searching.
      if (meal && stepNumber === 0) {
        return {
          activeTools: withoutPlace,
          toolChoice: { type: "tool", toolName: "search_restaurants" },
        };
      }
      if (stepNumber === MAX_STEPS - 1) return { activeTools: withoutPlace, toolChoice: "none" };
      return { activeTools: withoutPlace };
    },
    onError: ({ error }) => console.error("Genie failed:", error),
  });

  let steps = 0;
  return createUIMessageStreamResponse({
    // Finish and save the reply even if the browser goes away halfway.
    consumeSseStream: consumeStream,
    stream: toUIMessageStream<typeof tools, GenieMessage>({
      stream: result.stream,
      originalMessages: messages,
      generateMessageId: () => crypto.randomUUID(),
      sendReasoning: false,
      onError: () => APOLOGY,
      messageMetadata: ({ part }) => {
        if (part.type === "finish-step") steps += 1;
        if (part.type !== "finish") return undefined;
        const ms = Math.round(performance.now() - started);
        const { inputTokens = 0, outputTokens = 0 } = part.totalUsage;
        return { models: [...used], steps, inputTokens, outputTokens, ms };
      },
      onEnd: async ({ responseMessage }) => {
        const parts = responseMessage.parts.filter(
          (part) => part.type === "text" || isToolStep(part),
        );
        if (parts.length > 0) {
          await db.insert(chatMessages).values({ userId, role: "assistant", parts });
        }
      },
    }),
  });
}
