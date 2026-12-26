import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DELETE, GET, POST } from "@/app/api/auth/assistant/route";
import { POST as demo } from "@/app/api/auth/demo/route";
import { POST as signUp } from "@/app/api/auth/signup/route";
import { GET as profile } from "@/app/api/profile/route";
import { connect, rawStatus } from "../mcp/clients";
import { call, signUpBody } from "./helpers";

const newSession = async () => (await call(signUp, "POST", { body: signUpBody() })).session!;
const mcpStatus = (token: string) => rawStatus({ authorization: `Bearer ${token}` });

describe("connecting an assistant", () => {
  it("gives a token that uses the user's own profile over MCP", async () => {
    const cookie = await newSession();
    expect((await call(GET, "GET", { cookie })).json).toEqual({ connected: false });
    const { status, json } = await call(POST, "POST", { cookie });
    expect(status).toBe(201);
    expect((await call(GET, "GET", { cookie })).json).toEqual({ connected: true });

    // The user in signUpBody is a vegetarian in Pune.
    const { use } = await connect("2026 client", json.token);
    const { data } = await use("search_restaurants", { query: "chicken" });
    expect(data).toMatchObject({ city: "Pune", total_restaurants: 0 });
  });

  it("turns off the old token when a new one is made, and all of them on disconnect", async () => {
    const cookie = await newSession();
    const first = (await call(POST, "POST", { cookie })).json.token;
    const second = (await call(POST, "POST", { cookie })).json.token;
    expect(await mcpStatus(first)).toBe(401);
    expect(await mcpStatus(second)).not.toBe(401);

    expect((await call(DELETE, "DELETE", { cookie })).json).toEqual({ connected: false });
    expect(await mcpStatus(second)).toBe(401);
    // The browser stays logged in.
    expect((await call(profile, "GET", { cookie })).status).toBe(200);
  });

  it("never touches another user's token", async () => {
    const [mine, theirs] = [await newSession(), await newSession()];
    const { token } = (await call(POST, "POST", { cookie: theirs })).json;
    await call(POST, "POST", { cookie: mine });
    await call(DELETE, "DELETE", { cookie: mine });
    expect(await mcpStatus(token)).not.toBe(401);
  });

  it("can't be done with an assistant's token, or without logging in", async () => {
    const { token } = (await call(POST, "POST", { cookie: await newSession() })).json;
    for (const [handler, method] of [
      [POST, "POST"],
      [DELETE, "DELETE"],
    ] as const) {
      expect((await call(handler, method, { token })).status).toBe(401);
      expect((await call(handler, method)).status).toBe(401);
    }
    expect(await mcpStatus(token)).not.toBe(401);
  });
});

describe("the demo", () => {
  it("logs each visitor in as a new guest with a full profile", async () => {
    const [one, two] = [await call(demo, "POST"), await call(demo, "POST")];
    expect(one.status).toBe(201);
    expect(one.setCookie).toMatch(/HttpOnly/i);
    expect(one.session).not.toBe(two.session);
    expect((await call(profile, "GET", { cookie: one.session })).json).toMatchObject({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
  });

  it("stays logged in after connecting and disconnecting an assistant", async () => {
    const cookie = (await call(demo, "POST")).session!;
    await call(POST, "POST", { cookie });
    await call(DELETE, "DELETE", { cookie });
    expect((await call(profile, "GET", { cookie })).status).toBe(200);
  });

  it("limits how fast one address can make guests", async () => {
    const ip = randomUUID();
    const results = [];
    for (let i = 0; i < 11; i += 1) results.push((await call(demo, "POST", { ip })).status);
    expect(results).toEqual([...Array(10).fill(201), 429]);
  });
});
