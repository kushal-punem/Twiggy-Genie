import { NextResponse } from "next/server";
import { addToCart, addToCartInput } from "@/domain/cart";
import { readJson, userRoute } from "@/http/handler";

/** Adds, changes or removes a dish, and returns the whole cart. */
export const POST = userRoute(async ({ request, db, userId }) => {
  const input = await readJson(request, addToCartInput);
  return NextResponse.json(await addToCart(db, userId, input));
});
