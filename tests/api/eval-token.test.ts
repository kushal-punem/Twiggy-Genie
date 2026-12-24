import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import intents from "../../data/intents.json";
import { POST } from "@/app/api/eval/token/route";
import { GET } from "@/app/api/profile/route";
import { authenticate } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { authTokens, profiles } from "@/db/schema";
import { CITIES, DIETS } from "@/domain/constants";
import { CITY_CENTRES } from "@/domain/eta";
import { call } from "./helpers";

const db = getDb();
const create = (body: unknown, ip?: string) => call(POST, "POST", { body, ip });

describe("POST /api/eval/token", () => {
  it("returns only a token, which opens the requested profile", async () => {
    const body = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 };
    const { status, json } = await create(body);
    expect(status).toBe(200);
    expect(Object.keys(json)).toEqual(["token"]);

    const profile = await call(GET, "GET", { token: json.token });
    expect(profile.json).toMatchObject({ ...body, warning: null });
  });

  it("accepts every diet in every city", async () => {
    const pairs = DIETS.flatMap((diet) => CITIES.map((city) => ({ diet, city, allergens: [] })));
    const results = await Promise.all(pairs.map((body) => create(body)));
    expect(results.map((r) => r.status)).toEqual(pairs.map(() => 200));
  });

  it("accepts all 40 sample profiles", async () => {
    const results = await Promise.all(intents.map((intent) => create(intent.profile)));
    expect(results.every((r) => r.status === 200)).toBe(true);
  });

  it("accepts loose spelling, and missing or null optional fields", async () => {
    const { json } = await create({ diet: "Non-Veg", city: "bangalore", budget: null });
    const profile = await call(GET, "GET", { token: json.token });
    expect(profile.json).toMatchObject({
      diet: "nonveg",
      city: "Bengaluru",
      allergens: [],
      budget: null,
    });
  });

  it("creates a separate user on every call, placed at the city centre", async () => {
    const body = { diet: "jain", allergens: [], city: "Delhi" };
    const [a, b] = await Promise.all([create(body), create(body)]);
    const userA = await authenticate(db, a.json.token);
    expect(userA).not.toBe(await authenticate(db, b.json.token));
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userA));
    expect({ lat: profile.lat, lng: profile.lng }).toEqual(CITY_CENTRES.Delhi);
  });

  it.each([
    ["unknown diet", { diet: "vegan", city: "Pune" }],
    ["unknown city", { diet: "veg", city: "Kolkata" }],
    ["missing city", { diet: "veg" }],
    ["zero budget", { diet: "veg", city: "Pune", budget: 0 }],
    ["text budget", { diet: "veg", city: "Pune", budget: "500" }],
    ["allergens as text", { diet: "veg", city: "Pune", allergens: "peanut" }],
    ["a list", []],
  ])("refuses %s with a clear error", async (_name, body) => {
    const { status, json } = await create(body);
    expect(status).toBe(400);
    expect(json.error.code).toBe("INVALID_INPUT");
    expect(json.error.message).not.toBe("");
  });

  it("refuses a body that isn't JSON", async () => {
    const { status, json } = await call(POST, "POST", { raw: "{oops" });
    expect(status).toBe(400);
    expect(json.error.message).toBe("The request body must be valid JSON.");
  });

  it("allows 60 tokens a minute per IP, then refuses, without affecting others", async () => {
    const ip = randomUUID();
    const body = { diet: "veg", city: "Pune" };
    const results = await Promise.all(Array.from({ length: 62 }, () => create(body, ip)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(60);
    expect(results.filter((r) => r.status === 429)).toHaveLength(2);
    expect((await create(body)).status).toBe(200);
  });

  it("stores only a hash, and expires the token after 7 days", async () => {
    const { json } = await create({ diet: "veg", city: "Pune" });
    const userId = await authenticate(db, json.token);
    const [row] = await db.select().from(authTokens).where(eq(authTokens.userId, userId));
    expect(row.tokenHash).not.toContain(json.token);
    const days = (row.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(7, 2);

    await db.update(authTokens).set({ expiresAt: new Date() }).where(eq(authTokens.userId, userId));
    expect((await call(GET, "GET", { token: json.token })).status).toBe(401);
  });
});
