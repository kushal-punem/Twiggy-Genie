import { NextResponse } from "next/server";
import { rateLimit } from "@/auth/rate-limit";
import { getDb } from "@/db/client";
import { logIn, logInInput } from "@/domain/accounts";
import { clientIp, readJson, route, setSession } from "@/http/handler";

export const POST = route(async (request) => {
  const db = getDb();
  await rateLimit(db, "login", clientIp(request), 20);
  const token = await logIn(db, await readJson(request, logInInput));
  return setSession(NextResponse.json({ ok: true }), token);
});
