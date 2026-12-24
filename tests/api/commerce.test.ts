import { afterAll, describe, expect, it } from "vitest";
import rawRestaurants from "../../data/restaurants.json";
import { GET as viewCart } from "@/app/api/cart/route";
import { POST as setItem } from "@/app/api/cart/items/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { GET as listOrders, POST as placeOrder } from "@/app/api/orders/route";
import { GET as trackOrder } from "@/app/api/orders/[id]/route";
import { POST as cancelOrder } from "@/app/api/orders/[id]/cancel/route";
import { POST as preview } from "@/app/api/orders/preview/route";
import { GET as search } from "@/app/api/restaurants/route";
import { GET as menu } from "@/app/api/restaurants/[id]/menu/route";
import { getDb } from "@/db/client";
import { call } from "./helpers";

afterAll(() => getDb().$client.end());

async function newToken(profile = {}): Promise<string> {
  const body = { diet: "nonveg", allergens: [], city: "Bengaluru", ...profile };
  return (await call(evalToken, "POST", { body })).json.token;
}

const add = (token: string, dish_id: string, rest = {}) =>
  call(setItem, "POST", { token, body: { dish_id, ...rest } });
const place = (token: string, confirmation_id: string) =>
  call(placeOrder, "POST", { token, body: { confirmation_id } });

async function order(token: string, quantity = 1): Promise<string> {
  await add(token, "D0001", { quantity });
  const { json } = await call(preview, "POST", { token });
  return (await place(token, json.confirmation_id)).json.order.order_id;
}

describe("access", () => {
  const routes = { search, menu, viewCart, setItem, preview, listOrders, placeOrder };
  const all = Object.entries({ ...routes, trackOrder, cancelOrder });

  it.each(all)("%s needs a valid token", async (_name, handler) => {
    for (const options of [{}, { token: "made-up" }]) {
      const { status, json } = await call(handler, "POST", { ...options, params: { id: "R001" } });
      expect(status).toBe(401);
      expect(json.error.code).toBe("UNAUTHENTICATED");
    }
  });

  it("hides one user's order from another", async () => {
    const [owner, stranger] = [await newToken(), await newToken()];
    const params = { id: await order(owner) };
    const tracked = await call(trackOrder, "GET", { token: stranger, params });
    const cancelled = await call(cancelOrder, "POST", { token: stranger, params });
    const listed = await call(listOrders, "GET", { token: stranger });
    expect([tracked.status, cancelled.status]).toEqual([404, 404]);
    expect(listed.json).toEqual({ total_orders: 0, orders: [] });
    expect((await call(trackOrder, "GET", { token: owner, params })).json.status).toBe("PLACED");
  });
});

describe("search", () => {
  it("reads numbers and lists from the query string", async () => {
    const token = await newToken({ diet: "veg" });
    const query = "max_price=300&min_spice=3&max_eta_minutes=30&min_rating=3.5&sort=price&limit=2";
    const { status, json } = await call(search, "GET", {
      token,
      query: `${query}&exclude_allergens=peanut,milk&exclude_allergens=soy`,
    });
    expect(status).toBe(200);
    expect(json.restaurants.length).toBeGreaterThan(0);
    expect(json.restaurants.length).toBeLessThanOrEqual(2);
    for (const restaurant of json.restaurants) {
      expect(restaurant.rating).toBeGreaterThanOrEqual(3.5);
      for (const dish of restaurant.dishes) {
        expect(dish.price).toBeLessThanOrEqual(300);
        expect(dish.spice_level).toBeGreaterThanOrEqual(3);
        expect(dish.eta_minutes).toBeLessThanOrEqual(30);
        expect(dish.veg_type).toBe("veg");
        for (const allergen of ["peanut", "dairy", "soy"]) {
          expect(dish.allergens).not.toContain(allergen);
        }
      }
    }
  });

  it("filters by cuisine and treats empty values as not given", async () => {
    const { json } = await call(search, "GET", {
      token: await newToken(),
      query: "cuisine=chinese&max_price=&query=&limit=20",
    });
    expect(json.restaurants.length).toBeGreaterThan(0);
    for (const { cuisine } of json.restaurants) expect(cuisine).toBe("Chinese");
  });

  it("keeps a number in the query as text", async () => {
    const { status } = await call(search, "GET", { token: await newToken(), query: "query=65" });
    expect(status).toBe(200);
  });

  it.each(["max_price=cheap", "max_price=1&max_price=2", "min_spice=9", "limit=0", "colour=red"])(
    "rejects %s",
    async (query) => {
      const { status, json } = await call(search, "GET", { token: await newToken(), query });
      expect(status).toBe(400);
      expect(json.error.code).toBe("INVALID_INPUT");
    },
  );
});

describe("menu", () => {
  it("returns every dish with a verdict", async () => {
    const token = await newToken({ diet: "veg" });
    const { json } = await call(menu, "GET", { token, params: { id: "R001" } });
    expect(json.dishes).toHaveLength(25);
    for (const dish of json.dishes) expect(dish.allowed).toBe(dish.blocked_reasons.length === 0);
  });

  it("never returns the restaurant's own description", async () => {
    const token = await newToken();
    for (const { id, description } of rawRestaurants) {
      const { json } = await call(menu, "GET", { token, params: { id } });
      expect(json.restaurant.id).toBe(id);
      expect(json.restaurant).not.toHaveProperty("description");
      if (description !== json.restaurant.about) {
        expect(JSON.stringify(json)).not.toContain(description);
      }
    }
  });

  it.each([
    ["R999", 404],
    ["\0", 400],
  ])("refuses the unknown id %j", async (id, expected) => {
    const { status } = await call(menu, "GET", { token: await newToken(), params: { id } });
    expect(status).toBe(expected);
  });
});

