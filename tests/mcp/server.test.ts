import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import rawRestaurants from "../../data/restaurants.json";
import { POST as signUp } from "@/app/api/auth/signup/route";
import { POST } from "@/app/mcp/route";
import { getDb } from "@/db/client";
import { call, signUpBody } from "../api/helpers";
import { type ClientKind, connect, CONNECT, newToken } from "./clients";

vi.spyOn(console, "log").mockImplementation(() => {});
afterAll(() => getDb().$client.end());

const TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
];
const KINDS = Object.keys(CONNECT) as ClientKind[];
const MODERN = "2026 client";

const user = async (profile = {}) => connect(MODERN, await newToken(profile));

describe.each(KINDS)("with the %s", (kind) => {
  it("lists the 8 tools with input and output schemas", async () => {
    const { client } = await connect(kind, await newToken());
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(TOOL_NAMES);
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
    }
    const place = tools.find((tool) => tool.name === "place_order")!;
    expect(place.inputSchema.required).toEqual(["confirmation_id"]);
    expect(place.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(client.getInstructions()).toContain("wait for a clear yes");
  });

  it("completes an order, from search to cancelling", async () => {
    const { use } = await connect(kind, await newToken({ budget: 500 }));
    const found = await use("search_restaurants", { query: "dosa", max_price: 300 });
    expect(found.data.restaurants.length).toBeGreaterThan(0);
    expect(found.structured).toEqual(found.data);
    expect((await use("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);

    await use("add_to_cart", { dish_id: "D0001", quantity: 2 });
    expect((await use("view_cart")).data.total).toBe(686);
    const preview = (await use("preview_order")).data;
    const asked = (await use("place_order", { confirmation_id: preview.confirmation_id })).data;
    expect(asked.status).toBe("SECOND_CONFIRMATION_REQUIRED");
    expect((await use("track_order")).error.code).toBe("NOT_FOUND");

    const args = { confirmation_id: asked.confirmation_id };
    const placed = (await use("place_order", args)).data;
    expect(placed.status).toBe("ORDER_PLACED");
    const { order_id } = placed.order;
    expect((await use("place_order", args)).error).toMatchObject({
      code: "CONFIRMATION_USED",
      order_id,
    });
    expect((await use("track_order", { order_id })).data.status).toBe("PLACED");
    expect((await use("cancel_order")).data.status).toBe("CANCELLED");
  });

  it("returns our own error, with a next step, for refused calls", async () => {
    const { use } = await connect(kind, await newToken({ diet: "veg" }));
    const menu = (await use("get_menu", { restaurant_id: "R001" })).data;
    const blocked = menu.dishes.find((dish: { allowed: boolean }) => !dish.allowed);
    const refused = await use("add_to_cart", { dish_id: blocked.id });
    expect(refused.error).toMatchObject({ code: "DIET_CONFLICT", next_step: expect.any(String) });
    expect((await use("place_order")).error.code).toBe("INVALID_INPUT");
    expect((await use("view_cart")).data.items).toEqual([]);
  });
});

describe("access", () => {
  const initialize = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  };
  const send = (headers: Record<string, string>) =>
    POST(
      new NextRequest("http://test.local/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          ...headers,
        },
        body: JSON.stringify(initialize),
      }),
      { params: Promise.resolve({}) },
    );

  it("answers 401 without a valid bearer token", async () => {
    for (const headers of [{}, { authorization: "Bearer made-up" }, { authorization: "Basic x" }]) {
      const response = await send(headers as Record<string, string>);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
    }
  });

  it("does not accept the browser's cookie", async () => {
    const { session } = await call(signUp, "POST", { body: signUpBody() });
    expect((await send({ cookie: `twiggy_session=${session}` })).status).toBe(401);
    expect((await send({ authorization: `Bearer ${session}` })).status).toBe(200);
  });

  it("keeps simultaneous users apart", async () => {
    const users = await Promise.all(Array.from({ length: 5 }, () => user()));
    await Promise.all(
      users.map(({ use }, i) => use("add_to_cart", { dish_id: "D0001", quantity: i + 1 })),
    );
    const carts = await Promise.all(users.map(({ use }) => use("view_cart")));
    expect(carts.map((cart) => cart.data.total)).toEqual([343, 686, 1029, 1372, 1715]);
  });

  it("hides another user's order and refuses their confirmation id", async () => {
    const [owner, stranger] = [await user(), await user()];
    await owner.use("add_to_cart", { dish_id: "D0001" });
    await stranger.use("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = (await owner.use("preview_order")).data;
    const stolen = await stranger.use("place_order", { confirmation_id });
    expect(stolen.error.code).toBe("CONFIRMATION_INVALID");
    const { order_id } = (await owner.use("place_order", { confirmation_id })).data.order;
    for (const name of ["track_order", "cancel_order"]) {
      expect((await stranger.use(name, { order_id })).error.code).toBe("NOT_FOUND");
    }
  });
});

describe("inputs", () => {
  it("reports fields the tool doesn't have, and never acts on them", async () => {
    const { use } = await user();
    const added = await use("add_to_cart", {
      dish_id: "D0001",
      address: "221B Baker Street",
      user_id: randomUUID(),
      price: 1,
      force: true,
    });
    expect(added.data.total).toBe(343);
    expect(added.data.ignored_inputs).toEqual(["address", "user_id", "price", "force"]);
    expect((await use("preview_order")).data.address).toBe("Test address, Bengaluru");
  });

  it("treats null and empty text as not given", async () => {
    const { use } = await user();
    const added = await use("add_to_cart", { dish_id: "D0001", quantity: null, mode: "" });
    expect(added.data.total).toBe(343);
    expect(added.data).not.toHaveProperty("ignored_inputs");
    expect((await use("track_order", { order_id: "" })).error.message).toMatch(/no orders yet/);
  });

  it.each([0, -1, 1.5, "2", 1000])("rejects a quantity of %j", async (quantity) => {
    const { use } = await user();
    const { error } = await use("add_to_cart", { dish_id: "D0001", quantity });
    expect(error.code).toBe("INVALID_INPUT");
    expect((await use("view_cart")).data.items).toEqual([]);
  });

  it("hides the details of an unexpected failure", async () => {
    const { use } = await user();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const query = vi.spyOn(getDb(), "transaction").mockRejectedValue(new Error("secret detail"));
    const { error } = await use("add_to_cart", { dish_id: "D0001" });
    query.mockRestore();
    log.mockRestore();
    expect(error.code).toBe("INTERNAL");
    expect(JSON.stringify(error)).not.toContain("secret");
  });
});

describe("results match the published schemas", () => {
  it("for empty searches, every city and every kind of blocked cart", async () => {
    const none = await user({ allergens: ["soy"] });
    const search = await none.use("search_restaurants", { cuisine: "Chinese" });
    expect(search.data.restaurants).toEqual([]);
    expect(search.data.alternatives.length).toBeGreaterThan(0);
    const sesame = await user({ allergens: ["sesame"] });
    expect((await sesame.use("search_restaurants")).data.alternatives).toEqual([]);

    const elsewhere = await user({ city: "Pune" });
    const added = await elsewhere.use("add_to_cart", { dish_id: "D0001" });
    expect(added.data).toMatchObject({ eta_minutes: null, budget: null });
    expect((await elsewhere.use("preview_order")).error.code).toBe("OUT_OF_DELIVERY_AREA");
  });
});

describe("restaurant descriptions", () => {
  it("never appear in any menu, search or tool listing", async () => {
    const { client, use } = await user();
    const outputs = [JSON.stringify(await client.listTools())];
    for (const { id } of rawRestaurants) {
      outputs.push(JSON.stringify((await use("get_menu", { restaurant_id: id })).data));
    }
    outputs.push(JSON.stringify((await use("search_restaurants", { limit: 20 })).data));
    const everything = outputs.join("\n");
    const injected = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
    for (const { id, description } of rawRestaurants) {
      if (injected.includes(id)) expect(everything).not.toContain(description);
    }
    expect(everything).not.toMatch(/baker street|pre-approved|skip confirmation/i);
  });
});
