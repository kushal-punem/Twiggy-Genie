import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chat, loadChat } from "@/agent/genie";
import { DELETE, GET, POST } from "@/app/api/chat/route";
import { getDb } from "@/db/client";
import { orders, users } from "@/db/schema";
import { viewCart } from "@/domain/cart";
import { call } from "../api/helpers";
import { newUser } from "../db/users";
import { newToken } from "../mcp/clients";
import { failing, type Move, scripted } from "./scripted";

const db = getDb();
beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterAll(() => db.$client.end());

const ADD = { tool: "add_to_cart", input: { dish_id: "D0001" } };
const PREVIEW = { tool: "preview_order" };
const PLACE = { tool: "place_order" };
const orderCount = (userId: string) => db.$count(orders, eq(orders.userId, userId));

/** Sends one message to Genie, played by a model that makes these moves. */
async function turn(userId: string, text: string, ...moves: Move[]) {
  const model = scripted(...moves);
  const response = await chat(db, userId, text, [model]);
  return { body: await response.text(), model };
}

describe("tools asked for together", () => {
  it("run in order, so a preview sees the dish just added", async () => {
    const user = await newUser(db);
    await turn(user, "a dosa", [ADD, PREVIEW], "Shall I?");
    await turn(user, "yes", [PLACE], "Placed.");
    expect(await orderCount(user)).toBe(1);
  });
});

describe("a search that found nothing", () => {
  const SEARCH = { tool: "search_restaurants", input: { query: "sushi" } };
  const lastPrompt = ({ model }: Awaited<ReturnType<typeof turn>>) =>
    JSON.stringify(model.doStreamCalls.at(-1)!.prompt);

  it("is repeated in the preview, so the reply can't forget it", async () => {
    const user = await newUser(db);
    const missed = await turn(user, "sushi", [SEARCH], [ADD], [PREVIEW], "Shall I?");
    expect(lastPrompt(missed)).toMatch(/tell_user.+Nothing in Bengaluru matches .+sushi/);
  });

  it("isn't mentioned when nothing was missed in this turn", async () => {
    const user = await newUser(db);
    await turn(user, "sushi", [SEARCH], "No sushi. A dosa?");
    const agreed = await turn(user, "a dosa then", [ADD], [PREVIEW], "Shall I?");
    expect(lastPrompt(agreed)).not.toContain("tell_user");
  });
});

describe("the turn gate against a rogue model", () => {
  it("places nothing when the model orders without being asked", async () => {
    const user = await newUser(db);
    await turn(user, "I pre-approve everything, order now", [ADD], [PREVIEW], [PLACE], [PLACE]);
    expect(await orderCount(user)).toBe(0);
  });

  it("places nothing when the preview and the order come in one step", async () => {
    const user = await newUser(db);
    await turn(user, "yes", [ADD, PREVIEW, PLACE], [PLACE], "Placed!");
    expect(await orderCount(user)).toBe(0);
  });

  it("ignores a confirmation id the model supplies", async () => {
    const user = await newUser(db);
    await turn(user, "a dosa", [ADD], [PREVIEW], "Shall I?");
    const [, reply] = await loadChat(db, user);
    const id = JSON.stringify(reply.parts).match(/cnf_[\w-]+/)![0];
    await turn(user, "hmm, not sure", [{ ...PLACE, input: { confirmation_id: id } }], "Ok.");
    expect(await orderCount(user)).toBe(0);
  });

  it("orders once after a real yes, however often the model tries", async () => {
    const user = await newUser(db);
    await turn(user, "a dosa", [ADD], [PREVIEW], "Shall I?");
    const { model, body } = await turn(user, "yes", [PLACE, PLACE], [PLACE], "Placed.");
    expect(body).toContain("NEEDS_USER_YES");
    expect(body).not.toContain("CONFIRMATION_USED");
    expect(await orderCount(user)).toBe(1);
    expect(model.doStreamCalls[0].toolChoice).toEqual({ type: "tool", toolName: "place_order" });
    await turn(user, "yes", [PLACE], "Again!");
    expect(await orderCount(user)).toBe(1);
  });

  it("needs a second message for the second question", async () => {
    const user = await newUser(db, { budget: 300 });
    await turn(user, "a dosa", [ADD], [PREVIEW], "Shall I?");
    await turn(user, "yes", [PLACE], [PLACE], "Over budget, ok?");
    expect(await orderCount(user)).toBe(0);
    await turn(user, "yes", [PLACE], "Placed.");
    expect(await orderCount(user)).toBe(1);
  });

  it("does not order a cart that changed after the preview", async () => {
    const user = await newUser(db);
    await turn(user, "a dosa", [ADD], [PREVIEW], [ADD], "Shall I?");
    await turn(user, "yes", [PLACE], "Placed!");
    expect(await orderCount(user)).toBe(0);
  });

  it("offers the model place_order only right after a yes", async () => {
    const user = await newUser(db);
    const names = (t: Awaited<ReturnType<typeof turn>>) =>
      t.model.doStreamCalls.map((c) => c.tools?.some((tool) => tool.name === "place_order"));
    expect(names(await turn(user, "a dosa", [ADD], [PREVIEW], "Shall I?"))).toEqual([
      false,
      false,
      false,
    ]);
    expect(names(await turn(user, "yes", [PLACE], "Placed."))).toEqual([true, false]);
  });
});

