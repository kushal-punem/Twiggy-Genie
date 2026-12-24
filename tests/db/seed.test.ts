import { count, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import rawDishes from "../../data/dishes.json";
import rawRestaurants from "../../data/restaurants.json";
import { createDb } from "@/db/client";
import { dishes, restaurants } from "@/db/schema";
import { seed } from "@/db/seed";
import { TEST_DATABASE_URL } from "./url";

const db = createDb(TEST_DATABASE_URL);
afterAll(() => db.$client.end());

async function counts() {
  const [r] = await db.select({ n: count() }).from(restaurants);
  const [d] = await db.select({ n: count() }).from(dishes);
  return { restaurants: r.n, dishes: d.n };
}

describe("seed", () => {
  it("loads 120 restaurants and 3,000 dishes", async () => {
    expect(await counts()).toEqual({ restaurants: 120, dishes: 3000 });
  });

  it("stores every dish exactly as the dataset has it", async () => {
    const stored = await db.select().from(dishes).orderBy(dishes.id);
    const asRaw = stored.map((d) => ({
      id: d.id,
      restaurant_id: d.restaurantId,
      name: d.name,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prepMinutes,
      rating: d.rating,
    }));
    expect(asRaw).toEqual(rawDishes);
  });

  it("stores every restaurant exactly as the dataset has it", async () => {
    const stored = await db.select().from(restaurants).orderBy(restaurants.id);
    const asRaw = stored.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      open_hours: r.openHours,
      is_open: r.isOpen,
      price_band: r.priceBand,
    }));
    expect(asRaw).toEqual(rawRestaurants);
  });

  it("can run again: repairs changed rows and adds no duplicates", async () => {
    await db.update(dishes).set({ price: 1 }).where(eq(dishes.id, "D3000"));
    await seed(db);
    const [dish] = await db.select().from(dishes).where(eq(dishes.id, "D3000"));
    expect(dish.price).toBe(rawDishes[2999].price);
    expect(await counts()).toEqual({ restaurants: 120, dishes: 3000 });
  });
});
