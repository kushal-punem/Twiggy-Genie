import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";

export type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type StreamResult = Awaited<ReturnType<Model["doStream"]>>;
type StreamPart = StreamResult["stream"] extends ReadableStream<infer Part> ? Part : never;

/** Each model has its own free daily limit, so a second Gemini model doubles what we have. */
const DEFAULT_MODELS =
  "google:gemini-3.5-flash-lite,google:gemini-3.1-flash-lite,groq:openai/gpt-oss-120b";
const FIRST_OUTPUT_MS = 10_000;
const SECOND_ROUND_MS = 5_000;

export function configuredModels(env: Record<string, string | undefined> = process.env): Model[] {
  const google = createGoogleGenerativeAI({ apiKey: env.GEMINI_API_KEY });
  const groq = createGroq({ apiKey: env.GROQ_API_KEY });
  return (env.GENIE_MODELS || DEFAULT_MODELS).split(",").flatMap((entry): Model[] => {
    const [provider, ...rest] = entry.trim().split(":");
    const id = rest.join(":");
    if (provider === "google") return env.GEMINI_API_KEY ? [google(id)] : [];
    if (provider === "groq") return env.GROQ_API_KEY ? [groq(id)] : [];
    throw new Error(`GENIE_MODELS has an unknown provider: ${provider}`);
  });
}

export class ModelsUnavailable extends Error {}

/**
 * One model that tries each of ours in turn, then all of them once more after a pause. It moves
 * on only until the first word or tool call arrives, so a reply never mixes two models.
 */
export function withFallback(
  models: Model[],
  onUse: (modelId: string) => void = () => {},
  pauseMs = SECOND_ROUND_MS,
): Model {
  return {
    specificationVersion: "v4",
    provider: "twiggy",
    modelId: "genie",
    supportedUrls: {},
    doGenerate() {
      throw new Error("Genie only streams.");
    },
    async doStream(options) {
      for (const round of [1, 2]) {
        if (round === 2) await new Promise((resolve) => setTimeout(resolve, pauseMs));
        for (const model of models) {
          try {
            const result = await startStream(model, options);
            onUse(model.modelId);
            return result;
          } catch (error) {
            if (options.abortSignal?.aborted) throw error;
            const { statusCode, message } = error as { statusCode?: number; message?: string };
            console.warn(
              JSON.stringify({
                event: "model_failed",
                model: model.modelId,
                status: statusCode,
                reason: message?.slice(0, 200),
              }),
            );
          }
        }
      }
      throw new ModelsUnavailable("No AI model is available.");
    },
  };
}

/** Starts a reply and waits for its first real output, so an empty or failed one can be retried. */
async function startStream(
  model: Model,
  options: Parameters<Model["doStream"]>[0],
): Promise<StreamResult> {
  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(new Error("The model took too long to start.")),
    FIRST_OUTPUT_MS,
  );
  const signals = [timeout.signal, ...(options.abortSignal ? [options.abortSignal] : [])];
  try {
    const result = await model.doStream({ ...options, abortSignal: AbortSignal.any(signals) });
    const reader = result.stream.getReader();
    const held: StreamPart[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done || value.type === "finish") throw new Error("The model sent an empty reply.");
      if (value.type === "error") throw value.error;
      held.push(value);
      if (value.type === "tool-call" || (value.type === "text-delta" && value.delta.trim())) break;
    }
    const stream = new ReadableStream<StreamPart>({
      start(controller) {
        for (const part of held) controller.enqueue(part);
      },
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    });
    return { ...result, stream };
  } finally {
    clearTimeout(timer);
  }
}
