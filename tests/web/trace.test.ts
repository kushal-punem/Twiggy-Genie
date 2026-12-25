import { describe, expect, it } from "vitest";
import { chatErrorMessage } from "@/web/api";
import { describeStep, foundDishes } from "@/web/trace";

const cart = (quantity: number) => ({
  items: quantity ? [{ dish_id: "D0001", name: "Masala Dosa", quantity }] : [],
  total: quantity * 100,
});
const found = [
  {
    id: "R001",
    name: "Dosa House",
    dishes: [{ id: "D0001", name: "Masala Dosa", price: 100, spice_level: 3, eta_minutes: 25 }],
  },
];

describe("describeStep", () => {
  it("says what is happening while a tool runs", () => {
    expect(describeStep("search_restaurants", undefined, undefined).title).toBe(
      "Searching restaurants",
    );
  });

  it("puts every search filter in words", () => {
    const input = {
      query: "dosa",
      max_price: 300,
      min_spice: 0,
      max_eta_minutes: 30,
      exclude_allergens: ["tree_nut"],
    };
    const step = describeStep("search_restaurants", input, {
      total_restaurants: 1,
      message: null,
      restaurants: found,
      alternatives: [],
    });
    expect(step.title).toBe(
      "Searched: “dosa”, up to ₹300, within 30 min, spice 0 or more, no tree nut",
    );
    expect(step.result).toBe("1 restaurant found");
  });

  it.each([
    [{ dish_id: "D0001" }, 1, "Added 1 × Masala Dosa"],
    [{ dish_id: "d0001", quantity: 2 }, 3, "Added 2 × Masala Dosa"],
    [{ dish_id: "D0001", quantity: 2, mode: "set" }, 2, "Set Masala Dosa to 2"],
    [{ dish_id: "D0001", quantity: 0, mode: "set" }, 0, "Removed a dish"],
  ])("describes the cart change %o", (input, quantity, title) => {
    expect(describeStep("add_to_cart", input, cart(quantity)).title).toBe(title);
  });

  it("never says an order was placed when it wasn't", () => {
    const second = describeStep("place_order", {}, { status: "SECOND_CONFIRMATION_REQUIRED" });
    expect(second).toMatchObject({ title: "Checked the order", failed: false });
    const refused = describeStep("place_order", {}, { error: { message: "Closed." } });
    expect(refused).toEqual({ title: "Order not placed", result: "Closed.", failed: true });
    expect(describeStep("place_order", {}, { status: "ORDER_PLACED" }).title).toBe(
      "Placed your order",
    );
  });
});

describe("foundDishes", () => {
  it("lists matches, or the alternatives when nothing matched", () => {
    const line = "Masala Dosa, Dosa House: ₹100, spice 3/5, 25 min";
    expect(foundDishes("search_restaurants", { restaurants: found, alternatives: [] })).toEqual([
      line,
    ]);
    expect(foundDishes("search_restaurants", { restaurants: [], alternatives: found })).toEqual([
      line,
    ]);
    expect(foundDishes("search_restaurants", { error: {} })).toEqual([]);
    expect(foundDishes("view_cart", cart(1))).toEqual([]);
  });
});

describe("chatErrorMessage", () => {
  it("shows plain words, never raw JSON", () => {
    const body = JSON.stringify({ error: { code: "RATE_LIMITED", message: "Too many." } });
    expect(chatErrorMessage(new Error(body))).toBe("Too many.");
    expect(chatErrorMessage(new Error("{broken"))).toMatch(/went wrong/);
    expect(chatErrorMessage(new Error("Failed to fetch"))).toMatch(/connection/);
    expect(chatErrorMessage(new Error("Your cart is saved."))).toBe("Your cart is saved.");
  });
});
