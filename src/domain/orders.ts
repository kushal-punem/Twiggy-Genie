import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { hashToken } from "../auth/tokens";
import type { Db, DbOrTx } from "../db/client";
import { confirmations, orderItems, orders, profiles, restaurants } from "../db/schema";
import {
  blockError,
  type Cart,
  cartBlocks,
  describeCart,
  emptyCart,
  lockCart,
  readCart,
} from "./cart";
import { DomainError } from "./errors";
import { canCancel, orderProgress } from "./lifecycle";
import { limitQuestion } from "./money";

const CONFIRMATION_MINUTES = 10;

export const placeOrderInput = z.strictObject({
  confirmation_id: z.string().trim().min(1).max(200).describe("The id returned by preview_order"),
});

export const orderInput = z.strictObject({
  order_id: z.string().trim().max(100).optional().describe("Leave out for the latest order"),
});

export const listOrdersInput = z.strictObject({
  limit: z.int().min(1).max(50).default(10),
  offset: z.int().min(0).max(1_000_000).default(0),
});

/** Locks the cart and profile, so neither can change until the transaction ends. */
async function lockForOrder(tx: DbOrTx, userId: string) {
  await lockCart(tx, userId);
  await tx
    .select({ version: profiles.version })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .for("share");
  return readCart(tx, userId);
}

