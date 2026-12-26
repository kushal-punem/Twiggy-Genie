type Meal = { name: string; cuisines: readonly string[] };

/** From this hour in India until the next entry. Before the first one it is still late night. */
const MEALS: readonly [fromHour: number, meal: Meal][] = [
  [5, { name: "breakfast", cuisines: ["South Indian", "North Indian"] }],
  [11, { name: "lunch", cuisines: ["North Indian", "South Indian"] }],
  [16, { name: "an evening snack", cuisines: ["Street Food", "Desserts"] }],
  [19, { name: "dinner", cuisines: ["Biryani", "North Indian"] }],
  [23, { name: "a late-night bite", cuisines: ["Chinese", "Desserts"] }],
];

/** All our cities share one time zone. Servers run in UTC, so it is always named. */
const INDIA_HOUR = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  hourCycle: "h23",
});

/** The meal people in India are having now, and the cuisines that suit it. */
export function mealAt(now: Date): Meal {
  const hour = Number(INDIA_HOUR.format(now));
  return (MEALS.findLast(([from]) => hour >= from) ?? MEALS.at(-1)!)[1];
}

const NAMED: readonly [words: RegExp, name: string][] = [
  [/\b(late.night|midnight)\b/i, "a late-night bite"],
  [/\b(breakfast|nashta|nashte)\b|नाश्त/i, "breakfast"],
  [/\blunch\b|लंच/i, "lunch"],
  [/\bsnacks?\b|स्नैक/i, "an evening snack"],
  [/\bdinner\b|डिनर/i, "dinner"],
];

/** The meal the user names, whatever the time is. Otherwise the one for now. */
export function mealFor(text: string, now: Date): Meal {
  const name = NAMED.find(([words]) => words.test(text))?.[1];
  return MEALS.find(([, meal]) => meal.name === name)?.[1] ?? mealAt(now);
}
