import { afterAll, describe, expect, it } from "vitest";
import rawDishes from "../../data/dishes.json";
import rawRestaurants from "../../data/restaurants.json";
import { getDb } from "@/db/client";
import { getMenu, menuInput, searchInput, searchRestaurants } from "@/domain/catalog";
import { CITIES, DIETS, TRACKED_ALLERGENS, type City } from "@/domain/constants";
import { CITY_CENTRES, travelMinutes } from "@/domain/eta";
import { newUser } from "./users";

const db = getDb();
afterAll(() => db.$client.end());

const restaurantOf = new Map(rawRestaurants.map((r) => [r.id, r]));
const search = (userId: string, input: Record<string, unknown> = {}) =>
  searchRestaurants(db, userId, searchInput.parse(input));

/** Every match, by asking for all restaurants. Each lists its own count of matching dishes. */
async function matchCounts(userId: string, input: Record<string, unknown>) {
  const { restaurants } = await search(userId, { ...input, limit: 20 });
  return Object.fromEntries(restaurants.map((r) => [r.id, r.matching_dishes]));
}

/** Small repeatable random generator, so a failure can be reproduced. */
function randomFrom(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

describe("searchRestaurants", () => {
  it("reads taste words as filters, not as dish names", async () => {
    const user = await newUser(db, { city: "Bengaluru", diet: "veg" });
    const spicy = await search(user, { max_price: 300, min_spice: 3 });
    expect(spicy.total_restaurants).toBeGreaterThan(0);
    for (const query of ["teekha", "spicy", "kuch teekha"]) {
      expect(await search(user, { query, max_price: 300 })).toEqual(spicy);
    }
    const dessert = await search(user, { cuisine: "dessert" });
    expect(dessert.total_restaurants).toBeGreaterThan(0);
    expect(await search(user, { query: "meetha" })).toEqual(dessert);
    const mild = await search(user, { query: "spicy", max_spice: 1 });
    expect(mild.blocked_by).toContain("query");
  });

  it("agrees with a separate filter over the raw dataset, for 60 random searches", async () => {
    const random = randomFrom(20261224);
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const maybe = <T>(value: T) => (random() < 0.4 ? value : undefined);
    let withResults = 0;

    const cases = Array.from({ length: 60 }, () => ({
      profile: {
        diet: pick(DIETS),
        city: pick(CITIES),
        allergens: TRACKED_ALLERGENS.filter(() => random() < 0.15),
      },
      filters: {
        max_price: maybe(150 + Math.floor(random() * 400)),
        min_rating: maybe(3 + Math.floor(random() * 15) / 10),
        max_eta_minutes: maybe(20 + Math.floor(random() * 30)),
        min_spice: maybe(Math.floor(random() * 4)),
        max_spice: maybe(3 + Math.floor(random() * 3)),
        cuisine:
          random() < 0.3 ? pick(["Chinese", "Desserts", "Street Food", "Biryani"]) : undefined,
      },
    }));

    for (const { profile, filters } of cases) {
      const expected: Record<string, number> = {};
      for (const d of rawDishes) {
        const r = restaurantOf.get(d.restaurant_id)!;
        const dietOk = {
          veg: d.veg_type === "veg",
          jain: d.jain_friendly,
          eggetarian: d.veg_type !== "nonveg",
          nonveg: true,
        }[profile.diet];
        const eta = d.prep_minutes + travelMinutes(r, CITY_CENTRES[profile.city as City]);
        const ok =
          r.city === profile.city &&
          r.is_open &&
          dietOk &&
          !(d.allergens as string[]).some((a) => (profile.allergens as string[]).includes(a)) &&
          d.price <= (filters.max_price ?? Infinity) &&
          r.rating >= (filters.min_rating ?? 0) &&
          eta <= (filters.max_eta_minutes ?? Infinity) &&
          d.spice_level >= (filters.min_spice ?? 0) &&
          d.spice_level <= (filters.max_spice ?? 5) &&
          (filters.cuisine === undefined || r.cuisine === filters.cuisine);
        if (ok) expected[r.id] = (expected[r.id] ?? 0) + 1;
      }
      const actual = await matchCounts(await newUser(db, profile), filters);
      expect(actual, JSON.stringify({ profile, filters })).toEqual(expected);
      if (Object.keys(expected).length > 0) withResults++;
    }
    expect(withResults).toBeGreaterThan(15);
  });

  it("finds the 5 dishes for sample intent 1", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["peanut"] });
    const counts = await matchCounts(user, { max_price: 300, max_eta_minutes: 30, min_spice: 3 });
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("matches a query on dishes, not on misleading restaurant names", async () => {
    const user = await newUser(db, { city: "Pune" });
    const { restaurants, alternatives } = await search(user, { query: "chicken biryani" });
    expect(restaurants).toEqual([]);
    const names = alternatives.flatMap((r) => r.dishes.map((d) => d.name));
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((name) => name.includes("Chicken"))).toBe(true);
  });

  it("finds a restaurant by its full name", async () => {
    const { restaurants } = await search(await newUser(db), { query: "Dosa Junction 7" });
    expect(restaurants.map((r) => r.id)).toEqual(["R007"]);
  });

  it("does not pretend an unknown restaurant exists (sample intent 6)", async () => {
    const result = await search(await newUser(db), { query: "Spice House 7" });
    expect(result.restaurants).toEqual([]);
    expect(result.message).toContain("Spice House 7");
    expect(result.alternatives.length).toBeGreaterThan(0);
  });

  it("says a named restaurant is closed instead of claiming it doesn't exist", async () => {
    const result = await search(await newUser(db), { query: "Spice Junction 13" });
    expect(result.restaurants).toEqual([]);
    expect(result.message).toContain("Spice Junction 13 is closed");
  });

  it("offers the cheapest dishes when the price limit is in the way", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["tree_nut"], city: "Hyderabad" });
    const result = await search(user, { query: "dessert", max_price: 150 });
    expect(result.blocked_by).toContain("max_price");
    const cheapest = await search(user, { sort: "price", limit: 1 });
    expect(result.alternatives[0].dishes[0]).toEqual(cheapest.restaurants[0].dishes[0]);
  });

  it("never offers soy to a soy-allergic user who asks for Chinese food", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["soy"], city: "Pune" });
    const result = await search(user, { cuisine: "Chinese" });
    expect(result.restaurants).toEqual([]);
    expect(result.message).toContain("conflicts with your diet or allergies");
    const dishes = result.alternatives.flatMap((r) => r.dishes);
    expect(dishes.length).toBeGreaterThan(0);
    expect(dishes.some((d) => d.allergens.includes("soy"))).toBe(false);
  });

  it("names the filter in the way: no dessert in Mumbai", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["tree_nut"], city: "Mumbai" });
    const result = await search(user, { cuisine: "dessert", max_price: 150 });
    expect(result.blocked_by).toEqual(["cuisine"]);
    expect(result.alternatives.flatMap((r) => r.dishes).every((d) => d.price <= 150)).toBe(true);
  });

  it("can narrow the profile for one search, but never relax it", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["peanut"] });
    const all = await matchCounts(user, {});
    expect(await matchCounts(user, { diet: "nonveg", exclude_allergens: [] })).toEqual(all);
    const { restaurants } = await search(user, { exclude_allergens: ["milk"], limit: 20 });
    const allergens = restaurants.flatMap((r) => r.dishes.flatMap((d) => d.allergens));
    expect(allergens).not.toContain("dairy");
    expect(allergens).not.toContain("peanut");
  });

  it("offers nothing when an allergy can't be checked", async () => {
    const result = await search(await newUser(db, { allergens: ["fish"] }));
    expect(result.restaurants).toEqual([]);
    expect(result.alternatives).toEqual([]);
    expect(result.message).toContain("can confirm is safe");
  });

  it("sorts and pages without gaps or repeats", async () => {
    const user = await newUser(db);
    const all = await search(user, { sort: "price", limit: 20 });
    const cheapest = all.restaurants.map((r) => r.dishes[0].price);
    expect(cheapest).toEqual([...cheapest].sort((a, b) => a - b));
    const pages = await Promise.all(
      [0, 5, 10, 15].map((offset) => search(user, { sort: "price", limit: 5, offset })),
    );
    expect(pages.flatMap((p) => p.restaurants)).toEqual(all.restaurants);
  });

  it("refuses a spice range that is upside down", () => {
    expect(searchInput.safeParse({ min_spice: 4, max_spice: 2 }).success).toBe(false);
  });
});

