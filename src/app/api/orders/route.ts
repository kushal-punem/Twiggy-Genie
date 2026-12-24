import { NextResponse } from "next/server";
import { listOrders, listOrdersInput, placeOrder, placeOrderInput } from "@/domain/orders";
import { readJson, readQuery, userRoute } from "@/http/handler";

export const GET = userRoute(async ({ request, db, userId }) => {
  const input = readQuery(request, listOrdersInput, { numbers: ["limit", "offset"] });
  return NextResponse.json(await listOrders(db, userId, input));
});

/** 201 only when an order now exists. A request for a second confirmation is a 200. */
export const POST = userRoute(async ({ request, db, userId }) => {
  const result = await placeOrder(db, userId, await readJson(request, placeOrderInput));
  return NextResponse.json(result, { status: result.status === "ORDER_PLACED" ? 201 : 200 });
});
