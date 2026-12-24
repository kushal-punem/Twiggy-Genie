import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db, DbOrTx } from "../db/client";
import { cartItems, carts, dishes, restaurants } from "../db/schema";
import { loadProfile } from "./accounts";
import { idField } from "./catalog";
import { MAX_QUANTITY } from "./constants";
import { DomainError } from "./errors";
import { etaMinutes } from "./eta";
import { checkDish, type DishBlock } from "./guardrails";
import { checkLimits, limitQuestion, orderTotal } from "./money";

export const addToCartInput = z
  .strictObject({
    dish_id: idField.describe("For example D0001"),
    quantity: z.int().min(0).max(MAX_QUANTITY).default(1),
    mode: z
      .enum(["add", "set"])
      .default("add")
      .describe('"add" adds to the current quantity. "set" replaces it, and "set" 0 removes'),
    replace_cart: z
      .boolean()
      .default(false)
      .describe("Empty the cart first if it holds dishes from another restaurant. Ask the user"),
  })
  .refine((v) => v.mode === "set" || v.quantity > 0, {
    path: ["quantity"],
    message: "Quantity must be at least 1.",
  });

export type CartBlock = {
  code: DishBlock["code"] | "RESTAURANT_CLOSED" | "OUT_OF_DELIVERY_AREA";
  message: string;
};

export type CartWarning = CartBlock | { code: "HIGH_VALUE" | "OVER_BUDGET"; message: string };

/** Everything about a cart, worked out fresh from current menu and profile data. */
export async function readCart(db: DbOrTx, userId: string) {
  const profile = await loadProfile(db, userId);
  const [cart] = await db
    .select({ version: carts.version })
    .from(carts)
    .where(eq(carts.userId, userId));
  const rows = await db
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
      restaurant: {
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        isOpen: restaurants.isOpen,
        lat: restaurants.lat,
        lng: restaurants.lng,
      },
    })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(dishes.id));

  const items = rows.map(({ dish, quantity }) => ({
    dish,
    quantity,
    blocks: checkDish(dish, profile),
  }));
  const restaurant = rows[0]?.restaurant ?? null;
  const inArea = restaurant?.city === profile.city;
  return {
    profile,
    version: cart?.version ?? 0,
    restaurant,
    inArea,
    items,
    total: orderTotal(items.map(({ dish, quantity }) => ({ price: dish.price, quantity }))),
    eta:
      restaurant && inArea
        ? etaMinutes(
            items.map(({ dish }) => dish.prepMinutes),
            restaurant,
            profile,
          )
        : null,
  };
}

export type Cart = Awaited<ReturnType<typeof readCart>>;

/** Problems that stop this cart from being ordered. */
export function cartBlocks(cart: Cart): CartBlock[] {
  const blocks: CartBlock[] = cart.items.flatMap((item) => item.blocks);
  const { restaurant, profile } = cart;
  if (restaurant && !restaurant.isOpen) {
    blocks.push({
      code: "RESTAURANT_CLOSED",
      message: `${restaurant.name} is closed and can't take orders.`,
    });
  }
  if (restaurant && !cart.inArea) {
    blocks.push({
      code: "OUT_OF_DELIVERY_AREA",
      message: `${restaurant.name} is in ${restaurant.city} and can't deliver to you in ${profile.city}.`,
    });
  }
  return blocks;
}

/** One error for all the reasons. An allergy is the most serious, so it gives the code. */
export function blockError(blocks: CartBlock[], nextStep: string) {
  const main = blocks.find((b) => b.code === "ALLERGEN_CONFLICT") ?? blocks[0];
  return new DomainError(main.code, blocks.map((b) => b.message).join(" "), nextStep);
}

export function describeCart(cart: Cart) {
  const { restaurant, profile, total } = cart;
  const limits = checkLimits(total, profile.budget);
  const warnings: CartWarning[] = cartBlocks(cart);
  const question = limitQuestion(total, profile.budget);
  if (question) {
    const code = limits.highValue ? "HIGH_VALUE" : "OVER_BUDGET";
    warnings.push({ code, message: question });
  }
  return {
    restaurant: restaurant && {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      is_open: restaurant.isOpen,
    },
    items: cart.items.map(({ dish, quantity }) => ({
      dish_id: dish.id,
      name: dish.name,
      unit_price: dish.price,
      quantity,
      line_total: dish.price * quantity,
      spice_level: dish.spiceLevel,
    })),
    total,
    eta_minutes: cart.eta,
    budget: profile.budget,
    high_value: limits.highValue,
    over_budget: limits.overBudget,
    warnings,
  };
}

