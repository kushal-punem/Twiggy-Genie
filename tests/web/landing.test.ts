import { describe, expect, it } from "vitest";
import { isClearYes } from "@/agent/gate";
import { MENU } from "@/web/diet-demo";
import { dishes, restaurants } from "../../evals/dataset";

const all = [...dishes.values()];

describe("the landing page", () => {
  it.each(MENU)("shows $name as it is in the dataset", (shown) => {
    const real = all.filter(({ name }) => name.split(" (")[0] === shown.name);
    expect(real.length).toBeGreaterThan(0);
    for (const dish of real) {
      expect(dish.veg_type).toBe(shown.vegType);
      expect(dish.jain_friendly).toBe(shown.jainFriendly);
      expect(dish.allergens.toSorted()).toEqual(shown.allergens.toSorted());
    }
  });

  it("uses a real dish at its real price in the example order", () => {
    const dish = dishes.get("D2114")!;
    expect(dish).toMatchObject({ name: "Mysore Masala Dosa (Regular)", price: 272 });
    expect(restaurants.get(dish.restaurant_id)).toMatchObject({ name: "Sweet Corner 85" });
  });

  it("starts the reply box with something that isn't a clear yes", () => {
    expect(isClearYes("Yes, but make it two")).toBe(false);
    expect(["Yes", "Haan, kar do", "हाँ, कर दो", "हाँ जी"].map(isClearYes)).not.toContain(false);
  });
});
