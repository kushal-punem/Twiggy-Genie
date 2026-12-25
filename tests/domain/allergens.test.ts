import { describe, expect, it } from "vitest";
import { normalizeAllergens } from "@/domain/allergens";
import { TRACKED_ALLERGENS } from "@/domain/constants";

describe("normalizeAllergens", () => {
  it.each(TRACKED_ALLERGENS)("keeps %s as it is", (name) => {
    expect(normalizeAllergens([name])).toEqual([name]);
  });

  it.each([
    ["milk", ["dairy"]],
    ["Eggs", ["egg"]],
    ["PEANUTS", ["peanut"]],
    ["nuts", ["peanut", "tree_nut"]],
    ["tree nuts", ["tree_nut"]],
    ["Tree-Nut", ["tree_nut"]],
    ["cashews", ["tree_nut"]],
    ["prawn", ["shellfish"]],
    ["seafood", ["fish", "shellfish"]],
    ["wheat", ["gluten"]],
    ["gluten-free", ["gluten"]],
    ["no peanuts", ["peanut"]],
    ["dairy allergy", ["dairy"]],
    ["I'm allergic to soy", ["soy"]],
    ["doodh", ["dairy"]],
    ["moongfali", ["peanut"]],
    ["anda", ["egg"]],
    ["jhinga", ["shellfish"]],
    ["machli", ["fish"]],
    ["milk, eggs and soya", ["dairy", "egg", "soy"]],
  ])("reads %j as %j", (input, expected) => {
    expect(normalizeAllergens([input])).toEqual(expected);
  });

  it("keeps allergens we don't track instead of dropping them", () => {
    expect(normalizeAllergens(["Sesame", "asparagus", "तिल"])).toEqual([
      "asparagus",
      "sesame",
      "तिल",
    ]);
  });

  it("keeps coconut as its own allergen, not a nut", () => {
    expect(normalizeAllergens(["coconut"])).toEqual(["coconut"]);
  });

  it("reads empty and 'none' answers as no allergens", () => {
    expect(normalizeAllergens([])).toEqual([]);
    expect(
      normalizeAllergens(["", " ", "none", "N/A", "No allergies", "no known allergies"]),
    ).toEqual([]);
  });

  it("removes duplicates", () => {
    expect(normalizeAllergens(["milk", "dairy", "cheese"])).toEqual(["dairy"]);
  });
});
