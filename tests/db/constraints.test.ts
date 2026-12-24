import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db/client";
import { cartItems, carts, confirmations, orders, users } from "@/db/schema";
import { TEST_DATABASE_URL } from "./url";

const db = createDb(TEST_DATABASE_URL);
afterAll(() => db.$client.end());

async function newUser() {
  const [user] = await db.insert(users).values({ isEval: true }).returning();
  return user.id;
}

/** The constraint named by the database when it refuses a write. */
async function violated(write: PromiseLike<unknown>) {
  try {
    await write;
  } catch (error) {
    return ((error as Error).cause as { constraint?: string } | undefined)?.constraint;
  }
  return "nothing: the write succeeded";
}

describe("database constraints", () => {
  it("refuses a second order for the same confirmation", async () => {
    const userId = await newUser();
    const [confirmation] = await db
      .insert(confirmations)
      .values({
        userId,
        tokenHash: randomUUID(),
        cartVersion: 1,
        profileVersion: 1,
        total: 343,
        expiresAt: new Date(Date.now() + 600_000),
      })
      .returning();
    const order = {
      userId,
      restaurantId: "R001",
      confirmationId: confirmation.id,
      total: 343,
      address: "Test address",
      etaMinutes: 30,
    };
    await db.insert(orders).values(order);
    expect(await violated(db.insert(orders).values(order))).toBe("orders_confirmation_id_unique");
  });

  it.each([0, -1, 51])("refuses a cart quantity of %i", async (quantity) => {
    const userId = await newUser();
    await db.insert(carts).values({ userId, restaurantId: "R001" });
    expect(await violated(db.insert(cartItems).values({ userId, dishId: "D0001", quantity }))).toBe(
      "cart_items_quantity_range",
    );
  });

  it("treats emails as the same whatever their case", async () => {
    const name = randomUUID();
    await db.insert(users).values({ email: `${name}@example.com`, passwordHash: "x" });
    expect(
      await violated(
        db.insert(users).values({ email: `${name.toUpperCase()}@EXAMPLE.com`, passwordHash: "x" }),
      ),
    ).toBe("users_email_unique");
  });

  it("refuses a normal user without an email and password", async () => {
    expect(await violated(db.insert(users).values({}))).toBe("users_can_log_in");
  });
});