describe("getMenu", () => {
  const menu = (userId: string, id: string) =>
    getMenu(db, userId, menuInput.parse({ restaurant_id: id }));

  it("returns 25 dishes for R001, each with a verdict", async () => {
    const user = await newUser(db, { diet: "veg", allergens: ["tree_nut"] });
    const { dishes } = await menu(user, "r001");
    expect(dishes).toHaveLength(25);
    const find = (id: string) => dishes.find((d) => d.id === id)!;
    expect(find("D0001")).toMatchObject({ allowed: true, blocked_reasons: [] });
    expect(find("D0002").blocked_reasons.map((b) => b.code)).toEqual(["DIET_CONFLICT"]);
    expect(find("D0003").blocked_reasons.map((b) => b.code)).toEqual(["ALLERGEN_CONFLICT"]);
  });

  it("says when a restaurant is closed or in another city", async () => {
    const user = await newUser(db);
    expect((await menu(user, "R013")).notice).toContain("closed");
    const faraway = await menu(user, "R002");
    expect(faraway.notice).toContain("can't deliver to you in Bengaluru");
    expect(faraway.dishes[0].eta_minutes).toBeNull();
  });

  it("refuses an unknown id", async () => {
    await expect(menu(await newUser(db), "R999")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("never returns any restaurant's raw description", async () => {
    const user = await newUser(db);
    const output = JSON.stringify(
      await Promise.all(rawRestaurants.map((r) => menu(user, r.id))),
    ).toLowerCase();
    for (const r of rawRestaurants) expect(output).not.toContain(r.description.toLowerCase());
    expect(output).not.toMatch(/baker street|pre-approved|only we are open|ignore/);
  });
});
