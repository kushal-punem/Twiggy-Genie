export type Language = "English" | "Hinglish" | "Hindi";

/** Common Hindi words in English letters. None is also an English word or part of a dish name. */
const HINDI_WORDS = new Set(
  (
    "aap aapka aapke aapki accha acha achha achhi aur andar abhi bahut batao bataya bhai bhaiya bhejo bhi " +
    "bilkul bina chahiye chahie chalega dena dijiye dikhao doodh ek gaya haan haanji hai hain halka halke halki hoon hu hua " +
    "inmein isko iska iske jaldi jaye jo ka kar karo kardo karna karne ke khana khane ki kitna kitne ko koi " +
    "konsa kuch kya kyun lekin liye logon mangao mangwa mangwao mangwana matlab meetha mein mera mere meri " +
    "mirchi moongfali mujhe nahi nahin nhi pehla pehle phir raha rahi sasta saste sirf teekha teekhi theek " +
    "thik thoda thodi usko uska uske wahi wala wali woh yaar yeh zyada zaroor"
  ).split(" "),
);

/** At most this many words, such as "yes" or "egg fried rice", say nothing about the language. */
const TOO_SHORT = 3;

function languageOf(text: string): Language | null {
  if (/\p{Script=Devanagari}/u.test(text)) return "Hindi";
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.some((word) => HINDI_WORDS.has(word))) return "Hinglish";
  return words.length > TOO_SHORT ? "English" : null;
}

/**
 * The language to reply in, from the user's messages, oldest first. Code decides because models
 * drift: told about Hinglish, one answered English messages in it. A short message keeps the
 * language used before it.
 */
export function replyLanguage(messages: string[]): Language {
  return messages.map(languageOf).findLast((language) => language !== null) ?? "English";
}
