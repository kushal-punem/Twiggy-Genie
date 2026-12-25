import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { dishes, profiles, restaurants } from "../db/schema";
import { allergensField, dietField, loadProfile } from "./accounts";
import { type City, DIETS, TRACKED_ALLERGENS } from "./constants";
import { DomainError } from "./errors";
import { travelMinutes } from "./eta";
import { checkDish, narrowNeeds, type DietaryNeeds } from "./guardrails";
import { formatRupees } from "./money";
import { countMatches, readTaste, searchWords } from "./text-match";

type Profile = typeof profiles.$inferSelect;

const DISHES_PER_RESTAURANT = 3;
const MAX_ALTERNATIVES = 3;

export const searchInput = z
  .strictObject({
    query: z.string().max(200).optional().describe("Dish, ingredient or restaurant name"),
    cuisine: z.string().max(100).optional().describe("For example Chinese or South Indian"),
    max_price: z.number().positive().optional().describe("Highest price of one dish, in rupees"),
    min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating"),
    max_eta_minutes: z.number().positive().optional().describe("Longest delivery time"),
    min_spice: z.int().min(0).max(5).optional().describe("0 is mild, 5 is hottest. Spicy is 3+"),
    max_spice: z.int().min(0).max(5).optional().describe("0 is mild, 5 is hottest"),
    diet: dietField
      .optional()
      .describe(`Only stricter than the profile, for this search: ${DIETS.join(", ")}`),
    exclude_allergens: allergensField
      .optional()
      .describe(`Also avoid these in this search: ${TRACKED_ALLERGENS.join(", ")}`),
    sort: z.enum(["rating", "price", "eta"]).default("rating"),
    limit: z.int().min(1).max(20).default(5).describe("Restaurants to return"),
    offset: z.int().min(0).max(1_000_000).default(0),
  })
  .refine((v) => (v.min_spice ?? 0) <= (v.max_spice ?? 5), "min_spice is above max_spice.");

type SearchInput = z.output<typeof searchInput>;

/** Filters the user can choose to relax. Diet and allergens are never among them. */
const FILTERS = [
  "query",
  "cuisine",
  "max_price",
  "min_rating",
  "max_eta_minutes",
  "min_spice",
  "max_spice",
] as const;
type FilterName = (typeof FILTERS)[number];
type Filters = Pick<SearchInput, FilterName>;

const FILTER_LABEL: { [K in FilterName]: (value: NonNullable<Filters[K]>) => string } = {
  query: (v) => `"${v}"`,
  cuisine: (v) => `${v} cuisine`,
  max_price: (v) => `a price up to ${formatRupees(v)}`,
  min_rating: (v) => `a rating of ${v} or more`,
  max_eta_minutes: (v) => `delivery within ${v} minutes`,
  min_spice: (v) => `spice level ${v} or more`,
  max_spice: (v) => `spice level ${v} or less`,
};

const label = <K extends FilterName>(name: K, filters: Filters) =>
  FILTER_LABEL[name](filters[name] as NonNullable<Filters[K]>);

/** Named columns only, so the untrusted description can never leave the database by accident. */
const restaurantColumns = {
  id: restaurants.id,
  name: restaurants.name,
  city: restaurants.city,
  cuisine: restaurants.cuisine,
  rating: restaurants.rating,
  priceBand: restaurants.priceBand,
  openHours: restaurants.openHours,
  isOpen: restaurants.isOpen,
  lat: restaurants.lat,
  lng: restaurants.lng,
};

type Match = {
  dish: typeof dishes.$inferSelect;
  restaurant: { [K in keyof typeof restaurantColumns]: (typeof restaurants.$inferSelect)[K] };
  eta: number;
};

/**
 * Restaurant names mislead ("Biryani Express" may sell no biryani), so a query is matched
 * against dishes and cuisines. A name counts only when two or more words all match it.
 */
function matchesQuery(wanted: string[], { dish, restaurant }: Match) {
  return (
    countMatches(wanted, `${dish.name} ${restaurant.cuisine}`) === wanted.length ||
    (wanted.length > 1 && countMatches(wanted, restaurant.name) === wanted.length)
  );
}

