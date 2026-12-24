import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configuredModels, type Model, withFallback } from "@/agent/model";
import { failing, scripted } from "./scripted";

beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const read = <T>(stream: ReadableStream<T>) => stream as unknown as AsyncIterable<T>;

const options = { prompt: [] } as Parameters<Model["doStream"]>[0];

async function answer(model: Model) {
  const { stream } = await model.doStream(options);
  let text = "";
  for await (const part of read(stream)) if (part.type === "text-delta") text += part.delta;
  return text;
}

describe("withFallback", () => {
  it("uses the first model that works, and says which", async () => {
    const used: string[] = [];
    const models = [failing(new Error("429")), scripted("hello")];
    expect(await answer(withFallback(models, (id) => used.push(id)))).toBe("hello");
    expect(used).toEqual(["scripted"]);
  });

  it("moves on from an empty reply", async () => {
    expect(await answer(withFallback([scripted(""), scripted("hello")]))).toBe("hello");
  });

  it("tries everything twice, then gives up", async () => {
    const down = failing(new Error("down"));
    await expect(answer(withFallback([down], undefined, 1))).rejects.toThrow("No AI model");
    expect(down.doStreamCalls).toHaveLength(2);
  });

  it("keeps every part of the reply in order", async () => {
    const { stream } = await withFallback([scripted("hello")]).doStream(options);
    const types = [];
    for await (const part of read(stream)) types.push(part.type);
    expect(types).toEqual(["text-start", "text-delta", "text-end", "finish"]);
  });
});

describe("configuredModels", () => {
  const ids = (env: Record<string, string>) => configuredModels(env).map((model) => model.modelId);

  it("skips providers without a key", () => {
    expect(ids({ GROQ_API_KEY: "x" })).toEqual(["openai/gpt-oss-120b"]);
    expect(ids({ GEMINI_API_KEY: "x" })).toHaveLength(2);
    expect(ids({})).toEqual([]);
  });

  it("can be changed without a code change", () => {
    const env = { GEMINI_API_KEY: "x", GROQ_API_KEY: "x", GENIE_MODELS: "groq:a/b, google:c" };
    expect(ids(env)).toEqual(["a/b", "c"]);
    expect(() => ids({ GENIE_MODELS: "grok:x" })).toThrow("unknown provider");
  });
});
