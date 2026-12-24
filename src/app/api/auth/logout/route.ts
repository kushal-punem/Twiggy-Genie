import { NextResponse } from "next/server";
import { revokeToken } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { clearSession, readToken, route } from "@/http/handler";

export const POST = route(async (request) => {
  const token = readToken(request);
  if (token) await revokeToken(getDb(), token);
  return clearSession(NextResponse.json({ ok: true }));
});
