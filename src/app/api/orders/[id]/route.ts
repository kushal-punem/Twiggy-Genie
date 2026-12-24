import { NextResponse } from "next/server";
import { orderInput, trackOrder } from "@/domain/orders";
import { parseInput } from "@/domain/errors";
import { userRoute } from "@/http/handler";

export const GET = userRoute<{ id: string }>(async ({ params, db, userId }) => {
  const input = parseInput(orderInput, { order_id: params.id });
  return NextResponse.json(await trackOrder(db, userId, input));
});
