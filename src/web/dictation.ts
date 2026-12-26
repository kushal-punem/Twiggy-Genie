import type { Language } from "@/agent/language";

export type Dictation = "idle" | "starting" | "listening" | "transcribing";

/** The parts of a browser's own speech recognition that we use. TypeScript doesn't know it. */
export type Recognition = {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

/** What dictation needs from the browser. Null means the browser can't do it. */
export type Ears = {
  record: (() => Promise<Recorder>) | null;
  recognise: (() => Recognition) | null;
  /** Our server, which asks Gemini. Rejects on any failure. */
  transcribe: (audio: Blob) => Promise<string>;
  now: () => number;
};
/** Stopping gives the recording, or null when nobody spoke. */
export type Recorder = { stop(): Promise<Blob | null>; cancel(): void };

export const NOTICE = {
  unsupported:
    "Voice input isn't supported in this browser. Try the latest Chrome, Edge or Safari, or type.",
  switched: "Switched to your browser's voice input. Tap the microphone and say that again.",
  busy: "Voice input is busy right now. Please type, or try again in a few minutes.",
  blocked: "Allow the microphone in your browser settings to use voice.",
  noMicrophone: "No microphone was found. Connect one, or type.",
  nothing: "I didn't catch that. Please try again.",
};

const MAX_MS = 30_000;
/** Shorter than any word: a tap by mistake, which shouldn't cost a request. */
const MIN_MS = 400;
/** How long to stay with the browser's own recognition after Gemini failed. */
const PAUSE_MS = 5 * 60_000;

export const canDictate = ({ record, recognise }: Ears) => Boolean(record ?? recognise);

function microphoneNotice(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return NOTICE.blocked;
  if (name === "NotFoundError") return NOTICE.noMicrophone;
  return NOTICE.busy;
}

type Options = {
  onState: (state: Dictation) => void;
  onNotice: (notice: string | null) => void;
  /** The words, for the message box. They are never sent without the user pressing Send. */
  onText: (text: string) => void;
};

/**
 * Speech to text: Gemini first, and the browser's own recognition for a while after it fails.
 * The browser can't take over a finished recording, so the user has to say it again.
 */
export function createDictation(ears: Ears, { onState, onNotice, onText }: Options) {
  let state: Dictation = "idle";
  let pausedUntil = 0;
  let recorder: Recorder | null = null;
  let startedAt = 0;
  let recognition: Recognition | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const setState = (next: Dictation) => {
    state = next;
    if (!closed) onState(next);
  };
  const finish = (text: string) => {
    if (closed) return;
    if (text.trim()) onText(text.trim());
    else onNotice(NOTICE.nothing);
  };

  async function startRecording(record: () => Promise<Recorder>) {
    setState("starting");
    try {
      const started = await record();
      if (closed) return started.cancel();
      recorder = started;
    } catch (error) {
      onNotice(microphoneNotice(error));
      return setState("idle");
    }
    startedAt = ears.now();
    setState("listening");
    timer = setTimeout(stop, MAX_MS);
  }

  async function finishRecording(current: Recorder) {
    recorder = null;
    clearTimeout(timer);
    if (ears.now() - startedAt < MIN_MS) {
      current.cancel();
      onNotice(NOTICE.nothing);
      return setState("idle");
    }
    setState("transcribing");
    try {
      const audio = await current.stop();
      finish(audio ? await ears.transcribe(audio) : "");
    } catch {
      pausedUntil = ears.now() + PAUSE_MS;
      if (!closed) onNotice(ears.recognise ? NOTICE.switched : NOTICE.busy);
    }
    setState("idle");
  }

  function startRecognising(recognise: () => Recognition, language: Language) {
    const current = recognise();
    let heard = "";
    let failure: string | null = null;
    current.lang = language === "Hindi" ? "hi-IN" : "en-IN";
    current.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0].transcript).join(" ");
    };
    current.onerror = ({ error }) => {
      if (error === "not-allowed") failure = NOTICE.blocked;
      else if (error === "audio-capture") failure = NOTICE.noMicrophone;
      else if (error !== "no-speech" && error !== "aborted") failure = NOTICE.busy;
    };
    current.onend = () => {
      clearTimeout(timer);
      recognition = null;
      if (failure && !closed) onNotice(failure);
      else finish(heard);
      setState("idle");
    };
    try {
      current.start();
    } catch {
      onNotice(NOTICE.busy);
      return;
    }
    recognition = current;
    setState("listening");
    timer = setTimeout(stop, MAX_MS);
  }

  function start(language: Language) {
    if (state !== "idle") return;
    onNotice(null);
    const { record, recognise } = ears;
    const paused = ears.now() < pausedUntil;
    if (record && !(paused && recognise)) void startRecording(record);
    else if (recognise) startRecognising(recognise, language);
    else onNotice(NOTICE.unsupported);
  }

  function stop() {
    if (recorder) void finishRecording(recorder);
    else recognition?.stop();
  }

  return {
    toggle: (language: Language) => (state === "idle" ? start(language) : stop()),
    /** Lets go of the microphone when the page moves on. */
    close() {
      closed = true;
      clearTimeout(timer);
      recorder?.cancel();
      recognition?.abort();
    },
  };
}
