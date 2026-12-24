import { NextResponse } from "next/server";
import { viewCart } from "@/domain/cart";
import { userRoute } from "@/http/handler";

export const GET = userRoute(async ({ db, userId }) =>
  NextResponse.json(await viewCart(db, userId)),
);
