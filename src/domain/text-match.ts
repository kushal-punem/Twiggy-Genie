const NOISE = new Set(
  "a an the some any of for with and or me my i want get order please food dish dishes something".split(
    " ",
  ),
);

const singular = (word: string) => (word.length > 3 ? word.replace(/([^s])s$/, "$1") : word);

const words = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map(singular);

/** The words of a search that say something about food: "a Chinese dish" gives ["chinese"]. */
export function searchWords(query: string): string[] {
  // The second check catches "dishes", which singular() turns into "dishe".
  return [...new Set(words(query))].filter((word) => !NOISE.has(word) && !NOISE.has(`${word}s`));
}

/** How many of the wanted words appear in the text. Words of 3+ letters may be shortened. */
export function countMatches(wanted: readonly string[], text: string): number {
  const present = words(text);
  return wanted.filter((want) =>
    present.some((word) => word === want || (/^\p{L}{3,}$/u.test(want) && word.startsWith(want))),
  ).length;
}