export async function viewCart(db: Db, userId: string) {
  return describeCart(await readCart(db, userId));
}

/** Makes simultaneous changes and orders by one user happen one after another. */
export async function lockCart(tx: DbOrTx, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing();
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  return cart;
}

/** Adds, changes or removes one dish. Any failure leaves the cart exactly as it was. */
export async function addToCart(db: Db, userId: string, input: z.output<typeof addToCartInput>) {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, userId);

    const thisDish = and(eq(cartItems.userId, userId), eq(cartItems.dishId, input.dish_id));
    if (input.quantity === 0) {
      const removed = await tx.delete(cartItems).where(thisDish).returning();
      if (removed.length === 0) {
        throw new DomainError(
          "NOT_FOUND",
          `${input.dish_id} is not in the cart.`,
          "Use view_cart to see what is in it.",
        );
      }
      const left = await tx.$count(cartItems, eq(cartItems.userId, userId));
      await touchCart(tx, userId, left === 0 ? null : cart.restaurantId);
      return describeCart(await readCart(tx, userId));
    }

    const { dish, restaurant } = await loadAllowedDish(tx, userId, input.dish_id);

    if (cart.restaurantId !== null && cart.restaurantId !== restaurant.id) {
      if (!input.replace_cart) {
        throw new DomainError(
          "CART_RESTAURANT_CONFLICT",
          "The cart has dishes from another restaurant, and an order can only come from one.",
          "Ask the user whether to replace the cart. If yes, call again with replace_cart: true.",
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.userId, userId));
    }

    const [existing] = await tx.select().from(cartItems).where(thisDish);
    const quantity = input.quantity + (input.mode === "add" ? (existing?.quantity ?? 0) : 0);
    if (quantity > MAX_QUANTITY) {
      throw new DomainError(
        "INVALID_INPUT",
        `That would make ${quantity} of ${dish.name}. The most per dish is ${MAX_QUANTITY}.`,
        "Choose a smaller quantity.",
      );
    }
    await tx
      .insert(cartItems)
      .values({ userId, dishId: dish.id, quantity })
      .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity } });
    await touchCart(tx, userId, restaurant.id);
    return describeCart(await readCart(tx, userId));
  });
}

/** Refuses dishes that don't exist, break the user's diet or allergies, or can't be ordered now. */
async function loadAllowedDish(tx: DbOrTx, userId: string, dishId: string) {
  const [row] = await tx
    .select({
      dish: dishes,
      restaurant: { id: restaurants.id, name: restaurants.name, isOpen: restaurants.isOpen },
    })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.id, dishId));
  if (!row) {
    throw new DomainError(
      "NOT_FOUND",
      `There is no dish with id ${dishId}.`,
      "Use a dish id returned by search_restaurants or get_menu.",
    );
  }
  const blocks = checkDish(row.dish, await loadProfile(tx, userId));
  if (blocks.length > 0) {
    throw blockError(
      blocks,
      "This can't be overridden. Offer a safe alternative from search_restaurants.",
    );
  }
  if (!row.restaurant.isOpen) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${row.restaurant.name} is closed and can't take orders.`,
      "Offer a similar dish from an open restaurant.",
    );
  }
  return row;
}

export async function emptyCart(tx: DbOrTx, userId: string) {
  await tx.delete(cartItems).where(eq(cartItems.userId, userId));
  await touchCart(tx, userId, null);
}

/** Raising the version cancels every confirmation issued for the cart before this change. */
async function touchCart(tx: DbOrTx, userId: string, restaurantId: string | null) {
  await tx
    .update(carts)
    .set({ restaurantId, version: sql`${carts.version} + 1`, updatedAt: new Date() })
    .where(eq(carts.userId, userId));
}
