import { describe, expect, it } from "vitest";
import { countMatches, searchWords } from "@/domain/text-match";

describe("searchWords", () => {
  it.each([
    ["a Chinese dish", ["chinese"]],
    ["paneer biryanis", ["paneer", "biryani"]],
    ["some food please", []],
    ["dishes", []],
    ["Dosa Junction 7", ["dosa", "junction", "7"]],
  ])("reads %j as %j", (query, expected) => {
    expect(searchWords(query)).toEqual(expected);
  });
});

describe("countMatches", () => {
  it("matches plurals and shortened words, but not the middle of a word", () => {
    expect(countMatches(["dessert"], "Rasmalai Desserts")).toBe(1);
    expect(countMatches(["choc"], "Chocolate Brownie")).toBe(1);
    expect(countMatches(["rice"], "Price list")).toBe(0);
  });

  it("matches numbers only as whole numbers", () => {
    expect(countMatches(["7"], "Dosa Junction 77")).toBe(0);
    expect(countMatches(["7"], "Dosa Junction 7")).toBe(1);
  });
});
