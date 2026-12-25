import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/orders/events/route";
import { getDb } from "@/db/client";
import { orders } from "@/db/schema";
import { addToCart } from "@/domain/cart";
import { cancelOrder, placeOrder, previewOrder } from "@/domain/orders";
import { orderEvents } from "@/http/order-events";
import { newUser } from "../db/users";
import { call } from "./helpers";

const db = getDb();
afterAll(() => db.$client.end());

async function order(userId: string) {
  await addToCart(db, userId, {
    dish_id: "D0001",
    quantity: 1,
    mode: "add",
    replace_cart: false,
  });
  const { confirmation_id } = await previewOrder(db, userId);
  const placed = await placeOrder(db, userId, { confirmation_id });
  if (placed.status !== "ORDER_PLACED") throw new Error("Not placed");
  return placed.order.order_id;
}

/** Reads one event at a time, skipping keep-alive comments. */
function listen(userId: string, options = {}) {
  const aborter = new AbortController();
  const stream = orderEvents(db, userId, aborter.signal, { everyMs: 10, ...options });
  const reader = stream.pipeThrough(new TextDecoderStream() as never).getReader();
  const next = async () => {
    while (true) {
      const { done, value } = (await reader.read()) as { done: boolean; value: string };
      if (done) return null;
      if (value.startsWith(":")) continue;
      const [, event, data] = /^event: (\w+)\ndata: (.*)\n\n$/.exec(value)!;
      return { event, data: JSON.parse(data) };
    }
  };
  return { next, reader, aborter };
}

describe("order events", () => {
  it("needs a login", async () => {
    expect((await call(GET, "GET")).status).toBe(401);
  });

  it("ends at once when nothing is on its way", async () => {
    const { next } = listen(await newUser(db));
    expect(await next()).toEqual({ event: "orders", data: [] });
    expect((await next())?.event).toBe("done");
    expect(await next()).toBeNull();
  });

  it("pushes each change made elsewhere, then finishes", async () => {
    const user = await newUser(db);
    const id = await order(user);
    const { next } = listen(user);
    expect((await next())?.data).toMatchObject([{ order_id: id, status: "PLACED" }]);

    const longAgo = new Date(Date.now() - 6 * 60 * 60_000);
    await db.update(orders).set({ placedAt: longAgo }).where(eq(orders.id, id));
    expect((await next())?.data).toMatchObject([{ order_id: id, status: "DELIVERED" }]);
    expect((await next())?.event).toBe("done");
  });

  it("reports a cancellation", async () => {
    const user = await newUser(db);
    await order(user);
    const { next } = listen(user);
    await next();
    await cancelOrder(db, user, {});
    expect((await next())?.data).toMatchObject([{ status: "CANCELLED" }]);
  });

  it("never includes another user's orders", async () => {
    await order(await newUser(db));
    const { next } = listen(await newUser(db));
    expect((await next())?.data).toEqual([]);
  });

  it("ends without 'done' at the time limit, so the browser reconnects", async () => {
    const user = await newUser(db);
    await order(user);
    const { next } = listen(user, { forMs: 50 });
    expect((await next())?.event).toBe("orders");
    expect(await next()).toBeNull();
  });

  it("stops when the browser leaves", async () => {
    const user = await newUser(db);
    await order(user);
    const left = listen(user, { everyMs: 60_000 });
    await left.next();
    left.aborter.abort();
    expect(await left.next()).toBeNull();
    const cancelled = listen(user, { everyMs: 60_000 });
    await cancelled.next();
    await cancelled.reader.cancel();
  });
});