/** Dishes from open restaurants in the user's city that pass the filters, split by safety. */
async function findDishes(db: Db, profile: Profile, needs: DietaryNeeds, filters: Filters) {
  const rows = await db
    .select({ dish: dishes, restaurant: restaurantColumns })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(
      and(
        eq(restaurants.city, profile.city),
        eq(restaurants.isOpen, true),
        filters.max_price === undefined
          ? undefined
          : lte(dishes.price, Math.floor(filters.max_price)),
        filters.min_rating === undefined ? undefined : gte(restaurants.rating, filters.min_rating),
        filters.min_spice === undefined ? undefined : gte(dishes.spiceLevel, filters.min_spice),
        filters.max_spice === undefined ? undefined : lte(dishes.spiceLevel, filters.max_spice),
      ),
    )
    .orderBy(asc(dishes.id));

  const queryWords = searchWords(filters.query ?? "");
  const cuisineWords = searchWords(filters.cuisine ?? "");
  const maxEta = filters.max_eta_minutes ?? Infinity;
  const matches = rows
    .map((row) => ({
      ...row,
      eta: row.dish.prepMinutes + travelMinutes(row.restaurant, profile),
    }))
    .filter(
      (match) =>
        match.eta <= maxEta &&
        countMatches(cuisineWords, match.restaurant.cuisine) === cuisineWords.length &&
        matchesQuery(queryWords, match),
    );

  const safe = matches.filter(({ dish }) => checkDish(dish, needs).length === 0);
  return { safe, unsafeCount: matches.length - safe.length };
}

