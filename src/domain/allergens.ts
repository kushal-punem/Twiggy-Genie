import { TRACKED_ALLERGENS } from "./constants";

/** Everyday words for each allergen, in singular form. "nut" means both kinds, to be safe. */
const ALIASES: ReadonlyMap<string, readonly string[]> = new Map<string, readonly string[]>([
  ...TRACKED_ALLERGENS.map((name) => [name.replace("_", " "), [name]] as const),
  ...aliases(
    ["dairy"],
    "milk lactose cheese paneer ghee butter curd yogurt yoghurt cream casein doodh dahi makhan malai",
  ),
  ...aliases(["gluten"], "wheat maida atta barley rye semolina rava sooji suji gehu gehun"),
  ...aliases(["soy"], "soya soybean tofu"),
  ...aliases(["peanut"], "groundnut moongphali moongfali mungfali"),
  ...aliases(
    ["tree_nut"],
    "treenut cashew almond walnut pistachio pista hazelnut pecan kaju badam akhrot",
  ),
  ...aliases(["egg"], "anda ande"),
  ...aliases(["shellfish"], "prawn shrimp crab lobster crustacean jhinga kekda"),
  ...aliases(["fish"], "machli machhli"),
  ...aliases(["peanut", "tree_nut"], "nut"),
  ...aliases(["shellfish", "fish"], "seafood"),
  ["soy bean", ["soy"]],
  ["soya bean", ["soy"]],
  ["ground nut", ["peanut"]],
  ["peanut butter", ["peanut"]],
  ["shell fish", ["shellfish"]],
]);

/** Checked after "no" and "allergy" are stripped, so "no known allergies" leaves "known". */
const MEANS_NONE = new Set(["", "none", "no", "nil", "na", "nothing", "allergy", "known", "any"]);

function aliases(names: string[], words: string) {
  return words.split(" ").map((word) => [word, names] as const);
}

function singular(phrase: string) {
  return phrase.replace(/ies$/, "y").replace(/([^s])s$/, "$1");
}

/**
 * Turns what a user typed into allergen names we can check.
 * Words we don't recognise are kept, never dropped, so the guardrails can block on them.
 */
export function normalizeAllergens(input: readonly string[]): string[] {
  const result = new Set<string>();
  for (const part of input.flatMap((text) =>
    text
      .toLowerCase()
      .replace(/\bn\/a\b/g, "none")
      .split(/[,;/&+\n]|\band\b|\bor\b/),
  )) {
    const words = part
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
      .trim()
      .replace(/^(i am |im |i m )?(allergic to|allergy to|no|without) /, "")
      .replace(/ (allergy|allergies|allergic|intolerance|intolerant|free)$/, "");
    const phrase = singular(words);
    if (MEANS_NONE.has(words) || MEANS_NONE.has(phrase)) continue;
    const known = ALIASES.get(words) ?? ALIASES.get(phrase);
    for (const name of known ?? [words]) result.add(name);
  }
  return [...result].sort();
}
