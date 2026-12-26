/** Ways of asking what to eat, in English, Hinglish and Hindi. */
const ASKS = [
  /\bsuggest/i,
  /\brecommend (me|us|some|a)\b/i,
  /\bwhat (should|can|do|shall) (i|we) (eat|have|order|get)\b/i,
  /\bwhat(['’]s| is) good\b/i,
  /\b(hungry|bhook|bhookh)\b/i,
  /\bkya (khau|khaun|khaoon|khaye|khayen|khana chahiye|mangau|mangaun|mangaye|order kar)/i,
  /सुझा|भूख|क्या (खा|मंगा|मँगा)/,
];

/**
 * Whether the user wants ideas. Only then is the model told the time of day: told every time, it
 * searched for "chicken biryani" among South Indian places because it was morning.
 */
export const asksForSuggestion = (text: string) => ASKS.some((pattern) => pattern.test(text));
