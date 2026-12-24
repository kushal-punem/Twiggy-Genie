import { NextResponse } from "next/server";
import { rateLimit } from "@/auth/rate-limit";
import { getDb } from "@/db/client";
import { signUp, signUpInput } from "@/domain/accounts";
import { allergyWarning } from "@/domain/guardrails";
import { clientIp, readJson, route, setSession } from "@/http/handler";

export const POST = route(async (request) => {
  const db = getDb();
  await rateLimit(db, "signup", clientIp(request), 10);
  const input = await readJson(request, signUpInput);
  const token = await signUp(db, input);
  const warning = allergyWarning(input.allergens);
  return setSession(NextResponse.json({ ok: true, warning }, { status: 201 }), token);
});
