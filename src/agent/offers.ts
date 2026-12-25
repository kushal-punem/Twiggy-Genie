import { isToolUIPart, type UIMessage } from "ai";

type Dish = { id: string; name: string; price: number; allowed?: boolean };
type Restaurant = { id: string; name: string; dishes: Dish[] };
type Output = {
  restaurants?: Restaurant[];
  alternatives?: Restaurant[];
  restaurant?: Omit<Restaurant, "dishes">;
  dishes?: Dish[];
};

const MAX_DISHES = 3;

/** Every restaurant the tools returned with dishes, with the newest result for each. */
function seenRestaurants(history: UIMessage[]) {
  const seen = new Map<string, Restaurant>();
  for (const part of history.flatMap(({ parts }) => parts)) {
    if (!isToolUIPart(part) || part.state !== "output-available") continue;
    const output = part.output as Output;
    if (part.type === "tool-search_restaurants") {
      for (const found of [...(output.restaurants ?? []), ...(output.alternatives ?? [])]) {
        seen.set(found.id, found);
      }
    } else if (part.type === "tool-get_menu" && output.restaurant && output.dishes) {
      const dishes = output.dishes.filter(({ allowed }) => allowed);
      seen.set(output.restaurant.id, { ...output.restaurant, dishes });
    }
  }
  return [...seen.values()];
}

/**
 * The restaurants Genie's last reply named, in that order, with the ids of the dishes it meant.
 * Many restaurants sell a dish of the same name, so the words alone don't say which was offered.
 */
export function lastOffers(history: UIMessage[]): Restaurant[] {
  const last = history.at(-1);
  if (last?.role !== "assistant") return [];
  const reply = last.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ");
  // "Dosa Point 3" is not named by "Dosa Point 35".
  const position = ({ name }: Restaurant) => reply.search(new RegExp(`${name}(?!\\d)`));
  return seenRestaurants(history)
    .filter((restaurant) => position(restaurant) >= 0)
    .sort((a, b) => position(a) - position(b))
    .map((restaurant) => {
      const named = restaurant.dishes.filter(({ name }) => reply.includes(name.split(" (")[0]));
      const dishes = (named.length > 0 ? named : restaurant.dishes).slice(0, MAX_DISHES);
      return { id: restaurant.id, name: restaurant.name, dishes };
    });
}
