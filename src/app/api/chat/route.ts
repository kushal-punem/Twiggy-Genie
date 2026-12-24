import { NextResponse } from "next/server";
import { chat, chatInput, clearChat, loadChat } from "@/agent/genie";
import { rateLimit } from "@/auth/rate-limit";
import { readJson, userRoute } from "@/http/handler";

export const GET = userRoute(async ({ db, userId }) =>
  NextResponse.json({ messages: await loadChat(db, userId) }),
);

/** Streams Genie's reply as server-sent events. */
export const POST = userRoute(async ({ request, db, userId }) => {
  const { message } = await readJson(request, chatInput);
  // Protects the free AI quota that all users share.
  await rateLimit(db, "chat", userId, 20);
  return chat(db, userId, message);
});

export const DELETE = userRoute(async ({ db, userId }) => {
  await clearChat(db, userId);
  return NextResponse.json({ ok: true });
});
