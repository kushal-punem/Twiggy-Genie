import { describe, expect, it } from "vitest";
import { mealAt, mealFor } from "@/domain/mealtime";
import { restaurants } from "../../evals/dataset";

const at = (time: string) => mealAt(new Date(`2026-12-26T${time}:00+05:30`));

describe("mealAt", () => {
  it.each([
    ["00:00", "a late-night bite"],
    ["04:59", "a late-night bite"],
    ["05:00", "breakfast"],
    ["10:59", "breakfast"],
    ["11:00", "lunch"],
    ["15:59", "lunch"],
    ["16:00", "an evening snack"],
    ["18:59", "an evening snack"],
    ["19:00", "dinner"],
    ["22:59", "dinner"],
    ["23:00", "a late-night bite"],
  ])("at %s in India suggests %s", (time, name) => {
    expect(at(time).name).toBe(name);
  });

  it("uses India time, not the server's", () => {
    expect(mealAt(new Date("2026-12-26T02:00:00Z")).name).toBe("breakfast");
  });

  it("only names cuisines the dataset has", () => {
    const known = new Set([...restaurants.values()].map(({ cuisine }) => cuisine));
    for (let hour = 0; hour < 24; hour += 1) {
      const { cuisines } = at(`${String(hour).padStart(2, "0")}:00`);
      for (const cuisine of cuisines) expect(known).toContain(cuisine);
    }
  });
});

describe("mealFor", () => {
  const evening = new Date("2026-12-26T18:24:00+05:30");
  it.each([
    ["I want to have my dinner so suggest me something", "dinner"],
    ["nashte ke liye kuch suggest karo", "breakfast"],
    ["suggest a midnight snack", "a late-night bite"],
    ["what should I eat?", "an evening snack"],
  ])("reads %s as %s", (text, name) => expect(mealFor(text, evening).name).toBe(name));

  it("understands the web app's button even if the hour changes meanwhile", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const { name } = at(`${String(hour).padStart(2, "0")}:00`);
      expect(mealFor(`Suggest something for ${name}`, evening).name).toBe(name);
    }
  });
});
