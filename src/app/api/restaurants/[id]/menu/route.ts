import { NextResponse } from "next/server";
import { getMenu, menuInput } from "@/domain/catalog";
import { parseInput } from "@/domain/errors";
import { userRoute } from "@/http/handler";

export const GET = userRoute<{ id: string }>(async ({ params, db, userId }) => {
  const input = parseInput(menuInput, { restaurant_id: params.id });
  return NextResponse.json(await getMenu(db, userId, input));
});
