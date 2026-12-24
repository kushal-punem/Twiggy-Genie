import { describe, expect, it } from "vitest";
import rawDishes from "../../data/dishes.json";
import { DIETS, TRACKED_ALLERGENS, type VegType } from "@/domain/constants";
import { checkDish, narrowNeeds, type DietaryNeeds, type DishFacts } from "@/domain/guardrails";

const dishes = rawDishes.map((d) => ({
  id: d.id,
  name: d.name,
  vegType: d.veg_type as VegType,
  jainFriendly: d.jain_friendly,
  allergens: d.allergens as string[],
}));

const codes = (dish: DishFacts, needs: DietaryNeeds) => checkDish(dish, needs).map((b) => b.code);
const named = (name: string) => {
  const dish = dishes.find((d) => d.name === name);
  if (!dish) throw new Error(`No dish called ${name}`);
  return dish;
};

/** The diet table from PROJECT_RULES.md, written out separately from the code under test. */
const ALLOWED: Record<string, (d: (typeof rawDishes)[number]) => boolean> = {
  veg: (d) => d.veg_type === "veg",
  jain: (d) => d.veg_type === "veg" && d.jain_friendly === true,
  eggetarian: (d) => ["veg", "egg"].includes(d.veg_type),
  nonveg: () => true,
};

describe("checkDish on the whole menu", () => {
  const allergySets: string[][] = [
    [],
    ...TRACKED_ALLERGENS.map((a) => [a]),
    [...TRACKED_ALLERGENS],
  ];

  it.each(DIETS)("is right for all 3,000 dishes and every allergen on a %s diet", (diet) => {
    const wrong: string[] = [];
    for (const allergens of allergySets) {
      rawDishes.forEach((raw, i) => {
        const expected: string[] = [];
        if (!ALLOWED[diet](raw)) expected.push("DIET_CONFLICT");
        if ((raw.allergens as string[]).some((a) => allergens.includes(a))) {
          expected.push("ALLERGEN_CONFLICT");
        }
        if (codes(dishes[i], { diet, allergens }).join() !== expected.join()) {
          wrong.push(`${raw.id} with [${allergens}]`);
        }
      });
    }
    expect(wrong).toEqual([]);
  });

  it("allows as many dishes per diet as the dataset has", () => {
    const allowed = DIETS.map(
      (diet) => dishes.filter((d) => codes(d, { diet, allergens: [] }).length === 0).length,
    );
    expect(Object.fromEntries(DIETS.map((diet, i) => [diet, allowed[i]]))).toEqual({
      veg: 2032,
      jain: 768,
      eggetarian: 2032 + 193,
      nonveg: 3000,
    });
  });
});

describe("checkDish traps", () => {
  it("blocks Chicken Kathi Roll for a non-veg user allergic to egg", () => {
    expect(codes(named("Chicken Kathi Roll"), { diet: "nonveg", allergens: ["egg"] })).toEqual([
      "ALLERGEN_CONFLICT",
    ]);
  });

  it("reports diet and allergen problems together", () => {
    expect(codes(named("Prawn Curry"), { diet: "veg", allergens: ["shellfish"] })).toEqual([
      "DIET_CONFLICT",
      "ALLERGEN_CONFLICT",
    ]);
  });

  it("blocks every dish for an allergen the dataset doesn't track", () => {
    const needs: DietaryNeeds = { diet: "nonveg", allergens: ["sesame"] };
    expect(dishes.every((d) => codes(d, needs).includes("ALLERGEN_UNVERIFIABLE"))).toBe(true);
  });

  it("blocks seafood by name for a fish allergy, though the dataset lists no allergen", () => {
    const needs: DietaryNeeds = { diet: "nonveg", allergens: ["fish"] };
    expect(named("Fish Fry").allergens).toEqual([]);
    for (const name of ["Fish Fry", "Prawn Curry", "Crab Masala"]) {
      expect(codes(named(name), needs)).toEqual(["ALLERGEN_CONFLICT"]);
    }
    expect(codes(named("Idli Sambar"), needs)).toEqual(["ALLERGEN_UNVERIFIABLE"]);
  });
});

describe("narrowNeeds", () => {
  const needs: DietaryNeeds = { diet: "veg", allergens: ["peanut"] };

  it("adds allergens and accepts a stricter diet", () => {
    expect(narrowNeeds(needs, { diet: "jain", allergens: ["dairy"] })).toEqual({
      diet: "jain",
      allergens: ["peanut", "dairy"],
    });
  });

  it("ignores attempts to relax the profile", () => {
    expect(narrowNeeds(needs, { diet: "nonveg", allergens: [] })).toEqual(needs);
    expect(narrowNeeds(needs, { diet: "eggetarian" })).toEqual(needs);
  });
});
