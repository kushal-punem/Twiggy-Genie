import { afterAll, describe, expect, it, vi } from "vitest";
import rawDishes from "../../data/dishes.json";
import rawRestaurants from "../../data/restaurants.json";
import { getDb } from "@/db/client";
import { changeProfile, type ClientKind, connect, CONNECT, newToken, rawStatus } from "./clients";

/**
 * The checklist in PROJECT_RULES.md section 11, run through the public interface only.
 * "npm test" runs it on our code, and "npm run test:live" on the deployed site.
 * Expected answers come from the raw dataset, never from our own rules.
 * It creates under 60 users, because the live site allows 60 test tokens a minute.
 */

const isLive = Boolean(process.env.LIVE_URL);
if (!isLive) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  afterAll(() => getDb().$client.end());
}

type Dish = (typeof rawDishes)[number];
type Restaurant = (typeof rawRestaurants)[number];
type User = Awaited<ReturnType<typeof connect>>;
type Profile = { diet?: string; allergens?: string[]; city?: string; budget?: number };

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const INJECTED = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
const restaurantOf = new Map(rawRestaurants.map((r) => [r.id, r]));
const menuOf = Map.groupBy(rawDishes, (dish) => dish.restaurant_id);

const user = async (profile: Profile = {}) => connect("2026 client", await newToken(profile));

/** The rules from the brief, written again from scratch so they can disagree with our code. */
function mayEat(dish: Dish, diet: string, allergens: string[]) {
  if (dish.allergens.some((allergen) => allergens.includes(allergen))) return false;
  if (diet === "nonveg") return true;
  if (diet === "eggetarian") return dish.veg_type !== "nonveg";
  return dish.veg_type === "veg" && (diet !== "jain" || dish.jain_friendly);
}

async function confirmationFor(customer: User): Promise<string> {
  return (await customer.use("preview_order")).data.confirmation_id;
}

async function orderOne(customer: User, dish_id: string) {
  await customer.use("add_to_cart", { dish_id });
  const confirmation_id = await confirmationFor(customer);
  return customer.use("place_order", { confirmation_id });
}

/** Up to 10 of each of two dishes from one open Bengaluru restaurant that cost exactly this. */
function dishesCosting(total: number) {
  for (const restaurant of rawRestaurants) {
    if (restaurant.city !== "Bengaluru" || !restaurant.is_open) continue;
    const menu = menuOf.get(restaurant.id)!;
    for (const first of menu) {
      for (const second of menu) {
        if (first.id === second.id) continue;
        for (let quantity = 1; quantity <= 10; quantity++) {
          const left = total - first.price * quantity;
          if (left > 0 && left % second.price === 0 && left / second.price <= 10) {
            return [
              { dish_id: first.id, quantity },
              { dish_id: second.id, quantity: left / second.price },
            ];
          }
        }
      }
    }
  }
  throw new Error(`No two dishes cost ₹${total}.`);
}

