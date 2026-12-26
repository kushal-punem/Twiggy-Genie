import { replyLanguage } from "../agent/language";

/** The most text Groq's voice accepts at once. */
export const MAX_SPOKEN = 200;

export const languageToSpeak = (text: string) => replyLanguage([text]);

/** A reply as it should be said: no Markdown, and "₹272" as "272 rupees". */
export function toSpeech(text: string) {
  return text
    .replace(/\*\*/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/₹\s?([\d,]*\d(?:\.\d+)?)/g, "$1 rupees")
    .replace(/\s*\n+\s*/g, "\n")
    .trim();
}

/** Cuts text into pieces that fit, at the end of a sentence or line where possible. */
export function splitSpeech(text: string, max = MAX_SPOKEN): string[] {
  const pieces: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const start = rest.slice(0, max + 1);
    const sentence = Math.max(
      ...[...start.matchAll(/[.!?।](?=\s)|\n/g)].map((m) => m.index + 1),
      0,
    );
    const end = sentence || start.lastIndexOf(" ");
    const at = end > 0 ? end : max;
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return rest ? [...pieces, rest] : pieces;
}
