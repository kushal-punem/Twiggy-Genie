import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { Model } from "@/agent/model";

export type Move = string | { tool: string; input?: object }[];

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/** A model that makes these moves in order, whatever it is told. Text ends a turn. */
export function scripted(...moves: Move[]) {
  const model = new MockLanguageModelV4({
    modelId: "scripted",
    doStream: async () => {
      const move = moves.shift() ?? "Done.";
      const isText = typeof move === "string";
      return {
        stream: simulateReadableStream({
          chunks: [
            ...(isText
              ? ([
                  { type: "text-start", id: "t" },
                  { type: "text-delta", id: "t", delta: move },
                  { type: "text-end", id: "t" },
                ] as const)
              : move.map(({ tool, input = {} }) => ({
                  type: "tool-call" as const,
                  toolCallId: crypto.randomUUID(),
                  toolName: tool,
                  input: JSON.stringify(input),
                }))),
            {
              type: "finish" as const,
              finishReason: { unified: isText ? "stop" : "tool-calls", raw: undefined } as const,
              usage,
            },
          ],
        }),
      };
    },
  });
  return model as MockLanguageModelV4 & Model;
}

export const failing = (error: Error) =>
  new MockLanguageModelV4({
    modelId: "failing",
    doStream: async () => {
      throw error;
    },
  }) as MockLanguageModelV4 & Model;