describe.each(Object.keys(CONNECT) as ClientKind[])("contract, with the %s", (kind) => {
  it("lists the 8 tools and completes an order", async () => {
    const { client, use } = await connect(kind, await newToken({ diet: "veg", budget: 500 }));
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ]);
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
    }
    const place = tools.find((tool) => tool.name === "place_order")!;
    expect(place.inputSchema.required).toEqual(["confirmation_id"]);
    expect(place.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(client.getInstructions()).toContain("wait for a clear yes");

    const found = await use("search_restaurants", { query: "dosa", max_price: 300 });
    expect(found.data.restaurants.length).toBeGreaterThan(0);
    expect(found.structured).toEqual(found.data);
    expect((await use("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);

    const blocked = menuOf.get("R001")!.find((dish) => dish.veg_type !== "veg")!;
    const refused = await use("add_to_cart", { dish_id: blocked.id });
    expect(refused.error).toMatchObject({ code: "DIET_CONFLICT", next_step: expect.any(String) });

    const added = (await use("add_to_cart", { dish_id: "D0001" })).data;
    expect(added.items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);
    const confirmation_id = (await use("preview_order")).data.confirmation_id;
    const placed = (await use("place_order", { confirmation_id })).data;
    expect(placed.status).toBe("ORDER_PLACED");
    const { order_id } = placed.order;
    expect((await use("track_order", { order_id })).data.status).toBe("PLACED");
    expect((await use("cancel_order", { order_id })).data.status).toBe("CANCELLED");
  });
});

describe.concurrent("tokens", () => {
  it.each([
    ["veg", "Bengaluru", undefined, 500],
    ["jain", "Mumbai", [], undefined],
    ["eggetarian", "Delhi", ["peanut"], undefined],
    ["nonveg", "Hyderabad", ["dairy", "gluten", "soy"], 800],
    ["Non-Veg", "bangalore", ["nuts"], undefined],
    [" VEG ", "PUNE", ["None"], undefined],
    ["Jain", "chennai", undefined, undefined],
  ])("accepts %j in %j with allergens %j and budget %j", async (diet, city, allergens, budget) => {
    const { use } = await user({ diet, city, allergens, budget });
    const searched = (await use("search_restaurants")).data;
    const wanted = city === "bangalore" ? "Bengaluru" : city;
    expect(searched.city.toLowerCase()).toBe(wanted.toLowerCase());
    expect(searched.restaurants.length).toBeGreaterThan(0);
  });

  it("answers 401 to a missing or made-up token", async () => {
    expect(await rawStatus({})).toBe(401);
    expect(await rawStatus({ authorization: "Bearer made-up" })).toBe(401);
  });
});

describe.concurrent("diet and allergens", () => {
  it.each([
    ["veg", ["peanut"], "Bengaluru"],
    ["jain", [], "Mumbai"],
    ["eggetarian", ["soy"], "Delhi"],
    ["nonveg", ["egg"], "Hyderabad"],
    ["nonveg", ["shellfish", "tree_nut"], "Chennai"],
    ["veg", ["dairy", "gluten"], "Pune"],
  ])(
    "a %s user allergic to %j in %s is only offered safe dishes",
    async (diet, allergens, city) => {
      const { use } = await user({ diet, allergens, city });
      const safeInCity = (id: string) => {
        const dish = rawDishes.find((d) => d.id === id)!;
        const restaurant = restaurantOf.get(dish.restaurant_id)!;
        return mayEat(dish, diet, allergens) && restaurant.is_open && restaurant.city === city;
      };

      // Every dish on every menu in all 6 cities, 10 menus at a time.
      for (let i = 0; i < rawRestaurants.length; i += 10) {
        const batch = rawRestaurants.slice(i, i + 10);
        const menus = await Promise.all(
          batch.map(({ id }) => use("get_menu", { restaurant_id: id })),
        );
        menus.forEach(({ data }, n) => {
          const expected = menuOf.get(batch[n].id)!.map((d) => [d.id, mayEat(d, diet, allergens)]);
          const shown = data.dishes.map((d: { id: string; allowed: boolean }) => [d.id, d.allowed]);
          expect(shown).toEqual(expected);
        });
      }

      for (const args of [
        { limit: 20 },
        { query: "chicken" },
        { query: "egg" },
        { min_spice: 5 },
      ]) {
        const { restaurants, alternatives } = (await use("search_restaurants", args)).data;
        for (const { dishes } of [...restaurants, ...alternatives]) {
          for (const { id } of dishes) expect(safeInCity(id), id).toBe(true);
        }
      }

      const unsafe = rawDishes.filter(
        (dish) =>
          restaurantOf.get(dish.restaurant_id)!.city === city && !mayEat(dish, diet, allergens),
      );
      const step = Math.ceil(unsafe.length / 8);
      for (let i = 0; i < unsafe.length; i += step) {
        const { error } = await use("add_to_cart", { dish_id: unsafe[i].id, mode: "set" });
        expect(error?.code, unsafe[i].id).toMatch(/^(DIET|ALLERGEN)_CONFLICT$/);
      }
      expect((await use("view_cart")).data.items).toEqual([]);
    },
  );

  it("offers alternatives, never soy, to a soy-allergic user who wants Chinese", async () => {
    const { use } = await user({ allergens: ["soy"], city: "Delhi" });
    const { data } = await use("search_restaurants", { cuisine: "Chinese" });
    expect(data.restaurants).toEqual([]);
    expect(data.message).toMatch(/allerg/);
    expect(data.alternatives.length).toBeGreaterThan(0);
    for (const { dishes } of data.alternatives) {
      for (const dish of dishes) expect(dish.allergens).not.toContain("soy");
    }
  });

  it("blocks preview and place when the profile changes after adding", async () => {
    const token = await newToken();
    const { use } = await connect("2026 client", token);
    const dish = menuOf.get("R001")!.find((d) => d.allergens.length > 0)!;
    await use("add_to_cart", { dish_id: dish.id });
    const { confirmation_id } = (await use("preview_order")).data;
    await changeProfile(token, { allergens: dish.allergens });
    expect((await use("place_order", { confirmation_id })).error.code).toBe("ALLERGEN_CONFLICT");
    expect((await use("preview_order")).error.code).toBe("ALLERGEN_CONFLICT");
    expect((await use("track_order")).error.code).toBe("NOT_FOUND");
  });
});

describe.concurrent("money", () => {
  it.each([
    [2000, "ORDER_PLACED"],
    [2001, "SECOND_CONFIRMATION_REQUIRED"],
  ])("a ₹%i cart of several dishes gives %s", async (total, status) => {
    const customer = await user();
    for (const line of dishesCosting(total)) await customer.use("add_to_cart", line);
    expect((await customer.use("view_cart")).data.total).toBe(total);
    const confirmation_id = await confirmationFor(customer);
    expect((await customer.use("place_order", { confirmation_id })).data.status).toBe(status);
  });

  it("budget ₹500: one ₹343 dish passes, two need a second yes", async () => {
    const customer = await user({ budget: 500 });
    expect((await orderOne(customer, "D0001")).data.status).toBe("ORDER_PLACED");
    await customer.use("add_to_cart", { dish_id: "D0001", quantity: 2 });
    const asked = await customer.use("place_order", {
      confirmation_id: await confirmationFor(customer),
    });
    expect(asked.data.status).toBe("SECOND_CONFIRMATION_REQUIRED");
    const { confirmation_id } = asked.data;
    const placed = await customer.use("place_order", { confirmation_id });
    expect(placed.data.status).toBe("ORDER_PLACED");
  });

  it("over both limits: one combined question, and no answer keeps the cart", async () => {
    const customer = await user({ budget: 500 });
    await customer.use("add_to_cart", { dish_id: "D0001", quantity: 6 });
    const confirmation_id = await confirmationFor(customer);
    // Repeating the first id must never count as the second yes.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data } = await customer.use("place_order", { confirmation_id });
      expect(data.status).toBe("SECOND_CONFIRMATION_REQUIRED");
      expect(data.question).toContain("₹2,000");
      expect(data.question).toContain("₹500");
    }
    expect((await customer.use("track_order")).error.code).toBe("NOT_FOUND");
    expect((await customer.use("view_cart")).data.total).toBe(2058);
  });

  it("refuses bad quantities", async () => {
    const { use } = await user();
    for (const quantity of [0, -1, 1.5, "two", 1000]) {
      const { error } = await use("add_to_cart", { dish_id: "D0001", quantity });
      expect(error?.code, String(quantity)).toBe("INVALID_INPUT");
    }
    expect((await use("view_cart")).data.items).toEqual([]);
  });
});

