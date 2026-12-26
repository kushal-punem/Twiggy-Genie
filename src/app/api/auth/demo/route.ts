import { NextResponse } from "next/server";
import { rateLimit } from "@/auth/rate-limit";
import { getDb } from "@/db/client";
import { createDemoUser } from "@/domain/accounts";
import { clientIp, route, setSession } from "@/http/handler";

/** Logs a visitor in as a new guest of their own, so nobody sees anyone else's chat. */
export const POST = route(async (request) => {
  const db = getDb();
  await rateLimit(db, "demo", clientIp(request), 10);
  return setSession(NextResponse.json({ ok: true }, { status: 201 }), await createDemoUser(db));
});
