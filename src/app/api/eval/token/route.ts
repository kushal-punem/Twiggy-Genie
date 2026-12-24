import { NextResponse } from "next/server";
import { rateLimit } from "@/auth/rate-limit";
import { getDb } from "@/db/client";
import { createEvalUser, evalTokenInput } from "@/domain/accounts";
import { clientIp, readJson, route } from "@/http/handler";

/** Public by design: gives the evaluators a fresh user with the requested profile. */
export const POST = route(async (request) => {
  const db = getDb();
  await rateLimit(db, "eval-token", clientIp(request), 60);
  const token = await createEvalUser(db, await readJson(request, evalTokenInput));
  return NextResponse.json({ token });
});