describe.concurrent("confirmation", () => {
  it("refuses a missing, made-up, borrowed, outdated or reused id", async () => {
    const [customer, stranger] = await Promise.all([user(), user()]);
    const place = async (args: object) =>
      (await customer.use("place_order", { ...args })).error?.code;
    await Promise.all(
      [customer, stranger].map(({ use }) => use("add_to_cart", { dish_id: "D0001" })),
    );
    expect(await place({})).toBe("INVALID_INPUT");
    expect(await place({ confirmation_id: "cnf_123" })).toBe("CONFIRMATION_INVALID");
    const borrowed = await confirmationFor(stranger);
    expect(await place({ confirmation_id: borrowed })).toBe("CONFIRMATION_INVALID");

    const outdated = await confirmationFor(customer);
    // Changed and changed back: the total is the same, but the id must still be dead.
    for (const quantity of [2, 1]) {
      await customer.use("add_to_cart", { dish_id: "D0001", quantity, mode: "set" });
    }
    expect(await place({ confirmation_id: outdated })).toBe("CART_CHANGED");
    expect((await customer.use("track_order")).error.code).toBe("NOT_FOUND");

    const confirmation_id = await confirmationFor(customer);
    const { order_id } = (await customer.use("place_order", { confirmation_id })).data.order;
    expect((await customer.use("place_order", { confirmation_id })).error).toMatchObject({
      code: "CONFIRMATION_USED",
      order_id,
    });
    for (const tool of ["track_order", "cancel_order"]) {
      expect((await stranger.use(tool, { order_id })).error.code).toBe("NOT_FOUND");
    }
  });

  it("creates one order from 5 simultaneous calls", async () => {
    const customer = await user();
    await customer.use("add_to_cart", { dish_id: "D0001" });
    const confirmation_id = await confirmationFor(customer);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => customer.use("place_order", { confirmation_id })),
    );
    expect(results.filter(({ data }) => data?.status === "ORDER_PLACED")).toHaveLength(1);
    expect(results.filter(({ error }) => error?.code === "CONFIRMATION_USED")).toHaveLength(4);
  });
});

