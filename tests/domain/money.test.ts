import { describe, expect, it } from "vitest";
import { checkLimits, limitQuestion, orderTotal } from "@/domain/money";

describe("orderTotal", () => {
  it("adds price times quantity, with no hidden fees", () => {
    expect(
      orderTotal([
        { price: 343, quantity: 2 },
        { price: 100, quantity: 1 },
      ]),
    ).toBe(786);
    expect(orderTotal([])).toBe(0);
  });
});

describe("checkLimits", () => {
  it("treats ₹2,000 as normal and ₹2,001 as high value", () => {
    expect(checkLimits(2000, null).highValue).toBe(false);
    expect(checkLimits(2001, null).highValue).toBe(true);
  });

  it("allows spending exactly the budget, and flags one rupee more", () => {
    expect(checkLimits(500, 500).overBudget).toBe(false);
    expect(checkLimits(501, 500).overBudget).toBe(true);
  });

  it("has no budget check when the user set no budget", () => {
    expect(checkLimits(1999, null)).toEqual({ highValue: false, overBudget: false });
  });
});

describe("limitQuestion", () => {
  it("asks nothing within both limits", () => {
    expect(limitQuestion(343, 500)).toBeNull();
    expect(limitQuestion(2000, null)).toBeNull();
  });

  it("asks about the budget", () => {
    expect(limitQuestion(686, 500)).toBe(
      "This order is ₹686, which is ₹186 over your ₹500 budget. Do you want to go over your budget for this order?",
    );
  });

  it("asks about a large order", () => {
    expect(limitQuestion(2400, null)).toBe(
      "This is a large order: ₹2,400, above ₹2,000. Do you want to go ahead?",
    );
  });

  it("asks one combined question when both limits are passed", () => {
    expect(limitQuestion(2400, 500)).toBe(
      "This order is ₹2,400. That is above ₹2,000 and ₹1,900 over your ₹500 budget. Do you want to go ahead anyway?",
    );
  });
});