/** Returns the only copy of the id. The database keeps just its hash. */
async function issueConfirmation(tx: DbOrTx, userId: string, cart: Cart, isSecond: boolean) {
  const id = `cnf_${randomBytes(16).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + CONFIRMATION_MINUTES * 60_000);
  await tx.insert(confirmations).values({
    userId,
    tokenHash: hashToken(id),
    cartVersion: cart.version,
    profileVersion: cart.profile.version,
    total: cart.total,
    isSecond,
    expiresAt,
  });
  return { confirmation_id: id, expires_at: expiresAt.toISOString() };
}

/** Checks every rule and shows exactly what would be ordered. Creates no order. */
export async function previewOrder(db: Db, userId: string) {
  return db.transaction(async (tx) => {
    const cart = await lockForOrder(tx, userId);
    if (cart.items.length === 0) {
      throw new DomainError(
        "INVALID_INPUT",
        "The cart is empty, so there is nothing to order.",
        "Add a dish with add_to_cart first.",
      );
    }
    const blocks = cartBlocks(cart);
    if (blocks.length > 0) {
      throw blockError(blocks, "Change the cart, then preview again. This can't be overridden.");
    }
    return {
      ...describeCart(cart),
      address: cart.profile.address,
      ...(await issueConfirmation(tx, userId, cart, false)),
      next_step:
        "Show the user this summary and wait for a clear yes before calling place_order. The id works once.",
    };
  });
}

/**
 * Creates an order only for a valid, unexpired and unused confirmation of this exact cart.
 * Everything happens in one transaction, so an order is either complete or doesn't exist.
 */
export async function placeOrder(db: Db, userId: string, input: z.output<typeof placeOrderInput>) {
  return db.transaction(async (tx) => {
    const cart = await lockForOrder(tx, userId);
    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(
        and(
          eq(confirmations.tokenHash, hashToken(input.confirmation_id)),
          eq(confirmations.userId, userId),
        ),
      );
    if (!confirmation) {
      throw new DomainError(
        "CONFIRMATION_INVALID",
        "This confirmation id is not valid. No order was placed.",
        "Call preview_order, show the user the summary and use the id it returns.",
      );
    }
    if (confirmation.consumedAt) {
      const [order] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.confirmationId, confirmation.id));
      throw new DomainError(
        "CONFIRMATION_USED",
        `This confirmation was already used for order ${order.id}. No second order was placed.`,
        "Use track_order to see that order.",
        order.id,
      );
    }
    if (confirmation.expiresAt <= new Date()) {
      throw new DomainError(
        "CONFIRMATION_EXPIRED",
        `This confirmation is older than ${CONFIRMATION_MINUTES} minutes. No order was placed.`,
        "Call preview_order again and ask the user to confirm.",
      );
    }
    const blocks = cartBlocks(cart);
    if (blocks.length > 0) {
      throw blockError(blocks, "No order was placed. Change the cart, then preview again.");
    }
    const { restaurant, eta, profile, total } = cart;
    if (
      restaurant === null ||
      eta === null ||
      confirmation.cartVersion !== cart.version ||
      confirmation.profileVersion !== profile.version ||
      confirmation.total !== total
    ) {
      throw new DomainError(
        "CART_CHANGED",
        "The cart, address or profile changed after the preview. No order was placed.",
        "Call preview_order again and ask the user to confirm the new summary.",
      );
    }

    const question = limitQuestion(total, profile.budget);
    if (question && !confirmation.isSecond) {
      return {
        status: "SECOND_CONFIRMATION_REQUIRED" as const,
        question,
        total,
        ...(await issueConfirmation(tx, userId, cart, true)),
        next_step:
          "No order was placed yet. Ask the user this question. Only if they say yes, call place_order with this new id. If they say no, keep the cart and offer cheaper options.",
      };
    }

    const [order] = await tx
      .insert(orders)
      .values({
        userId,
        restaurantId: restaurant.id,
        confirmationId: confirmation.id,
        total,
        address: profile.address,
        etaMinutes: eta,
        placedAt: new Date(),
      })
      .returning({ id: orders.id });
    await tx.insert(orderItems).values(
      cart.items.map(({ dish, quantity }) => ({
        orderId: order.id,
        dishId: dish.id,
        name: dish.name,
        unitPrice: dish.price,
        quantity,
      })),
    );
    await tx
      .update(confirmations)
      .set({ consumedAt: new Date() })
      .where(eq(confirmations.id, confirmation.id));
    await emptyCart(tx, userId);
    return { status: "ORDER_PLACED" as const, order: await readOrder(tx, userId, order.id) };
  });
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Another user's order is "not found", so its existence is never revealed. */
async function findOrder(db: DbOrTx, userId: string, orderId: string | undefined, lock = false) {
  const query = db
    .select()
    .from(orders)
    .where(and(eq(orders.userId, userId), orderId ? eq(orders.id, orderId) : undefined))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  const valid = orderId === undefined || UUID.test(orderId);
  const [order] = valid ? await (lock ? query.for("update") : query) : [];
  if (!order) {
    throw new DomainError(
      "NOT_FOUND",
      orderId ? "There is no such order." : "You have no orders yet.",
      orderId ? "Leave out order_id to use the latest order." : "Place an order first.",
    );
  }
  return order;
}

async function describeOrders(db: DbOrTx, found: (typeof orders.$inferSelect)[]) {
  if (found.length === 0) return [];
  const names = await db
    .select({ id: restaurants.id, name: restaurants.name })
    .from(restaurants)
    .where(
      inArray(
        restaurants.id,
        found.map((order) => order.restaurantId),
      ),
    );
  const items = await db
    .select()
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        found.map((order) => order.id),
      ),
    )
    .orderBy(asc(orderItems.dishId));

  return found.map((order) => {
    const { status, timeline, remainingMinutes } = orderProgress(order);
    return {
      order_id: order.id,
      status,
      restaurant: names.find(({ id }) => id === order.restaurantId)!,
      items: items
        .filter((item) => item.orderId === order.id)
        .map((item) => ({
          dish_id: item.dishId,
          name: item.name,
          unit_price: item.unitPrice,
          quantity: item.quantity,
          line_total: item.unitPrice * item.quantity,
        })),
      total: order.total,
      address: order.address,
      placed_at: order.placedAt.toISOString(),
      eta_minutes: order.etaMinutes,
      remaining_minutes: remainingMinutes,
      can_cancel: canCancel(status),
      timeline: timeline.map((step) => ({ ...step, at: step.at.toISOString() })),
    };
  });
}

async function readOrder(db: DbOrTx, userId: string, orderId: string | undefined) {
  const [order] = await describeOrders(db, [await findOrder(db, userId, orderId)]);
  return order;
}

/** The user's own orders, newest first. */
export async function listOrders(db: Db, userId: string, input: z.output<typeof listOrdersInput>) {
  const mine = eq(orders.userId, userId);
  const page = await db
    .select()
    .from(orders)
    .where(mine)
    .orderBy(desc(orders.placedAt), desc(orders.id))
    .limit(input.limit)
    .offset(input.offset);
  return { total_orders: await db.$count(orders, mine), orders: await describeOrders(db, page) };
}

export async function trackOrder(db: Db, userId: string, input: z.output<typeof orderInput>) {
  return readOrder(db, userId, input.order_id);
}

export async function cancelOrder(db: Db, userId: string, input: z.output<typeof orderInput>) {
  return db.transaction(async (tx) => {
    const order = await findOrder(tx, userId, input.order_id, true);
    const now = new Date();
    const { status } = orderProgress(order, now);
    if (!canCancel(status)) {
      throw new DomainError(
        "NOT_CANCELLABLE",
        status === "CANCELLED"
          ? "This order is already cancelled."
          : `This order is ${status.toLowerCase().replaceAll("_", " ")}, so it can't be cancelled any more.`,
        "Use track_order to see its status.",
        order.id,
      );
    }
    await tx.update(orders).set({ cancelledAt: now }).where(eq(orders.id, order.id));
    return readOrder(tx, userId, order.id);
  });
}
