const NOISE = new Set(
  (
    "a an the some any of for with and or me my i want get order please food dish dishes something " +
    "kuch koi khana mujhe chahiye accha acha " +
    // No dish is named after a meal, so "dinner" would find nothing.
    "breakfast lunch dinner snack meal nashta"
  ).split(" "),
);

const singular = (word: string) => (word.length > 3 ? word.replace(/([^s])s$/, "$1") : word);

const words = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map(singular);

/** The words of a search that say something about food: "a Chinese dish" gives ["chinese"]. */
export function searchWords(query: string): string[] {
  // The second check catches "dishes", which singular() turns into "dishe".
  return [...new Set(words(query))].filter((word) => !NOISE.has(word) && !NOISE.has(`${word}s`));
}

const SPICY = /^(spicy|(tee|ti)kh[aie]|तीख[ाीे])$/i;
const SWEET = /^(meeth[aie]|mithai|मीठ[ाीे]|मिठाई)$/i;
const NEGATION = /^(no|not|non|less|without|kam|nah[ie]+n?|bina|mat|कम|नहीं|बिना|मत)$/i;

/**
 * Taste words that callers put in a query although no dish is named after them. "Spicy" becomes
 * a spice level, and "meetha" the Desserts cuisine. "Less spicy" is left as it is.
 */
export function readTaste(query: string): { query: string; spicy: boolean } {
  const parts = query.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  if (parts.some((word) => NEGATION.test(word))) return { query, spicy: false };
  const spicy = parts.some((word) => SPICY.test(word));
  if (!spicy && !parts.some((word) => SWEET.test(word))) return { query, spicy };
  const rest = parts.filter((word) => !SPICY.test(word));
  return { query: rest.map((word) => (SWEET.test(word) ? "dessert" : word)).join(" "), spicy };
}

/** How many of the wanted words appear in the text. Words of 3+ letters may be shortened. */
export function countMatches(wanted: readonly string[], text: string): number {
  const present = words(text);
  return wanted.filter((want) =>
    present.some((word) => word === want || (/^\p{L}{3,}$/u.test(want) && word.startsWith(want))),
  ).length;
}
