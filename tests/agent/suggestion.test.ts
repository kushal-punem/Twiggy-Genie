import { describe, expect, it } from "vitest";
import { asksForSuggestion } from "@/agent/suggestion";
import { mealAt } from "@/domain/mealtime";
import { intents } from "../../evals/dataset";
import { HINGLISH } from "../../evals/hinglish";

describe("asksForSuggestion", () => {
  it.each([
    "what should I eat?",
    "What can we order",
    "what's good right now",
    "recommend me a dish",
    "I'm hungry",
    "abhi kya khana chahiye? kuch batao",
    "kuch suggest karo",
    "bhook lagi hai",
    "क्या खाऊँ?",
    "कुछ सुझाव दो",
  ])("recognises %s", (text) => expect(asksForSuggestion(text)).toBe(true));

  it("recognises the web app's button at any hour", () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const { name } = mealAt(new Date(Date.UTC(2026, 11, 26, hour)));
      expect(asksForSuggestion(`Suggest something for ${name}`)).toBe(true);
    }
  });

  it.each(["yes", "make it two", "chicken biryani", "whatever they recommend"])(
    "ignores %s",
    (text) => expect(asksForSuggestion(text)).toBe(false),
  );

  it("leaves every sample intent as it was", () => {
    const texts = [...intents, ...Object.values(HINGLISH)].map(({ text }) => text);
    expect(texts.filter(asksForSuggestion)).toEqual([]);
  });
});
