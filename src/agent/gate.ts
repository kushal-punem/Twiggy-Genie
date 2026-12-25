import { isToolUIPart, type UIMessage } from "ai";

/**
 * The turn gate. A confirmation id proves a preview happened, not that a person agreed, so code
 * decides here whether the user really said yes. The model has no say in it.
 */

const YES = [
  "yes",
  "yeah",
  "yep",
  "yup",
  "ya",
  "y",
  "ok",
  "okay",
  "sure",
  "of course",
  "absolutely",
  "definitely",
  "confirm",
  "confirmed",
  "i confirm",
  "go ahead",
  "do it",
  "proceed",
  "place it",
  "place order",
  "place (?:the|this|my) order",
  "order it",
  // Hinglish spellings vary: "haan", "han", "haaan". Not "ha", which is also a laugh.
  "ha+n",
  "ha+nji",
  "bilkul",
  "zaroor",
  "chalega",
  "(?:(?:order|confirm|place|book) )?kar ?(?:do|dijiye|dijie)",
  "(?:mangwa|mangva|bhej) ?(?:do|dijiye|dijie)",
  "(?:order|confirm|place) karo",
  "(?:theek|thik) ?hai",
  "हाँ",
  "हां",
  "बिल्कुल",
  "(?:ऑर्डर )?कर दो",
  "ठीक है",
  "👍",
  "✅",
];
const POLITE = [
  "please",
  "pls",
  "thanks",
  "thank you",
  "genie",
  "anyway",
  "now",
  "and",
  "that's fine",
  "i'm sure",
  "ji",
  "bhai",
  "bhaiya",
  "yaar",
  "जी",
];
const longestFirst = (phrases: string[]) =>
  phrases.toSorted((a, b) => b.length - a.length).join("|");
const ONLY_YES = new RegExp(`^(?:(?:${longestFirst([...YES, ...POLITE])})(?:[\\s,.!।]+|$))+$`, "u");
const HAS_YES = new RegExp(`(?:^|[\\s,.!।])(?:${longestFirst(YES)})(?=[\\s,.!।]|$)`, "u");

/**
 * True only when the whole message means yes. Any other word makes it false, so "yes, but make
 * it two" is an edit and "yes?" is a question. When in doubt we ask again rather than order.
 */
export function isClearYes(text: string) {
  const plain = text.normalize("NFC").trim().toLowerCase().replaceAll("’", "'");
  return ONLY_YES.test(plain) && HAS_YES.test(plain);
}

export const textOf = ({ parts }: UIMessage) =>
  parts.map((part) => (part.type === "text" ? part.text : "")).join("");

/** The id shown in the last assistant message, if that message ended with a question to confirm. */
export function pendingConfirmation(history: UIMessage[]): string | null {
  const lastIndex = history.findLastIndex((message) => message.role === "assistant");
  // Genie never answered these, for example because every model was down. If one asked for a
  // change, a later yes means the changed order, not the old preview. A repeated yes is fine.
  if (!history.slice(lastIndex + 1).every((message) => isClearYes(textOf(message)))) return null;
  const last = history[lastIndex];
  let id: string | null = null;
  for (const part of last?.parts ?? []) {
    if (!isToolUIPart(part) || part.state !== "output-available") continue;
    const output = part.output as { confirmation_id?: string; error?: unknown };
    if (part.type === "tool-preview_order" || part.type === "tool-place_order") {
      id = output.confirmation_id ?? null;
    } else if (part.type === "tool-add_to_cart" && !output.error) {
      // The cart changed after the preview, so what the user saw is out of date.
      id = null;
    }
  }
  return id;
}

/** The confirmation the user has just agreed to, or null when nothing may be ordered now. */
export function approvedConfirmation(history: UIMessage[], text: string) {
  return isClearYes(text) ? pendingConfirmation(history) : null;
}
