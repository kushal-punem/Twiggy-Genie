import { describe, expect, it } from "vitest";
import { parseCity, parseDiet } from "@/domain/profile";

describe("parseDiet", () => {
  it.each([
    ["veg", "veg"],
    ["Vegetarian", "veg"],
    ["JAIN", "jain"],
    ["eggetarian", "eggetarian"],
    ["nonveg", "nonveg"],
    ["Non-Veg", "nonveg"],
    ["non vegetarian", "nonveg"],
  ])("reads %s as %s", (input, expected) => {
    expect(parseDiet(input)).toBe(expected);
  });

  it.each(["vegan", "", "keto", "constructor"])("refuses to guess %j", (input) => {
    expect(parseDiet(input)).toBeNull();
  });
});

describe("parseCity", () => {
  it.each([
    ["Bengaluru", "Bengaluru"],
    ["bangalore", "Bengaluru"],
    [" MUMBAI ", "Mumbai"],
    ["New Delhi", "Delhi"],
    ["pune", "Pune"],
  ])("reads %s as %s", (input, expected) => {
    expect(parseCity(input)).toBe(expected);
  });

  it("refuses a city we don't serve", () => {
    expect(parseCity("Kolkata")).toBeNull();
  });
});
