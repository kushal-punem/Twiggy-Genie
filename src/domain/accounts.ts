import { hash, verify } from "@node-rs/argon2";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { EVAL_TOKEN_DAYS, issueToken, SESSION_DAYS } from "../auth/tokens";
import type { Db, DbOrTx } from "../db/client";
import { profiles, users } from "../db/schema";
import { normalizeAllergens } from "./allergens";
import { CITIES } from "./constants";
import { DomainError } from "./errors";
import { CITY_CENTRES, distanceKm } from "./eta";
import { allergyWarning } from "./guardrails";
import { parseCity, parseDiet } from "./profile";

/** Further than this from the centre is not that city, so delivery times would be nonsense. */
const MAX_KM_FROM_CENTRE = 40;

export const dietField = z.string().transform((text, ctx) => {
  const diet = parseDiet(text);
  if (diet) return diet;
  ctx.addIssue("Diet must be veg, jain, eggetarian or nonveg.");
  return z.NEVER;
});

const cityField = z.string().transform((text, ctx) => {
  const city = parseCity(text);
  if (city) return city;
  ctx.addIssue(`We only deliver in ${CITIES.join(", ")}.`);
  return z.NEVER;
});

export const allergensField = z.array(z.string().max(100)).max(50).transform(normalizeAllergens);
const budgetField = z.int().positive().max(1_000_000).nullable();
const addressField = z
  .string()
  .trim()
  .min(5)
  .max(300)
  .regex(/^\P{Cc}*$/u, "Address must be a single line of text.");
const locationField = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
const emailField = z.string().trim().toLowerCase().pipe(z.email().max(254));

const nearCity = (city: keyof typeof CITY_CENTRES, location: z.infer<typeof locationField>) =>
  distanceKm(location, CITY_CENTRES[city]) <= MAX_KM_FROM_CENTRE;

export const signUpInput = z
  .strictObject({
    email: emailField,
    password: z.string().min(8).max(128),
    diet: dietField,
    allergens: allergensField.default([]),
    city: cityField,
    address: addressField,
    location: locationField.optional(),
    budget: budgetField.default(null),
  })
  .refine((v) => !v.location || nearCity(v.city, v.location), {
    path: ["location"],
    message: "Location is not in the chosen city.",
  });

export const logInInput = z.strictObject({
  email: emailField,
  password: z.string().min(1).max(128),
});

export const profileUpdateInput = z
  .strictObject({
    diet: dietField.optional(),
    allergens: allergensField.optional(),
    city: cityField.optional(),
    address: addressField.optional(),
    location: locationField.optional(),
    budget: budgetField.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Give at least one field to change.")
  .refine((v) => !v.city || v.address, {
    path: ["address"],
    message: "A new city needs a new address.",
  });

/** Unknown fields are ignored here, and a missing or null list or budget means "none". */
export const evalTokenInput = z.object({
  diet: dietField,
  allergens: z
    .array(z.string().max(100))
    .max(50)
    .nullish()
    .transform((list) => normalizeAllergens(list ?? [])),
  city: cityField,
  budget: budgetField.optional().default(null),
});

export async function signUp(db: Db, input: z.infer<typeof signUpInput>) {
  const passwordHash = await hash(input.password);
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email: input.email, passwordHash })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!user) {
      throw new DomainError(
        "EMAIL_TAKEN",
        "An account with this email already exists.",
        "Log in instead, or use another email.",
      );
    }
    await tx.insert(profiles).values({
      userId: user.id,
      diet: input.diet,
      allergens: input.allergens,
      city: input.city,
      address: input.address,
      budget: input.budget,
      ...(input.location ?? CITY_CENTRES[input.city]),
    });
    return issueToken(tx, user.id, "session", SESSION_DAYS);
  });
}

let decoyHash: Promise<string> | undefined;

export async function logIn(db: Db, input: z.infer<typeof logInInput>) {
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(sql`lower(${users.email})`, input.email));
  // Check a password either way, so response time doesn't reveal which emails exist.
  const stored = user?.passwordHash ?? (await (decoyHash ??= hash("no such user")));
  const matches = await verify(stored, input.password);
  if (!user?.passwordHash || !matches) {
    throw new DomainError(
      "UNAUTHENTICATED",
      "Wrong email or password.",
      "Check both and try again, or sign up.",
    );
  }
  return issueToken(db, user.id, "session", SESSION_DAYS);
}

/** Creates a separate user on every call, even for the same profile. */
export const createEvalUser = (db: Db, input: z.infer<typeof evalTokenInput>) =>
  createGuest(db, input, "api", EVAL_TOKEN_DAYS);

/** Someone trying the app without signing up. The profile shows off the diet and budget checks. */
export const createDemoUser = (db: Db) =>
  createGuest(
    db,
    { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
    "session",
    SESSION_DAYS,
  );

async function createGuest(
  db: Db,
  input: z.infer<typeof evalTokenInput>,
  kind: "session" | "api",
  days: number,
) {
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ isEval: true }).returning({ id: users.id });
    await tx.insert(profiles).values({
      userId: user.id,
      ...input,
      address: `Test address, ${input.city}`,
      ...CITY_CENTRES[input.city],
    });
    return issueToken(tx, user.id, kind, days);
  });
}

/** The profile as the domain rules need it. API responses use getProfile. */
export async function loadProfile(db: DbOrTx, userId: string) {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  if (!row) throw new DomainError("NOT_FOUND", "Profile not found.", "Sign up first.");
  return row;
}

export async function getProfile(db: Db, userId: string) {
  const [row] = await db
    .select({
      email: users.email,
      diet: profiles.diet,
      allergens: profiles.allergens,
      city: profiles.city,
      address: profiles.address,
      budget: profiles.budget,
    })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(eq(profiles.userId, userId));
  if (!row) throw new DomainError("NOT_FOUND", "Profile not found.", "Sign up first.");
  return { ...row, warning: allergyWarning(row.allergens) };
}

export async function updateProfile(
  db: Db,
  userId: string,
  input: z.infer<typeof profileUpdateInput>,
) {
  const { location, ...fields } = input;
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ city: profiles.city })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .for("update");
    if (!current) throw new DomainError("NOT_FOUND", "Profile not found.", "Sign up first.");

    const city = input.city ?? current.city;
    if (location && !nearCity(city, location)) {
      throw new DomainError(
        "INVALID_INPUT",
        "location: Location is not in the chosen city.",
        "Correct the input and try again.",
      );
    }
    // A new address without coordinates can't keep the old address's coordinates.
    const coordinates = location ?? (input.address ? CITY_CENTRES[city] : {});
    await tx
      .update(profiles)
      .set({ ...fields, ...coordinates, version: sql`${profiles.version} + 1` })
      .where(eq(profiles.userId, userId));
  });
  return getProfile(db, userId);
}