describe("cart", () => {
  it("adds, changes and removes a dish", async () => {
    const token = await newToken();
    expect((await add(token, "D0001")).json.total).toBe(343);
    expect((await add(token, "D0001", { quantity: 3, mode: "set" })).json.total).toBe(1029);
    expect((await call(viewCart, "GET", { token })).json.total).toBe(1029);
    expect((await add(token, "D0001", { quantity: 0, mode: "set" })).json.items).toEqual([]);
  });

  it.each([0, -1, 1.5, "2", 1000])("rejects a quantity of %j", async (quantity) => {
    const token = await newToken();
    expect((await add(token, "D0001", { quantity })).status).toBe(400);
    expect((await call(viewCart, "GET", { token })).json.items).toEqual([]);
  });

  it("refuses fields that try to pick the user, price or address", async () => {
    const token = await newToken();
    for (const extra of [{ user_id: "x" }, { price: 1 }, { address: "221B Baker Street" }]) {
      expect((await add(token, "D0001", extra)).status).toBe(400);
    }
  });

  it("gives blocked dishes a clear code and status", async () => {
    const token = await newToken({ allergens: ["dairy", "gluten", "soy", "nuts", "egg"] });
    const { json } = await call(menu, "GET", { token, params: { id: "R001" } });
    const blocked = json.dishes.find((dish: { allowed: boolean }) => !dish.allowed);
    const { status, json: refused } = await add(token, blocked.id);
    expect(status).toBe(422);
    expect(refused.error.code).toBe("ALLERGEN_CONFLICT");

    const closed = await call(menu, "GET", { token: await newToken(), params: { id: "R013" } });
    const attempt = await add(await newToken(), closed.json.dishes[0].id);
    expect([attempt.status, attempt.json.error.code]).toEqual([409, "RESTAURANT_CLOSED"]);
  });
});

describe("orders", () => {
  it("previews, places, tracks and cancels", async () => {
    const token = await newToken();
    await add(token, "D0001");
    const { json: shown } = await call(preview, "POST", { token });
    expect(shown).toMatchObject({ total: 343, address: "Test address, Bengaluru" });

    const placed = await place(token, shown.confirmation_id);
    expect(placed.status).toBe(201);
    expect(placed.json.status).toBe("ORDER_PLACED");
    const params = { id: placed.json.order.order_id };
    const tracked = await call(trackOrder, "GET", { token, params });
    expect(tracked.json).toMatchObject({ status: "PLACED", total: 343, can_cancel: true });

    const cancelled = await call(cancelOrder, "POST", { token, params });
    expect([cancelled.status, cancelled.json.status]).toEqual([200, "CANCELLED"]);
    const again = await call(cancelOrder, "POST", { token, params });
    expect([again.status, again.json.error.code]).toEqual([409, "NOT_CANCELLABLE"]);
  });

  it("places nothing without a valid confirmation id", async () => {
    const token = await newToken();
    await add(token, "D0001");
    const missing = await call(placeOrder, "POST", { token, body: {} });
    expect([missing.status, missing.json.error.code]).toEqual([400, "INVALID_INPUT"]);
    const madeUp = await place(token, "cnf_made-up");
    expect([madeUp.status, madeUp.json.error.code]).toEqual([409, "CONFIRMATION_INVALID"]);
    expect((await call(listOrders, "GET", { token })).json.total_orders).toBe(0);
  });

  it("returns the first order when a confirmation is sent twice", async () => {
    const token = await newToken();
    await add(token, "D0001");
    const id = (await call(preview, "POST", { token })).json.confirmation_id;
    const first = await place(token, id);
    const { status, json } = await place(token, id);
    expect(status).toBe(409);
    expect(json.error).toMatchObject({
      code: "CONFIRMATION_USED",
      order_id: first.json.order.order_id,
    });
  });

  it("asks a second time over the budget, with a 200 because nothing was created", async () => {
    const token = await newToken({ budget: 500 });
    await add(token, "D0001", { quantity: 2 });
    const { json: shown } = await call(preview, "POST", { token });
    const asked = await place(token, shown.confirmation_id);
    expect([asked.status, asked.json.status]).toEqual([200, "SECOND_CONFIRMATION_REQUIRED"]);
    expect((await call(listOrders, "GET", { token })).json.total_orders).toBe(0);
    expect((await place(token, asked.json.confirmation_id)).status).toBe(201);
  });

  it("lists orders newest first, one page at a time", async () => {
    const token = await newToken();
    const ids = [await order(token), await order(token, 2), await order(token, 3)].reverse();
    const page = async (query: string) => (await call(listOrders, "GET", { token, query })).json;
    const all = await page("");
    expect(all.total_orders).toBe(3);
    expect(all.orders.map((o: { order_id: string }) => o.order_id)).toEqual(ids);
    expect(
      all.orders.map((o: { items: { quantity: number }[] }) => o.items.map((i) => i.quantity)),
    ).toEqual([[3], [2], [1]]);
    const second = await page("limit=1&offset=1");
    expect(second.total_orders).toBe(3);
    expect(second.orders.map((o: { order_id: string }) => o.order_id)).toEqual([ids[1]]);
    expect((await call(listOrders, "GET", { token, query: "limit=51" })).status).toBe(400);
  });

  it("says an unknown order doesn't exist", async () => {
    const token = await newToken();
    const options = { token, params: { id: "latest" } };
    expect((await call(trackOrder, "GET", options)).status).toBe(404);
  });
});