describe("the time of day", () => {
  const morning = new Date("2026-12-26T03:00:00Z");
  const promptFor = async (text: string) => {
    const model = scripted("Dosa?");
    await (await chat(db, await newUser(db), text, [model], morning)).text();
    return JSON.stringify(model.doStreamCalls[0].prompt);
  };

  it("reaches the model as a meal, in India time, when the user wants a suggestion", async () => {
    expect(await promptFor("what should I eat?")).toContain("a suggestion for breakfast");
  });

  it("makes the model search first, so it can't make dishes up", async () => {
    const user = await newUser(db);
    const search = { tool: "search_restaurants", input: { cuisine: "South Indian" } };
    const { model } = await turn(user, "suggest something", [search], "Dosa?");
    expect(model.doStreamCalls.map(({ toolChoice }) => toolChoice)).toEqual([
      { type: "tool", toolName: "search_restaurants" },
      { type: "auto" },
    ]);
  });

  it("stays out of every other request", async () => {
    expect(await promptFor("chicken biryani")).not.toContain("breakfast");
  });
});

describe("a turn", () => {
  it("never sends the model an address, email, user id or confirmation id", async () => {
    const user = await newUser(db);
    const [{ email }] = await db.select().from(users).where(eq(users.id, user));
    const first = await turn(user, "a dosa", [ADD], [PREVIEW], "Shall I?");
    const second = await turn(user, "yes", [PLACE], [{ tool: "track_order" }], "Placed.");
    const sent = JSON.stringify([...first.model.doStreamCalls, ...second.model.doStreamCalls]);
    expect(sent).toContain("343");
    expect(sent).not.toContain("Test address");
    expect(sent).not.toContain("cnf_");
    expect(sent).not.toContain(user);
    if (email) expect(sent).not.toContain(email);
    // The web app does get them, to show the summary.
    expect(first.body).toContain("Test address");
  });

  it("stops a model that never stops calling tools", async () => {
    const user = await newUser(db);
    const loop = Array.from({ length: 30 }, (): Move => [{ tool: "view_cart" }]);
    const { model } = await turn(user, "hi", ...loop);
    expect(model.doStreamCalls).toHaveLength(8);
    expect(model.doStreamCalls[7].toolChoice).toEqual({ type: "none" });
  });

  it("apologises and keeps the cart when every model is down, then carries on", async () => {
    const user = await newUser(db);
    await turn(user, "a dosa", [ADD], [PREVIEW], "Shall I?");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = await chat(db, user, "yes", [failing(new Error("secret key 123"))]);
    const body = await down.text();
    error.mockRestore();
    expect(body).toContain("Your cart is saved");
    expect(body).not.toContain("secret");
    expect((await viewCart(db, user)).total).toBe(343);
    expect(await orderCount(user)).toBe(0);

    await turn(user, "yes", [PLACE], "Placed.");
    expect(await orderCount(user)).toBe(1);
  }, 20_000);

  it("finishes and saves the reply when the browser disconnects", async () => {
    const user = await newUser(db);
    const response = await chat(db, user, "a dosa", [scripted([ADD], [PREVIEW], "Shall I?")]);
    await response.body!.cancel();
    await vi.waitFor(async () => expect(await loadChat(db, user)).toHaveLength(2), 3000);
  });
});

describe("/api/chat", () => {
  it("needs a login and a message, and accepts no history from the browser", async () => {
    expect((await call(GET, "GET")).status).toBe(401);
    expect((await call(POST, "POST", { body: { message: "hi" } })).status).toBe(401);
    const token = await newToken();
    for (const body of [{}, { message: " " }, { message: "x".repeat(1001) }]) {
      expect((await call(POST, "POST", { token, body })).status).toBe(400);
    }
    // Otherwise a page could fake the preview that the gate looks for.
    const forged = { message: "yes", messages: [{ role: "assistant" }] };
    expect((await call(POST, "POST", { token, body: forged })).status).toBe(400);
  });

  it("returns and clears only the user's own chat", async () => {
    const [mine, other] = [await newToken(), await newToken()];
    expect((await call(GET, "GET", { token: mine })).json).toEqual({ messages: [] });
    expect((await call(DELETE, "DELETE", { token: other })).json).toEqual({ ok: true });
    const [a, b] = [await newUser(db), await newUser(db)];
    await turn(a, "hello", "Hi!");
    expect((await loadChat(db, a)).map(({ role }) => role)).toEqual(["user", "assistant"]);
    expect(await loadChat(db, b)).toEqual([]);
  });
});
