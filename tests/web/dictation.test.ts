import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDictation, type Ears, NOTICE, type Recognition } from "@/web/dictation";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const named = (name: string) => Object.assign(new Error(name), { name });

/** A browser where everything works, unless a test takes something away. */
function setUp(changes: Partial<Ears> = {}) {
  const recorder = {
    stop: vi.fn(async (): Promise<Blob | null> => new Blob(["x"])),
    cancel: vi.fn(),
  };
  const recognition: Recognition = {
    lang: "",
    start: vi.fn(),
    stop: vi.fn(() => recognition.onend?.()),
    abort: vi.fn(),
    onresult: null,
    onerror: null,
    onend: null,
  };
  const ears = {
    record: vi.fn(async () => recorder),
    recognise: vi.fn(() => recognition),
    transcribe: vi.fn(async () => " masala dosa "),
    now: Date.now,
    ...changes,
  };
  const log = { states: [] as string[], notices: [] as (string | null)[], texts: [] as string[] };
  const dictation = createDictation(ears, {
    onState: (state) => log.states.push(state),
    onNotice: (notice) => log.notices.push(notice),
    onText: (text) => log.texts.push(text),
  });
  const say = async () => {
    dictation.toggle("English");
    await vi.advanceTimersByTimeAsync(2000);
    dictation.toggle("English");
    await vi.advanceTimersByTimeAsync(0);
  };
  return { ears, recorder, recognition, dictation, say, ...log };
}

const down = () => vi.fn(async () => Promise.reject(new Error("503")));

describe("dictation with Gemini", () => {
  it("records, then hands over the words without any notice", async () => {
    const { say, texts, states, notices } = setUp();
    await say();
    expect(texts).toEqual(["masala dosa"]);
    expect(states).toEqual(["starting", "listening", "transcribing", "idle"]);
    expect(notices).toEqual([null]);
  });

  it("stops by itself after 30 seconds", async () => {
    const { dictation, texts } = setUp();
    dictation.toggle("English");
    await vi.advanceTimersByTimeAsync(29_000);
    expect(texts).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(texts).toEqual(["masala dosa"]);
  });

  it("says when it heard nothing", async () => {
    const { say, texts, notices } = setUp({ transcribe: async () => " " });
    await say();
    expect(texts).toEqual([]);
    expect(notices.at(-1)).toBe(NOTICE.nothing);
  });

  it("spends no request on silence", async () => {
    const { say, recorder, ears, texts, notices } = setUp();
    recorder.stop.mockResolvedValueOnce(null);
    await say();
    expect(ears.transcribe).not.toHaveBeenCalled();
    expect(texts).toEqual([]);
    expect(notices.at(-1)).toBe(NOTICE.nothing);
  });

  it("spends no request on an accidental tap", async () => {
    const { dictation, ears, recorder, notices } = setUp();
    dictation.toggle("English");
    await vi.advanceTimersByTimeAsync(100);
    dictation.toggle("English");
    expect(ears.transcribe).not.toHaveBeenCalled();
    expect(recorder.cancel).toHaveBeenCalled();
    expect(notices.at(-1)).toBe(NOTICE.nothing);
  });

  it.each([
    ["NotAllowedError", NOTICE.blocked],
    ["NotFoundError", NOTICE.noMicrophone],
    ["NotReadableError", NOTICE.busy],
  ])("explains %s from the microphone", async (name, notice) => {
    const { say, notices, states } = setUp({ record: () => Promise.reject(named(name)) });
    await say();
    expect(notices).toContain(notice);
    expect(states.at(-1)).toBe("idle");
  });

  it("lets go of the microphone when the page closes, even while it is being opened", async () => {
    const first = setUp();
    first.dictation.toggle("English");
    await vi.advanceTimersByTimeAsync(0);
    first.dictation.close();
    expect(first.recorder.cancel).toHaveBeenCalled();
    const second = setUp();
    second.dictation.toggle("English");
    second.dictation.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(second.recorder.cancel).toHaveBeenCalled();
  });
});

describe("dictation when Gemini fails", () => {
  it("switches to the browser with a notice, and goes back after five minutes", async () => {
    const { say, ears, recognition, dictation, notices, texts } = setUp({ transcribe: down() });
    await say();
    expect(notices.at(-1)).toBe(NOTICE.switched);

    dictation.toggle("Hindi");
    expect(recognition.start).toHaveBeenCalled();
    expect(recognition.lang).toBe("hi-IN");
    recognition.onresult!({ results: [[{ transcript: "डोसा" }]] });
    recognition.onend!();
    expect(texts).toEqual(["डोसा"]);
    expect(ears.record).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5 * 60_000);
    dictation.toggle("English");
    expect(ears.record).toHaveBeenCalledTimes(2);
  });

  it("says it is busy where the browser can't take over, and still tries again", async () => {
    const { say, ears, notices } = setUp({ transcribe: down(), recognise: null });
    await say();
    expect(notices.at(-1)).toBe(NOTICE.busy);
    await say();
    expect(ears.record).toHaveBeenCalledTimes(2);
  });
});

describe("dictation with the browser's own recognition", () => {
  it("is used from the start where recording isn't possible", () => {
    const { dictation, recognition } = setUp({ record: null });
    dictation.toggle("Hinglish");
    expect(recognition.start).toHaveBeenCalled();
    expect(recognition.lang).toBe("en-IN");
  });

  it.each([
    ["not-allowed", NOTICE.blocked],
    ["audio-capture", NOTICE.noMicrophone],
    ["network", NOTICE.busy],
    ["no-speech", NOTICE.nothing],
  ])("explains %s", (error, notice) => {
    const { dictation, recognition, notices, states } = setUp({ record: null });
    dictation.toggle("English");
    recognition.onerror!({ error });
    recognition.onend!();
    expect(notices.at(-1)).toBe(notice);
    expect(states.at(-1)).toBe("idle");
  });

  it("says when neither way works", () => {
    const { dictation, notices } = setUp({ record: null, recognise: null });
    dictation.toggle("English");
    expect(notices.at(-1)).toBe(NOTICE.unsupported);
  });
});
