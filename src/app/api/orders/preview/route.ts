import { NextResponse } from "next/server";
import { previewOrder } from "@/domain/orders";
import { userRoute } from "@/http/handler";

export const POST = userRoute(async ({ db, userId }) =>
  NextResponse.json(await previewOrder(db, userId)),
);
