import { NextResponse } from "next/server";
import { authenticate } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { getProfile, profileUpdateInput, updateProfile } from "@/domain/accounts";
import { readJson, readToken, route } from "@/http/handler";

export const GET = route(async (request) => {
  const db = getDb();
  const userId = await authenticate(db, readToken(request));
  return NextResponse.json(await getProfile(db, userId));
});

export const PATCH = route(async (request) => {
  const db = getDb();
  const userId = await authenticate(db, readToken(request));
  const input = await readJson(request, profileUpdateInput);
  return NextResponse.json(await updateProfile(db, userId, input));
});
