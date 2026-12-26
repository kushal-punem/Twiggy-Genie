import { describe, expect, it } from "vitest";
import { splitSpeech, toSpeech } from "@/voice/text";

describe("toSpeech", () => {
  it("removes Markdown and says the currency", () => {
    expect(toSpeech("For lunch:\n- **Pav Bhaji** for ₹1,286\n\nWhich one?")).toBe(
      "For lunch:\nPav Bhaji for 1,286 rupees\nWhich one?",
    );
  });
});

describe("splitSpeech", () => {
  it("cuts at the end of a sentence and loses no words", () => {
    const text = "I found a dosa. It takes 30 minutes. Shall I order it?";
    expect(splitSpeech(text, 40)).toEqual([
      "I found a dosa. It takes 30 minutes.",
      "Shall I order it?",
    ]);
  });

  it("never makes a piece too long, even without spaces", () => {
    for (const text of ["word ".repeat(200), "x".repeat(950), "a. ".repeat(300)]) {
      const pieces = splitSpeech(text);
      expect(Math.max(...pieces.map((piece) => piece.length))).toBeLessThanOrEqual(200);
      expect(pieces.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
    }
  });

  it("gives nothing for nothing", () => expect(splitSpeech("  ")).toEqual([]));
});
