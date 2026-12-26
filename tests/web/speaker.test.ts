import { describe, expect, it, vi } from "vitest";
import { canSpeak, createSpeaker, type Mouth, pickVoice, SPEAKER_NOTICE } from "@/web/speaker";

const voices = (...langs: string[]) => langs.map((lang) => ({ lang }) as SpeechSynthesisVoice);
const ENGLISH = "Your total is ₹272. Shall I place the order?";
const HINGLISH = "Aapka total ₹272 hai. Kya order kar doon?";

function setUp(changes: Partial<Mouth> = {}) {
  let time = 0;
  const playing = () => ({ done: Promise.resolve(), stop: vi.fn() });
  const mouth = {
    playGroq: vi.fn(async () => playing()),
    voices: () => voices("en-US", "hi-IN"),
    playBrowser: vi.fn(playing),
    now: () => time,
    ...changes,
  };
  const speaking: (string | null)[] = [];
  const notices: (string | null)[] = [];
  const speaker = createSpeaker(mouth, {
    onSpeaking: (id) => speaking.push(id),
    onNotice: (notice) => notices.push(notice),
  });
  return { mouth, speaker, speaking, notices, wait: (ms: number) => (time += ms) };
}
const down = () => vi.fn(async () => Promise.reject(new Error("503")));

describe("pickVoice", () => {
  it("never reads Hindi or Hinglish with a foreign voice", () => {
    expect(pickVoice("Hinglish", voices("en-US", "en-GB"))).toBeNull();
    expect(pickVoice("Hindi", voices("en-IN"))).toBeNull();
    expect(pickVoice("Hinglish", voices("en-US", "en_IN"))?.lang).toBe("en_IN");
    expect(pickVoice("English", voices("fr-FR", "en-US"))?.lang).toBe("en-US");
  });
});

describe("canSpeak", () => {
  it("offers English through Groq, and Hindi only with a voice for it", () => {
    const { mouth } = setUp({ voices: () => [] });
    expect(canSpeak(ENGLISH, mouth)).toBe(true);
    expect(canSpeak(HINGLISH, mouth)).toBe(false);
    expect(canSpeak(ENGLISH, { ...mouth, playGroq: null })).toBe(false);
  });
});

describe("reading aloud", () => {
  it("uses Groq for English and says rupees", async () => {
    const { mouth, speaker, speaking, notices } = setUp();
    await speaker.speak("m1", ENGLISH);
    expect(mouth.playGroq).toHaveBeenCalledWith(
      ["Your total is 272 rupees. Shall I place the order?"],
      expect.anything(),
    );
    expect(mouth.playBrowser).not.toHaveBeenCalled();
    expect(speaking).toEqual([null, "m1", null]);
    expect(notices).toEqual([null]);
  });

  it("uses the browser for Hinglish, straight away and without a notice", () => {
    const { mouth, speaker, notices } = setUp();
    void speaker.speak("m1", HINGLISH);
    // Safari speaks only while it handles the tap, so this can't wait.
    expect(mouth.playBrowser).toHaveBeenCalledWith(expect.any(String), { lang: "hi-IN" });
    expect(mouth.playGroq).not.toHaveBeenCalled();
    expect(notices).toEqual([null]);
  });

  it("switches with a notice when Groq fails, and tries Groq again later", async () => {
    const { mouth, speaker, notices, wait } = setUp({ playGroq: down() });
    await speaker.speak("m1", ENGLISH);
    expect(notices.at(-1)).toBe(SPEAKER_NOTICE.switched);
    expect(mouth.playBrowser).toHaveBeenCalledTimes(1);
    await speaker.speak("m2", ENGLISH);
    expect(mouth.playGroq).toHaveBeenCalledTimes(1);
    expect(notices.at(-1)).toBeNull();
    wait(5 * 60_000);
    await speaker.speak("m3", ENGLISH);
    expect(mouth.playGroq).toHaveBeenCalledTimes(2);
  });

  it("says so when nothing can read it", async () => {
    const { speaker, notices, speaking } = setUp({ playGroq: down(), voices: () => [] });
    await speaker.speak("m1", ENGLISH);
    expect(notices.at(-1)).toBe(SPEAKER_NOTICE.unavailable);
    expect(speaking.at(-1)).toBeNull();
  });

  it("keeps long replies away from Groq's small daily limit", async () => {
    const { mouth, speaker } = setUp();
    await speaker.speak("m1", "This is one more sentence about dinner. ".repeat(25));
    expect(mouth.playGroq).not.toHaveBeenCalled();
    expect(mouth.playBrowser).toHaveBeenCalled();
  });

  it("stays silent when stopped while Groq is still working", async () => {
    let finish: (playing: { done: Promise<void>; stop(): void }) => void = () => {};
    const { mouth, speaker, speaking } = setUp({
      playGroq: () => new Promise((resolve) => (finish = resolve)),
    });
    const reading = speaker.speak("m1", ENGLISH);
    speaker.stop();
    const late = { done: Promise.resolve(), stop: vi.fn() };
    finish(late);
    await reading;
    expect(late.stop).toHaveBeenCalled();
    expect(mouth.playBrowser).not.toHaveBeenCalled();
    expect(speaking.at(-1)).toBeNull();
  });
});
