import { ApiError } from "./api";
import type { Ears, Recognition, Recorder } from "./dictation";
import { isSilent, SAMPLE_RATE, toWav } from "./recording";
import type { Mouth, Playing } from "./speaker";

/** The sound itself, whatever format this browser records in. */
async function samplesOf(recorded: Blob) {
  const decoder = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  return (await decoder.decodeAudioData(await recorded.arrayBuffer())).getChannelData(0);
}

async function record(): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  try {
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.start();
    const stop = () => {
      if (recorder.state !== "inactive") recorder.stop();
    };
    return {
      async stop() {
        stop();
        await stopped;
        release();
        const samples = await samplesOf(new Blob(chunks, { type: recorder.mimeType }));
        return isSilent(samples) ? null : toWav(samples);
      },
      cancel() {
        stop();
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

async function voiceApi(path: string, body: BodyInit, type: string, signal?: AbortSignal) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": type },
    body,
    signal,
  });
  if (!response.ok) throw new ApiError("Voice failed.", response.status);
  return response;
}

async function transcribe(audio: Blob) {
  const response = await voiceApi("/api/voice/transcribe", audio, audio.type);
  return ((await response.json()) as { text: string }).text;
}

/** Checks what this browser can do, never its name. */
export function browserEars(): Ears {
  const scope = window as unknown as Record<string, (new () => Recognition) | undefined>;
  const Recogniser = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  const canRecord = "MediaRecorder" in window && Boolean(navigator.mediaDevices?.getUserMedia);
  return {
    record: canRecord ? record : null,
    recognise: Recogniser ? () => new Recogniser() : null,
    transcribe,
    now: Date.now,
  };
}

/** Replies already fetched, so playing one again costs none of the daily limit. */
const fetched = new Map<string, ArrayBuffer>();

async function speech(text: string, signal: AbortSignal) {
  const saved = fetched.get(text);
  if (saved) return saved;
  const body = JSON.stringify({ text });
  const response = await voiceApi("/api/voice/speech", body, "application/json", signal);
  const audio = await response.arrayBuffer();
  fetched.set(text, audio);
  return audio;
}

let context: AudioContext | undefined;

async function playGroq(pieces: string[], signal: AbortSignal): Promise<Playing> {
  // Made and woken before any waiting, because browsers allow sound only from a tap.
  const audio = (context ??= new AudioContext());
  void audio.resume();
  const buffers = await Promise.all(
    pieces.map(async (piece) =>
      // Decoding empties the buffer, so it gets a copy.
      audio.decodeAudioData((await speech(piece, signal)).slice(0)),
    ),
  );
  let at = audio.currentTime;
  const sources = buffers.map((buffer) => {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start(at);
    at += buffer.duration;
    return source;
  });
  return {
    done: new Promise((resolve) => {
      sources.at(-1)!.onended = () => resolve();
    }),
    stop: () => sources.forEach((source) => source.stop()),
  };
}

function playBrowser(text: string, voice: SpeechSynthesisVoice): Playing {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  const done = new Promise<void>((resolve, reject) => {
    utterance.onend = () => resolve();
    utterance.onerror = ({ error }) => reject(new Error(error));
  });
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
  return { done, stop: () => speechSynthesis.cancel() };
}

export function browserMouth(): Mouth {
  const speaks = "speechSynthesis" in window;
  return {
    playGroq: "AudioContext" in window ? playGroq : null,
    voices: () => (speaks ? speechSynthesis.getVoices() : []),
    playBrowser,
    now: Date.now,
  };
}
