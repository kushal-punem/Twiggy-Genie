import { NextResponse } from "next/server";
import { rateLimit } from "@/auth/rate-limit";
import { DomainError } from "@/domain/errors";
import { userRoute } from "@/http/handler";
import { hear } from "@/voice/hear";

/** Twice what 30 seconds need, and below Vercel's limit. */
const MAX_BYTES = 2_000_000;

const bad = (message: string) =>
  new DomainError("INVALID_INPUT", message, "Record up to 30 seconds and try again.");

/** Turns a recording into text. The body is a WAV file. It only answers with the words. */
export const POST = userRoute(async ({ request, db, userId }) => {
  if (request.headers.get("content-type") !== "audio/wav") throw bad("Send audio as audio/wav.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    throw bad("The recording is too long.");
  }
  // Protects the free quota that all users share.
  await rateLimit(db, "voice-in", userId, 6);
  const audio = new Uint8Array(await request.arrayBuffer());
  if (audio.length === 0) throw bad("The recording is empty.");
  if (audio.length > MAX_BYTES) throw bad("The recording is too long.");
  return NextResponse.json({ text: await hear(audio) });
});
