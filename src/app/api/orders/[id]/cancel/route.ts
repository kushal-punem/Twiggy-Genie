import { NextResponse } from "next/server";
import { cancelOrder, orderInput } from "@/domain/orders";
import { parseInput } from "@/domain/errors";
import { userRoute } from "@/http/handler";

export const POST = userRoute<{ id: string }>(async ({ params, db, userId }) => {
  const input = parseInput(orderInput, { order_id: params.id });
  return NextResponse.json(await cancelOrder(db, userId, input));
});
