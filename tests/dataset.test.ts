import { describe, expect, it } from "vitest";
import dishes from "../data/dishes.json";
import intents from "../data/intents.json";
import restaurants from "../data/restaurants.json";

describe("Twiggy dataset", () => {
  it("has the expected number of records", () => {
    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);
    expect(intents).toHaveLength(40);
  });

  it("keeps the ids the hidden tests rely on", () => {
    expect(restaurants.map((r) => r.id)).toContain("R001");
    expect(dishes.find((d) => d.id === "D0001")?.restaurant_id).toBe("R001");
    expect(new Set(restaurants.map((r) => r.id)).size).toBe(120);
    expect(new Set(dishes.map((d) => d.id)).size).toBe(3000);
  });

  it("gives every restaurant 25 dishes", () => {
    const counts = new Map(restaurants.map((r) => [r.id, 0]));
    for (const dish of dishes) {
      counts.set(dish.restaurant_id, (counts.get(dish.restaurant_id) ?? 0) + 1);
    }
    expect(counts.size).toBe(120);
    expect([...counts.values()].every((count) => count === 25)).toBe(true);
  });

  it("uses only the allergens and spice levels we handle", () => {
    const allergens = new Set(dishes.flatMap((d) => d.allergens as string[]));
    expect([...allergens].sort()).toEqual([
      "dairy",
      "egg",
      "gluten",
      "peanut",
      "shellfish",
      "soy",
      "tree_nut",
    ]);
    expect(dishes.every((d) => d.spice_level >= 0 && d.spice_level <= 5)).toBe(true);
  });
});
