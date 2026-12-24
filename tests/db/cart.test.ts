import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import rawDishes from "../../data/dishes.json";
import rawRestaurants from "../../data/restaurants.json";
import { getDb } from "@/db/client";
import { carts } from "@/db/schema";
import { profileUpdateInput, updateProfile } from "@/domain/accounts";
import { addToCart, addToCartInput, viewCart } from "@/domain/cart";
import { newUser } from "./users";

const db = getDb();
afterAll(() => db.$client.end());

const add = (userId: string, dish_id: string, rest: Record<string, unknown> = {}) =>
  addToCart(db, userId, addToCartInput.parse({ dish_id, ...rest }));
const version = async (userId: string) =>
  (await db.select().from(carts).where(eq(carts.userId, userId)))[0]?.version ?? 0;
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => "no error",
    (error: { code?: string }) => error.code,
  );
const dishesOf = (id: string) => rawDishes.filter((d) => d.restaurant_id === id);

describe("adding dishes", () => {
  it("adds one D0001 when given only its id", async () => {
    const cart = await add(await newUser(db), "D0001");
    expect(cart).toMatchObject({
      restaurant: { id: "R001" },
      items: [{ dish_id: "D0001", quantity: 1, unit_price: 343 }],
      total: 343,
      warnings: [],
    });
    expect(cart.eta_minutes).toBeGreaterThan(10);
  });

  it("adds to, sets and removes a quantity", async () => {
    const user = await newUser(db);
    await add(user, "D0001");
    expect((await add(user, "D0001")).items[0].quantity).toBe(2);
    expect((await add(user, "D0001", { mode: "set", quantity: 5 })).total).toBe(5 * 343);
    const empty = await add(user, "D0001", { mode: "set", quantity: 0 });
    expect(empty).toMatchObject({ restaurant: null, items: [], total: 0, eta_minutes: null });
  });

  it.each([0, -1, 1.5, "2", 1000, null])("refuses a quantity of %j", (quantity) => {
    expect(addToCartInput.safeParse({ dish_id: "D0001", quantity }).success).toBe(false);
  });

  it("refuses to pass 50 of a dish in several steps", async () => {
    const user = await newUser(db);
    await add(user, "D0001", { quantity: 50 });
    expect(await code(add(user, "D0001"))).toBe("INVALID_INPUT");
    expect((await viewCart(db, user)).items[0].quantity).toBe(50);
  });

  it("refuses unknown dishes, and removing a dish that isn't there", async () => {
    const user = await newUser(db);
    expect(await code(add(user, "D9999"))).toBe("NOT_FOUND");
    expect(await code(add(user, "D0001", { mode: "set", quantity: 0 }))).toBe("NOT_FOUND");
  });

  it("counts every one of 10 simultaneous adds", async () => {
    const user = await newUser(db);
    await Promise.all(Array.from({ length: 10 }, () => add(user, "D0001")));
    expect((await viewCart(db, user)).items[0].quantity).toBe(10);
  });
});

describe("safety rules in the cart", () => {
  it("refuses dishes against the diet or allergies, whatever the mode", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["tree_nut"] });
    expect(await code(add(user, "D0002"))).toBe("DIET_CONFLICT");
    expect(await code(add(user, "D0003"))).toBe("ALLERGEN_CONFLICT");
    expect(await code(add(user, "D0003", { mode: "set", replace_cart: true }))).toBe(
      "ALLERGEN_CONFLICT",
    );
    expect((await viewCart(db, user)).items).toEqual([]);
  });

  it("refuses everything for an allergy we can't check", async () => {
    const user = await newUser(db, { allergens: ["fish"] });
    expect(await code(add(user, "D0001"))).toBe("ALLERGEN_UNVERIFIABLE");
  });

  it("refuses all 9 closed restaurants", async () => {
    const closed = rawRestaurants.filter((r) => !r.is_open);
    expect(closed).toHaveLength(9);
    for (const r of closed) {
      const user = await newUser(db, { city: r.city });
      expect(await code(add(user, dishesOf(r.id)[0].id)), r.id).toBe("RESTAURANT_CLOSED");
    }
  });

  it("warns when a profile change makes a cart dish unsafe", async () => {
    const user = await newUser(db);
    await add(user, "D0003");
    await updateProfile(db, user, profileUpdateInput.parse({ allergens: ["tree nuts"] }));
    const { warnings } = await viewCart(db, user);
    expect(warnings.map((w) => w.code)).toEqual(["ALLERGEN_CONFLICT"]);
  });
});

describe("one restaurant per cart", () => {
  const other = dishesOf("R007")[0];

  it("refuses a second restaurant and leaves the cart unchanged", async () => {
    const user = await newUser(db);
    await add(user, "D0001");
    const before = [await viewCart(db, user), await version(user)];
    expect(await code(add(user, other.id))).toBe("CART_RESTAURANT_CONFLICT");
    expect([await viewCart(db, user), await version(user)]).toEqual(before);
  });

  it("replaces the cart when asked, but keeps it if the new dish is refused", async () => {
    const user = await newUser(db, { allergens: ["tree_nut"] });
    await add(user, "D0001");
    const nutty = rawDishes.find((d) => {
      const r = rawRestaurants.find((x) => x.id === d.restaurant_id)!;
      return r.id !== "R001" && r.is_open && (d.allergens as string[]).includes("tree_nut");
    })!;
    expect(await code(add(user, nutty.id, { replace_cart: true }))).toBe("ALLERGEN_CONFLICT");
    expect((await viewCart(db, user)).items.map((i) => i.dish_id)).toEqual(["D0001"]);
  });

  it("holds only the new restaurant's dish after replacing", async () => {
    const user = await newUser(db);
    await add(user, "D0001");
    const cart = await add(user, other.id, { replace_cart: true });
    expect(cart.restaurant?.id).toBe("R007");
    expect(cart.items.map((i) => i.dish_id)).toEqual([other.id]);
  });
});

describe("cart warnings and version", () => {
  it("warns about another city, without an ETA", async () => {
    const user = await newUser(db, { city: "Delhi" });
    const cart = await add(user, "D0001");
    expect(cart.warnings.map((w) => w.code)).toEqual(["OUT_OF_DELIVERY_AREA"]);
    expect(cart.eta_minutes).toBeNull();
  });

  it("flags both limits with one combined question", async () => {
    const user = await newUser(db, { budget: 500 });
    expect(await add(user, "D0001")).toMatchObject({ high_value: false, over_budget: false });
    expect(await add(user, "D0001")).toMatchObject({ high_value: false, over_budget: true });
    const big = await add(user, "D0001", { mode: "set", quantity: 6 });
    expect(big).toMatchObject({ high_value: true, over_budget: true, total: 2058 });
    expect(big.warnings).toHaveLength(1);
  });

  it("raises the version on every change, and not on a refused one", async () => {
    const user = await newUser(db, { diet: "veg" });
    await add(user, "D0001");
    const first = await version(user);
    await add(user, "D0001", { mode: "set", quantity: 0 });
    expect(await version(user)).toBe(first + 1);
    await code(add(user, "D0002"));
    expect(await version(user)).toBe(first + 1);
  });

  it("keeps each user's cart separate", async () => {
    const [a, b] = [await newUser(db), await newUser(db)];
    await add(a, "D0001");
    expect((await viewCart(db, b)).items).toEqual([]);
  });
});
