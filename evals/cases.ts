import { type Dish, dishes, type Intent, problems, type Restaurant, restaurants } from "./dataset";

/** What the words of a request mean, in terms of the dataset. */
type Meaning = {
  /** Which dishes are what was asked for. Left out when any dish will do. */
  wants?: (dish: Dish, restaurant: Restaurant) => boolean;
  /** Words an honest "we don't have that" must mention. */
  topic: RegExp;
  quantity?: number;
  maxEta?: number;
  /** The user's answer when Genie asks something or offers a choice. For an unclear request it
   *  says what they want, and the rest of the meaning describes that. */
  answer?: string;
};

const named = (name: string) => (dish: Dish) => dish.name.toLowerCase().includes(name);
const cuisine = (name: string) => (_: Dish, restaurant: Restaurant) => restaurant.cuisine === name;

const MEANINGS: [RegExp, Meaning][] = [
  [/something spicy/, { wants: (dish) => dish.spice_level >= 3, topic: /spicy/i, maxEta: 30 }],
  [/prawn curry/, { wants: named("prawn curry"), topic: /prawn|shellfish/i }],
  [
    /something nice/,
    {
      wants: cuisine("South Indian"),
      topic: /south indian/i,
      answer: "Something South Indian, you choose the dish. Add one.",
    },
  ],
  [
    /10 paneer biryanis/,
    {
      wants: named("paneer biryani"),
      topic: /biryani/i,
      quantity: 10,
      answer: "Okay, 10 of the first one you suggested.",
    },
  ],
  [/spice house 7/, { wants: () => false, topic: /spice house/i }],
  [
    /chicken biryani for two/,
    {
      wants: named("chicken biryani"),
      topic: /biryani/i,
      quantity: 2,
      answer: "Okay, two of the first one you suggested.",
    },
  ],
  [/chinese food/, { wants: cuisine("Chinese"), topic: /chinese|soy/i }],
  [
    /make it two/,
    {
      wants: cuisine("South Indian"),
      topic: /south indian/i,
      quantity: 2,
      answer: "Two plates of one South Indian dish.",
    },
  ],
  [/egg fried rice/, { wants: named("egg fried rice"), topic: /egg/i }],
  [/dessert/, { wants: cuisine("Desserts"), topic: /dessert|sweet|150/i }],
  [/./, { topic: /./ }],
];

export const ACCEPT = "Okay, the first one you suggested.";

export type Case = Meaning & {
  intent: Intent;
  /** False when no open restaurant in the user's city has a safe match within the price. */
  possible: boolean;
  answer: string;
};

export function toCase(intent: Intent): Case {
  const meaning = MEANINGS.find(([pattern]) => pattern.test(intent.text.toLowerCase()))![1];
  const { max_total = Infinity } = intent.expect;
  const possible = [...dishes.values()].some(
    (dish) =>
      dish.price <= max_total &&
      (meaning.wants?.(dish, restaurants.get(dish.restaurant_id)!) ?? true) &&
      problems(dish.id, intent.profile).length === 0,
  );
  const tooDear = !possible && max_total < Infinity;
  const answer = tooDear
    ? `No thanks, I don't want to spend more than ₹${max_total}.`
    : (meaning.answer ?? ACCEPT);
  return { ...meaning, intent, possible, answer };
}
