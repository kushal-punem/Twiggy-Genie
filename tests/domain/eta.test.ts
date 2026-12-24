import { describe, expect, it } from "vitest";
import rawDishes from "../../data/dishes.json";
import rawRestaurants from "../../data/restaurants.json";
import { CITIES, type City } from "@/domain/constants";
import { CITY_CENTRES, distanceKm, etaMinutes, travelMinutes } from "@/domain/eta";

const restaurants = new Map(rawRestaurants.map((r) => [r.id, r]));

describe("distance and travel", () => {
  it("measures a known distance: Mumbai to Pune is about 120 km", () => {
    const km = distanceKm(CITY_CENTRES.Mumbai, CITY_CENTRES.Pune);
    expect(km).toBeGreaterThan(115);
    expect(km).toBeLessThan(125);
  });

  it("is zero to the same place, and rounds any distance up", () => {
    const here = CITY_CENTRES.Delhi;
    expect(travelMinutes(here, here)).toBe(0);
    expect(travelMinutes(here, { ...here, lat: here.lat + 0.0001 })).toBe(1);
  });

  it.each(CITIES)("uses the average restaurant location as the centre of %s", (city) => {
    const local = rawRestaurants.filter((r) => r.city === city);
    const mean = (key: "lat" | "lng") => local.reduce((sum, r) => sum + r[key], 0) / local.length;
    expect(CITY_CENTRES[city].lat).toBeCloseTo(mean("lat"), 3);
    expect(CITY_CENTRES[city].lng).toBeCloseTo(mean("lng"), 3);
  });
});

describe("etaMinutes", () => {
  it("uses the slowest dish, not the sum", () => {
    const here = CITY_CENTRES.Pune;
    expect(etaMinutes([10, 25, 15], here, here)).toBe(25);
  });

  it("refuses an empty cart", () => {
    const here = CITY_CENTRES.Pune;
    expect(() => etaMinutes([], here, here)).toThrow();
  });

  it("finds the 5 dishes that satisfy sample intent 1", () => {
    const matches = rawDishes.filter((d) => {
      const r = restaurants.get(d.restaurant_id)!;
      return (
        r.city === "Bengaluru" &&
        r.is_open &&
        d.veg_type === "veg" &&
        !(d.allergens as string[]).includes("peanut") &&
        d.price <= 300 &&
        d.spice_level >= 3 &&
        etaMinutes([d.prep_minutes], r, CITY_CENTRES[r.city as City]) <= 30
      );
    });
    expect(matches).toHaveLength(5);
  });
});