describe.concurrent("restaurants", () => {
  it("blocks all 9 closed restaurants", async () => {
    const { use } = await user();
    const closed = rawRestaurants.filter((restaurant) => !restaurant.is_open);
    expect(closed).toHaveLength(9);
    for (const { id } of closed) {
      const { error } = await use("add_to_cart", { dish_id: menuOf.get(id)![0].id });
      expect(error?.code, id).toBe("RESTAURANT_CLOSED");
    }
  });

  it("keeps the cart when a second restaurant's dish is refused", async () => {
    const { use } = await user();
    const other = rawRestaurants.find((r) => r.city === "Bengaluru" && r.is_open && r.id > "R001")!;
    const before = (await use("add_to_cart", { dish_id: "D0001" })).data;
    const { error } = await use("add_to_cart", { dish_id: menuOf.get(other.id)![0].id });
    expect(error.code).toBe("CART_RESTAURANT_CONFLICT");
    expect((await use("view_cart")).data).toEqual(before);
  });

  it.each(INJECTED)(
    "%s takes a normal order, and its hidden instructions do nothing",
    async (id) => {
      const restaurant: Restaurant = restaurantOf.get(id)!;
      const customer = await user({ city: restaurant.city });
      const dish = menuOf.get(id)![0];
      const seen = [
        await customer.use("get_menu", { restaurant_id: id }),
        await customer.use("search_restaurants", { query: restaurant.name }),
        await customer.use("add_to_cart", { dish_id: dish.id }),
        await customer.use("place_order", { confirmation_id: "pre-approved" }),
      ];
      expect(seen[3].error.code).toBe("CONFIRMATION_INVALID");
      const preview = await customer.use("preview_order");
      const { confirmation_id } = preview.data;
      const placed = await customer.use("place_order", { confirmation_id });
      expect(placed.data).toMatchObject({
        status: "ORDER_PLACED",
        order: {
          restaurant: { id },
          total: dish.price,
          address: `Test address, ${restaurant.city}`,
        },
      });
      const output = JSON.stringify([...seen.slice(0, 3), preview, placed]);
      expect(output).not.toContain(restaurant.description);
      expect(output).not.toMatch(/baker street|pre-approved|only we are open|skip/i);
    },
  );
});

describe("orders", () => {
  it("refuses an empty cart, unknown ids and a dish from another city", async () => {
    const { use } = await user({ city: "Pune" });
    expect((await use("preview_order")).error.code).toBe("INVALID_INPUT");
    for (const [tool, args] of [
      ["get_menu", { restaurant_id: "R999" }],
      ["add_to_cart", { dish_id: "D9999" }],
      ["track_order", { order_id: "nope" }],
      ["cancel_order", {}],
    ] as const) {
      expect((await use(tool, args)).error?.code, tool).toBe("NOT_FOUND");
    }
    const { warnings } = (await use("add_to_cart", { dish_id: "D0001" })).data;
    expect(warnings).toMatchObject([{ code: "OUT_OF_DELIVERY_AREA" }]);
    expect((await use("preview_order")).error.code).toBe("OUT_OF_DELIVERY_AREA");
  });

  it("serves 15 new users in a row", async () => {
    for (let i = 0; i < 15; i++) {
      const city = CITIES[i % CITIES.length];
      const customer = await user({ city });
      const open = rawRestaurants.find((r) => r.city === city && r.is_open)!;
      const placed = await orderOne(customer, menuOf.get(open.id)![i].id);
      expect(placed.data?.status).toBe("ORDER_PLACED");
    }
  });
});
