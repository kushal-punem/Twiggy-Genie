import { voiceUnavailable } from "./unavailable";

const URL = "https://api.groq.com/openai/v1/audio/speech";
const MODEL = "canopylabs/orpheus-v1-english";
const SPEAKER = "hannah";
const TIMEOUT_MS = 15_000;

/** English speech as a WAV file. Groq has no Hindi voice. */
export async function speak(text: string): Promise<ArrayBuffer> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw voiceUnavailable();
  // Square brackets are stage directions to this model, such as [whisper].
  const input = text.replace(/[[\]]/g, " ");
  try {
    const response = await fetch(URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, voice: SPEAKER, input, response_format: "wav" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return await response.arrayBuffer();
    throw new Error(`${response.status} ${await response.text()}`);
  } catch (error) {
    const reason = String(error).slice(0, 200);
    console.warn(JSON.stringify({ event: "voice_failed", model: MODEL, reason }));
    throw voiceUnavailable();
  }
}
