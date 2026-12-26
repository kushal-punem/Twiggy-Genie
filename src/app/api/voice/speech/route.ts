import { z } from "zod";
import { rateLimit } from "@/auth/rate-limit";
import { readJson, userRoute } from "@/http/handler";
import { speak } from "@/voice/speak";
import { MAX_SPOKEN } from "@/voice/text";

const speechInput = z.strictObject({ text: z.string().trim().min(1).max(MAX_SPOKEN) });

/** Reads a short English text aloud, as a WAV file. */
export const POST = userRoute(async ({ request, db, userId }) => {
  const { text } = await readJson(request, speechInput);
  // Protects the free quota that all users share.
  await rateLimit(db, "voice-out", userId, 8);
  return new Response(await speak(text), {
    headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
  });
});
