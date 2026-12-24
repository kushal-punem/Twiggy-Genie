import { CITIES, type City, type Diet } from "./constants";

const DIET_WORDS: ReadonlyMap<string, Diet> = new Map([
  ["veg", "veg"],
  ["vegetarian", "veg"],
  ["pureveg", "veg"],
  ["jain", "jain"],
  ["eggetarian", "eggetarian"],
  ["eggitarian", "eggetarian"],
  ["nonveg", "nonveg"],
  ["nonvegetarian", "nonveg"],
]);

const CITY_WORDS: ReadonlyMap<string, City> = new Map([
  ...CITIES.map((city) => [city.toLowerCase(), city] as const),
  ["bangalore", "Bengaluru"],
  ["bombay", "Mumbai"],
  ["newdelhi", "Delhi"],
  ["madras", "Chennai"],
  ["poona", "Pune"],
]);

const lettersOnly = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");

/** Null means not recognised. Never guess: "vegan" is stricter than "veg", so it is refused. */
export function parseDiet(text: string): Diet | null {
  return DIET_WORDS.get(lettersOnly(text)) ?? null;
}

export function parseCity(text: string): City | null {
  return CITY_WORDS.get(lettersOnly(text)) ?? null;
}
