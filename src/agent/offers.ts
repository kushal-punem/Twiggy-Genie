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
const MAX_RESTAURANTS = 5;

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

const baseName = ({ name }: Dish) => name.split(" (")[0];

/** Whether the reply gives the dish's full name: "Dosa" alone isn't "Dosa (Large)", or the reverse. */
const isExact = (reply: string, { name }: Dish) =>
  reply.split(name).some((after, index) => index > 0 && !after.startsWith(" ("));

/**
 * The dishes a reply names. One restaurant sells several sizes of a dish, so where the reply
 * gives the exact name of one, the other sizes are left out.
 */
function namedIn(reply: string, dishes: Dish[]) {
  const exact = new Set(dishes.filter((dish) => isExact(reply, dish)));
  const settled = new Set([...exact].map(baseName));
  return dishes.filter(
    (dish) => exact.has(dish) || (reply.includes(baseName(dish)) && !settled.has(baseName(dish))),
  );
}

/** Where the reply names the dish. Dishes it doesn't name keep their order at the end. */
const place = (reply: string, dish: Dish) => {
  const at = reply.indexOf(baseName(dish));
  return at < 0 ? reply.length : at;
};

/**
 * What Genie's last reply offered, in that order, with the ids of the dishes it meant. Many
 * restaurants sell a dish of the same name, so the words alone don't say which was offered. If
 * the reply named only dishes, these are the restaurants the tools returned them from.
 */
export function lastOffers(history: UIMessage[]): Restaurant[] {
  const last = history.at(-1);
  if (last?.role !== "assistant") return [];
  const reply = last.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ");
  const restaurants = seenRestaurants(history);
  const namedAnywhere = namedIn(
    reply,
    restaurants.flatMap(({ dishes }) => dishes),
  );
  const seen = restaurants.map((restaurant) => {
    const named = namedIn(reply, restaurant.dishes);
    return {
      restaurant,
      named,
      // "Dosa Point 3" is not named by "Dosa Point 35".
      at: reply.search(new RegExp(`${restaurant.name}(?!\\d)`)),
      dishAt: Math.min(...named.map((dish) => place(reply, dish))),
      offered: named.some((dish) => namedAnywhere.includes(dish)),
    };
  });
  const byName = seen.filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at);
  const byDish = seen.filter(({ offered }) => offered).sort((a, b) => a.dishAt - b.dishAt);
  return (byName.length > 0 ? byName : byDish.slice(0, MAX_RESTAURANTS)).map(
    ({ restaurant: { id, name, dishes }, named }) => ({
      id,
      name,
      dishes: (named.length > 0 ? named : dishes)
        .toSorted((a, b) => place(reply, a) - place(reply, b))
        .slice(0, MAX_DISHES),
    }),
  );
}
