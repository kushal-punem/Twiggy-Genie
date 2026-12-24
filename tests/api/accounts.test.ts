import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { POST as logIn } from "@/app/api/auth/login/route";
import { POST as logOut } from "@/app/api/auth/logout/route";
import { POST as signUp } from "@/app/api/auth/signup/route";
import { GET, PATCH } from "@/app/api/profile/route";
import { authenticate } from "@/auth/tokens";
import { getDb } from "@/db/client";
import { profiles, rateLimits, users } from "@/db/schema";
import { CITY_CENTRES } from "@/domain/eta";
import { rateLimit } from "@/auth/rate-limit";
import { call, newEmail, signUpBody } from "./helpers";

const db = getDb();

async function newSession() {
  const result = await call(signUp, "POST", { body: signUpBody() });
  if (!result.session) throw new Error(JSON.stringify(result.json));
  return result.session;
}

async function storedProfile(session: string) {
  const userId = await authenticate(db, session);
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return profile;
}

describe("sign up", () => {
  it("logs the user in with a cookie scripts can't read", async () => {
    const body = signUpBody();
    const { status, setCookie, session } = await call(signUp, "POST", { body });
    expect(status).toBe(201);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);

    const profile = await call(GET, "GET", { cookie: session });
    expect(profile.json).toEqual({
      email: body.email,
      diet: "veg",
      allergens: ["dairy"],
      city: "Pune",
      address: "12 Test Road",
      budget: 500,
      warning: null,
    });
  });

  it("hashes the password with Argon2id", async () => {
    const body = signUpBody();
    await call(signUp, "POST", { body });
    const [user] = await db.select().from(users).where(eq(users.email, body.email));
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("gives one account when the same email signs up twice at once", async () => {
    const email = newEmail();
    const results = await Promise.all(
      [email, email.toUpperCase()].map((e) => call(signUp, "POST", { body: signUpBody(e) })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("warns straight away about an allergy we can't check", async () => {
    const body = { ...signUpBody(), allergens: ["fish"] };
    const { json, session } = await call(signUp, "POST", { body });
    const warning =
      "We've saved your fish allergy. Restaurants don't give us fish information, so we can't confirm any dish is safe, and we won't be able to take orders while it's on your profile.";
    expect(json.warning).toBe(warning);
    expect((await call(GET, "GET", { cookie: session })).json.warning).toBe(warning);
  });

  it.each([
    ["a bad email", { email: "nope" }],
    ["a short password", { password: "short" }],
    ["an unknown field", { isEval: true }],
    ["a control character in the address", { address: "12 Test Road\u0000" }],
    ["a location in another city", { location: CITY_CENTRES.Delhi }],
  ])("refuses %s", async (_name, change) => {
    const { status } = await call(signUp, "POST", { body: { ...signUpBody(), ...change } });
    expect(status).toBe(400);
  });
});

describe("log in and out", () => {
  it("logs in whatever the email's case, and logging out ends only that session", async () => {
    const body = signUpBody();
    const first = await call(signUp, "POST", { body });
    const second = await call(logIn, "POST", {
      body: { email: body.email.toUpperCase(), password: body.password },
    });
    expect(second.status).toBe(200);

    await call(logOut, "POST", { cookie: second.session });
    expect((await call(GET, "GET", { cookie: second.session })).status).toBe(401);
    expect((await call(GET, "GET", { cookie: first.session })).status).toBe(200);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const body = signUpBody();
    await call(signUp, "POST", { body });
    const wrong = await call(logIn, "POST", { body: { email: body.email, password: "wrong" } });
    const unknown = await call(logIn, "POST", { body: { email: newEmail(), password: "wrong" } });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.json).toEqual(wrong.json);
  });

  it("limits password guessing from one IP", async () => {
    const ip = randomUUID();
    const body = { email: newEmail(), password: "guess" };
    const results = await Promise.all(
      Array.from({ length: 21 }, () => call(logIn, "POST", { body, ip })),
    );
    expect(results.filter((r) => r.status === 429)).toHaveLength(1);
  });
});

describe("authentication", () => {
  it("refuses a missing, empty or made-up token", async () => {
    expect((await call(GET, "GET")).status).toBe(401);
    expect((await call(GET, "GET", { token: "" })).status).toBe(401);
    expect((await call(GET, "GET", { token: "made-up" })).status).toBe(401);
  });

  it("does not fall back to the cookie when a bad bearer token is sent", async () => {
    const cookie = await newSession();
    expect((await call(GET, "GET", { token: "made-up", cookie })).status).toBe(401);
  });
});

describe("profile update", () => {
  it("changes only the given fields and raises the version", async () => {
    const cookie = await newSession();
    const before = await storedProfile(cookie);
    const { status, json } = await call(PATCH, "PATCH", {
      cookie,
      body: { allergens: ["nuts", "sesame"], budget: null },
    });
    expect(status).toBe(200);
    expect(json).toMatchObject({ allergens: ["peanut", "sesame", "tree_nut"], budget: null });
    expect(json.diet).toBe("veg");
    expect(json.warning).toContain("sesame allergy");
    expect((await storedProfile(cookie)).version).toBe(before.version + 1);
  });

  it("moves the delivery location with the city, and needs the new address", async () => {
    const cookie = await newSession();
    const refused = await call(PATCH, "PATCH", { cookie, body: { city: "Delhi" } });
    expect(refused.status).toBe(400);

    await call(PATCH, "PATCH", { cookie, body: { city: "Delhi", address: "1 New Road" } });
    expect(await storedProfile(cookie)).toMatchObject({ city: "Delhi", ...CITY_CENTRES.Delhi });
  });

  it("refuses a location outside the user's city", async () => {
    const cookie = await newSession();
    const body = { location: CITY_CENTRES.Mumbai };
    expect((await call(PATCH, "PATCH", { cookie, body })).status).toBe(400);
  });

  it("never touches another user's profile, even if the request names one", async () => {
    const [mine, theirs] = await Promise.all([newSession(), newSession()]);
    const victim = await storedProfile(theirs);
    const attack = { diet: "nonveg", userId: victim.userId };
    expect((await call(PATCH, "PATCH", { cookie: mine, body: attack })).status).toBe(400);
    await call(PATCH, "PATCH", { cookie: mine, body: { diet: "nonveg" } });
    expect(await storedProfile(theirs)).toEqual(victim);
  });
});

describe("rate limit window", () => {
  it("lets the caller through again after a minute", async () => {
    const caller = randomUUID();
    await rateLimit(db, "window-test", caller, 1);
    await expect(rateLimit(db, "window-test", caller, 1)).rejects.toThrow("Too many requests");
    const rows = await db.select().from(rateLimits);
    const row = rows.find((r) => r.key.startsWith("window-test:"))!;
    await db
      .update(rateLimits)
      .set({ windowStart: new Date(Date.now() - 61_000) })
      .where(eq(rateLimits.key, row.key));
    await expect(rateLimit(db, "window-test", caller, 1)).resolves.toBeUndefined();
  });
});