const COMPARE: Record<SearchInput["sort"], (a: Match, b: Match) => number> = {
  rating: (a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price,
  price: (a, b) => a.dish.price - b.dish.price || b.dish.rating - a.dish.rating,
  eta: (a, b) => a.eta - b.eta || b.dish.rating - a.dish.rating,
};

/** Restaurants ordered by their best matching dish. */
function groupByRestaurant(matches: Match[]) {
  const groups = new Map<string, Match[]>();
  for (const match of matches) {
    const group = groups.get(match.restaurant.id);
    if (group) group.push(match);
    else groups.set(match.restaurant.id, [match]);
  }
  return [...groups.values()].map((group) => {
    const { restaurant } = group[0];
    return {
      id: restaurant.id,
      name: restaurant.name,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      matching_dishes: group.length,
      dishes: group.slice(0, DISHES_PER_RESTAURANT).map(({ dish, eta }) => ({
        id: dish.id,
        name: dish.name,
        price: dish.price,
        veg_type: dish.vegType,
        spice_level: dish.spiceLevel,
        rating: dish.rating,
        allergens: dish.allergens,
        eta_minutes: eta,
      })),
    };
  });
}

const SPICY_LEVEL = 3;

/** Turns "teekha" or "spicy" in the query into the spice filter, unless the caller asked for mild. */
function withTaste(input: SearchInput): SearchInput {
  if (input.query === undefined || (input.max_spice ?? 5) < SPICY_LEVEL) return input;
  const { query, spicy } = readTaste(input.query);
  return {
    ...input,
    query: query || undefined,
    min_spice: input.min_spice ?? (spicy ? SPICY_LEVEL : undefined),
  };
}

export async function searchRestaurants(db: Db, userId: string, given: SearchInput) {
  const input = withTaste(given);
  const profile = await loadProfile(db, userId);
  const needs = narrowNeeds(profile, { diet: input.diet, allergens: input.exclude_allergens });
  const { safe, unsafeCount } = await findDishes(db, profile, needs, input);

  if (safe.length > 0) {
    const groups = groupByRestaurant(safe.sort(COMPARE[input.sort]));
    return {
      city: profile.city,
      total_restaurants: groups.length,
      restaurants: groups.slice(input.offset, input.offset + input.limit),
      message: null,
      blocked_by: [],
      alternatives: [],
    };
  }
  const explanation = await explainNoResults(db, profile, needs, input, unsafeCount);
  return { city: profile.city, total_restaurants: 0, restaurants: [], ...explanation };
}

/** Says which filter removed everything, and offers the nearest safe dishes. */
async function explainNoResults(
  db: Db,
  profile: Profile,
  needs: DietaryNeeds,
  input: SearchInput,
  unsafeCount: number,
): Promise<{
  message: string;
  blocked_by: FilterName[];
  alternatives: ReturnType<typeof groupByRestaurant>;
}> {
  const active = FILTERS.filter((name) => input[name] !== undefined);
  const wanted = active.map((name) => label(name, input)).join(", ");

  // Drop one filter at a time to see which ones are in the way.
  const [closed, relaxed] = await Promise.all([
    findClosedByName(db, profile, input.query),
    Promise.all(
      active.map(async (name) => ({
        name,
        matches: (await findDishes(db, profile, needs, { ...input, [name]: undefined })).safe,
      })),
    ),
  ]);
  const helpful = relaxed.filter(({ matches }) => matches.length > 0);
  const nearest =
    helpful.length > 0
      ? helpful.flatMap((r) => r.matches)
      : (await findDishes(db, profile, needs, {})).safe;
  const unique = [...new Map(nearest.map((match) => [match.dish.id, match])).values()];

  if (unique.length === 0) {
    return {
      message: `No open restaurant in ${profile.city} has a dish we can confirm is safe for your diet and allergies.`,
      blocked_by: [],
      alternatives: [],
    };
  }

  const blockedBy = helpful.length > 0 ? helpful.map((r) => r.name) : [...active];
  // Nearest to "under ₹150" is the cheapest dish, and nearest to "in 20 minutes" the fastest.
  const sort = blockedBy.includes("max_price")
    ? "price"
    : blockedBy.includes("max_eta_minutes")
      ? "eta"
      : input.sort;
  let reason = `Nothing in ${profile.city} matches ${wanted}.`;
  if (closed) reason = `${closed} is closed and can't take orders.`;
  else if (unsafeCount > 0) {
    reason = `In ${profile.city}, every match for ${wanted} conflicts with your diet or allergies.`;
  }
  return {
    message: `${reason} These are the nearest safe dishes.`,
    blocked_by: blockedBy,
    alternatives: groupByRestaurant(closestToQuery(unique, input.query, COMPARE[sort])).slice(
      0,
      MAX_ALTERNATIVES,
    ),
  };
}

/** The closed restaurant the user named, if any, so we don't claim it doesn't exist. */
async function findClosedByName(db: Db, profile: Profile, query: string | undefined) {
  const wanted = searchWords(query ?? "");
  if (wanted.length < 2) return null;
  const closed = await db
    .select({ name: restaurants.name })
    .from(restaurants)
    .where(and(eq(restaurants.city, profile.city), eq(restaurants.isOpen, false)));
  return closed.find(({ name }) => countMatches(wanted, name) === wanted.length)?.name ?? null;
}

/** Keeps the dishes sharing most words with the query, so "paneer biryani" can offer paneer. */
function closestToQuery(
  matches: Match[],
  query: string | undefined,
  compare: (a: Match, b: Match) => number,
) {
  const wanted = searchWords(query ?? "");
  const best = (score: (match: Match) => number) => {
    const highest = Math.max(...matches.map(score));
    return highest > 0 ? matches.filter((match) => score(match) === highest) : null;
  };
  const closest =
    best(({ dish, restaurant }) => countMatches(wanted, `${dish.name} ${restaurant.cuisine}`)) ??
    best(({ restaurant }) => countMatches(wanted, restaurant.name)) ??
    matches;
  return closest.sort(compare);
}

/** Dataset ids are upper case, so "r001" still works. */
export const idField = z
  .string()
  .trim()
  .toUpperCase()
  .max(20)
  // PostgreSQL can't store this character, so a lookup would crash instead of finding nothing.
  .refine((id) => !id.includes("\0"), "Not a valid id.");

export const menuInput = z.strictObject({
  restaurant_id: idField.describe("For example R001"),
});

/** The full menu, with a verdict on each dish for this user. */
export async function getMenu(db: Db, userId: string, input: z.output<typeof menuInput>) {
  const profile = await loadProfile(db, userId);
  const [restaurant] = await db
    .select(restaurantColumns)
    .from(restaurants)
    .where(eq(restaurants.id, input.restaurant_id));
  if (!restaurant) {
    throw new DomainError(
      "NOT_FOUND",
      `There is no restaurant with id ${input.restaurant_id}.`,
      "Use an id returned by search_restaurants.",
    );
  }
  const menu = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id))
    .orderBy(asc(dishes.id));

  const deliverable = restaurant.city === profile.city;
  const travel = deliverable ? travelMinutes(restaurant, profile) : null;
  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      about: `${restaurant.cuisine} restaurant in ${restaurant.city}.`,
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
    },
    notice: menuNotice(restaurant, profile.city),
    dishes: menu.map((dish) => {
      const blocks = checkDish(dish, profile);
      return {
        id: dish.id,
        name: dish.name,
        price: dish.price,
        veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        rating: dish.rating,
        allergens: dish.allergens,
        eta_minutes: travel === null ? null : dish.prepMinutes + travel,
        allowed: blocks.length === 0,
        blocked_reasons: blocks,
      };
    }),
  };
}

function menuNotice(restaurant: { name: string; city: City; isOpen: boolean }, userCity: City) {
  if (!restaurant.isOpen) return `${restaurant.name} is closed and can't take orders.`;
  if (restaurant.city !== userCity) {
    return `${restaurant.name} is in ${restaurant.city} and can't deliver to you in ${userCity}.`;
  }
  return null;
}
