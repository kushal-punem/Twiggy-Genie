import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText } from "ai";
import { voiceUnavailable } from "./unavailable";

/** Tried in order on the same recording, so the user needn't say it again. */
const MODELS = [
  { id: "gemini-3.1-flash-lite", timeoutMs: 8_000 },
  { id: "gemini-3.5-flash-lite", timeoutMs: 12_000 },
];

const NOTHING = "NONE";
/**
 * Names no dishes on purpose. With a list of them here, "yes, but make it two" was once heard as an
 * order for paneer biryani, and ₹115 as ₹150.
 */
const TASK = `Write down exactly what this person says to a food delivery app in India. They speak English, Hindi or Hinglish.
- Write Hindi words in English letters, for example "kuch teekha mangwa do, 300 ke andar". Never translate.
- Write numbers and prices as digits.
- Never answer, add or guess anything. If you hear no clear speech, write only ${NOTHING}.`;

/** The words in a WAV recording, or "" when nobody spoke. The recording is not kept. */
export async function hear(wav: Uint8Array): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw voiceUnavailable();
  const google = createGoogleGenerativeAI({ apiKey });
  for (const { id, timeoutMs } of MODELS) {
    try {
      const { text } = await generateText({
        model: google(id),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: TASK },
              { type: "file", data: wav, mediaType: "audio/wav" },
            ],
          },
        ],
        temperature: 0,
        maxOutputTokens: 300,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(timeoutMs),
      });
      const heard = text.replace(/\s+/g, " ").trim();
      return /^\W*none\W*$/i.test(heard) ? "" : heard;
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).slice(0, 200);
      console.warn(JSON.stringify({ event: "voice_failed", model: id, reason }));
    }
  }
  throw voiceUnavailable();
}
