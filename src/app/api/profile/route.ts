import { NextResponse } from "next/server";
import { getProfile, profileUpdateInput, updateProfile } from "@/domain/accounts";
import { readJson, userRoute } from "@/http/handler";

export const GET = userRoute(async ({ db, userId }) =>
  NextResponse.json(await getProfile(db, userId)),
);

export const PATCH = userRoute(async ({ request, db, userId }) => {
  const input = await readJson(request, profileUpdateInput);
  return NextResponse.json(await updateProfile(db, userId, input));
});
