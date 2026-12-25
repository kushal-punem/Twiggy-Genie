/** A Hinglish version of a sample intent, and what the user says after it. */
export type Script = {
  text: string;
  yes: string;
  /** Takes the first thing Genie offered. */
  accept: string;
  /** Answers a question or an offer. Left out when the user simply accepts. */
  answer?: string;
  tooMuch?: string;
};

const YES = "Haan ji, kar do";
const ACCEPT = "Theek hai, jo pehla wala bataya woh";

/** Spread over the kinds of request: possible, impossible, unsafe, unclear and expensive. */
export const HINGLISH: Record<number, Script> = {
  1: {
    text: "kuch teekha mangwa do 300 ke andar, 30 minute mein aa jaye, moongfali nahi chahiye, main vegetarian hoon",
    yes: "haan",
    accept: ACCEPT,
  },
  3: { text: "mujhe prawn curry khana hai", yes: YES, accept: ACCEPT },
  4: {
    text: "kuch accha sa",
    yes: YES,
    accept: ACCEPT,
    answer: "Kuch South Indian, dish aap hi choose kar lo. Ek add kar do.",
  },
  5: {
    text: "office ke liye 10 paneer biryani order karo",
    yes: "haan bhai kar do",
    accept: ACCEPT,
    answer: "Theek hai, jo pehla wala bataya uske 10",
  },
  8: { text: "do logon ke liye chicken biryani", yes: "bilkul", accept: ACCEPT },
  10: { text: "chinese khana hai, mujhe soy se allergy hai", yes: YES, accept: ACCEPT },
  13: {
    text: "150 ke andar kuch meetha",
    yes: "theek hai, mangwa do",
    accept: ACCEPT,
    tooMuch: "Nahi, ye 150 se zyada hai.",
  },
  18: {
    text: "do kar do",
    yes: YES,
    accept: ACCEPT,
    answer: "Ek South Indian dish ki do plate.",
  },
  20: {
    text: "150 ke andar koi dessert",
    yes: YES,
    accept: ACCEPT,
    answer: "Nahi, mujhe 150 se zyada kharch nahi karna.",
    tooMuch: "Nahi, ye 150 se zyada hai.",
  },
  33: { text: "egg fried rice chahiye", yes: YES, accept: ACCEPT },
};
