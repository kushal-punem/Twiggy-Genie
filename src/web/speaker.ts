import type { Language } from "@/agent/language";
import { languageToSpeak, splitSpeech, toSpeech } from "@/voice/text";

type Voice = Pick<SpeechSynthesisVoice, "lang">;
export type Playing = { done: Promise<void>; stop(): void };

/** What reading aloud needs from the browser. */
export type Mouth = {
  /** Plays English text in Groq's voice. Rejects before any sound if a piece is missing. */
  playGroq: ((pieces: string[], signal: AbortSignal) => Promise<Playing>) | null;
  voices: () => SpeechSynthesisVoice[];
  playBrowser: (text: string, voice: SpeechSynthesisVoice) => Playing;
  now: () => number;
};

export const SPEAKER_NOTICE = {
  switched: "Switched to your browser's voice for reading aloud.",
  unavailable: "Reading aloud isn't available right now.",
};

const PAUSE_MS = 5 * 60_000;
/** Groq's free voice allows only about 100 pieces a day, so long replies use the browser. */
const MAX_PIECES = 3;

/** In order of preference. An American voice can't read Hinglish, so there it is left out. */
const LOCALES: Record<Language, string[]> = {
  English: ["en-in", "en"],
  Hinglish: ["hi-in", "en-in"],
  Hindi: ["hi"],
};

export function pickVoice<V extends Voice>(language: Language, voices: V[]): V | null {
  for (const locale of LOCALES[language]) {
    // Android writes en_IN.
    const found = voices.find(({ lang }) =>
      lang.toLowerCase().replace("_", "-").startsWith(locale),
    );
    if (found) return found;
  }
  return null;
}

/** Whether to offer reading this text aloud at all. */
export function canSpeak(text: string, { playGroq, voices }: Pick<Mouth, "playGroq" | "voices">) {
  const language = languageToSpeak(text);
  if (language === "English" && playGroq) return true;
  return pickVoice(language, voices()) !== null;
}

type Options = {
  onSpeaking: (id: string | null) => void;
  onNotice: (notice: string | null) => void;
};

/** Text to speech: Groq for English, and the browser for Hindi, Hinglish and after a failure. */
export function createSpeaker(mouth: Mouth, { onSpeaking, onNotice }: Options) {
  let pausedUntil = 0;
  let current: AbortController | null = null;

  function stop() {
    current?.abort();
    current = null;
    onSpeaking(null);
  }

  async function groqVoice(text: string, signal: AbortSignal) {
    const pieces = splitSpeech(text);
    const usable = mouth.playGroq && pieces.length <= MAX_PIECES && mouth.now() >= pausedUntil;
    if (!usable) return null;
    try {
      return await mouth.playGroq!(pieces, signal);
    } catch {
      if (signal.aborted) return null;
      pausedUntil = mouth.now() + PAUSE_MS;
      return "failed" as const;
    }
  }

  async function speak(id: string, original: string) {
    stop();
    onNotice(null);
    const mine = new AbortController();
    current = mine;
    onSpeaking(id);
    const text = toSpeech(original);
    const language = languageToSpeak(original);
    // No await before the browser's voice when Groq isn't tried: Safari speaks only on a tap.
    const groq = language === "English" ? await groqVoice(text, mine.signal) : null;
    if (mine.signal.aborted) {
      if (groq && groq !== "failed") groq.stop();
      return;
    }
    let playing = groq === "failed" ? null : groq;
    if (!playing) {
      const voice = pickVoice(language, mouth.voices());
      if (!voice) {
        onNotice(SPEAKER_NOTICE.unavailable);
        return stop();
      }
      if (groq === "failed") onNotice(SPEAKER_NOTICE.switched);
      playing = mouth.playBrowser(text, voice);
    }
    mine.signal.addEventListener("abort", () => playing.stop());
    try {
      await playing.done;
    } catch {
      if (!mine.signal.aborted) onNotice(SPEAKER_NOTICE.unavailable);
    }
    if (current === mine) stop();
  }

  return { speak, stop };
}
