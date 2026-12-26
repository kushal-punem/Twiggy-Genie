import { describe, expect, it } from "vitest";
import { countMatches, readTaste, searchWords } from "@/domain/text-match";

describe("searchWords", () => {
  it.each([
    ["a Chinese dish", ["chinese"]],
    ["paneer biryanis", ["paneer", "biryani"]],
    ["some food please", []],
    ["dishes", []],
    ["mujhe kuch accha khana chahiye", []],
    ["Dosa Junction 7", ["dosa", "junction", "7"]],
  ])("reads %j as %j", (query, expected) => {
    expect(searchWords(query)).toEqual(expected);
  });
});

describe("readTaste", () => {
  it.each([
    ["teekha", "", true],
    ["Spicy paneer", "paneer", true],
    ["तीखा", "", true],
    ["kuch meetha", "kuch dessert", false],
    ["less spicy", "less spicy", false],
    ["teekha nahi", "teekha nahi", false],
    ["Spice House 7", "Spice House 7", false],
    ["Sweet Corner 85", "Sweet Corner 85", false],
  ])("reads %j as %j", (query, rest, spicy) => {
    expect(readTaste(query)).toEqual({ query: rest, spicy });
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

describe("meal names", () => {
  it("aren't searched as if they were dishes", () => {
    expect(searchWords("dinner")).toEqual([]);
    expect(searchWords("snacks")).toEqual([]);
    expect(searchWords("paneer for lunch")).toEqual(["paneer"]);
  });
});
