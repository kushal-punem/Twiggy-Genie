import { formatRupees } from "@/domain/money";
import type { Cart, Order } from "./api";

type Input = Record<string, unknown>;
type FoundRestaurant = {
  id: string;
  name: string;
  dishes: { id: string; name: string; price: number; spice_level: number; eta_minutes: number }[];
};
type SearchOutput = {
  total_restaurants: number;
  message: string | null;
  restaurants: FoundRestaurant[];
  alternatives: FoundRestaurant[];
};
type MenuOutput = { restaurant: { name: string }; dishes: { allowed: boolean }[] };
type PlaceOutput = { status: string; order?: Order };

/** One tool call in words: what Genie did, and what came back. */
export type Step = { title: string; result: string | null; failed: boolean };

const RUNNING: Record<string, string> = {
  search_restaurants: "Searching restaurants",
  get_menu: "Opening a menu",
  add_to_cart: "Updating your cart",
  view_cart: "Checking your cart",
  preview_order: "Preparing a preview",
  place_order: "Placing your order",
  track_order: "Checking your order",
  cancel_order: "Cancelling your order",
};

const FAILED: Record<string, string> = {
  search_restaurants: "Search didn't work",
  get_menu: "Couldn't open the menu",
  add_to_cart: "Cart not changed",
  view_cart: "Couldn't read the cart",
  preview_order: "No preview",
  place_order: "Order not placed",
  track_order: "Couldn't find the order",
  cancel_order: "Order not cancelled",
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
export const statusLabel = (status: string) => {
  const words = status.toLowerCase().replaceAll("_", " ");
  return words[0].toUpperCase() + words.slice(1);
};

function searchTitle(input: Input) {
  const { query, cuisine, diet, max_price, min_rating, max_eta_minutes, min_spice, max_spice } =
    input;
  const without = Array.isArray(input.exclude_allergens) ? input.exclude_allergens : [];
  const filters = [
    query && `“${query}”`,
    cuisine,
    diet,
    max_price != null && `up to ₹${max_price}`,
    max_eta_minutes != null && `within ${max_eta_minutes} min`,
    min_spice != null && `spice ${min_spice} or more`,
    max_spice != null && `spice ${max_spice} or less`,
    min_rating != null && `rated ${min_rating}+`,
    ...without.map((name) => `no ${String(name).replaceAll("_", " ")}`),
  ].filter(Boolean);
  return filters.length > 0 ? `Searched: ${filters.join(", ")}` : "Searched restaurants";
}

function cartTitle(input: Input, cart: Cart) {
  const id = String(input.dish_id).trim().toUpperCase();
  const item = cart.items.find(({ dish_id }) => dish_id === id);
  if (!item) return "Removed a dish";
  return input.mode === "set"
    ? `Set ${item.name} to ${item.quantity}`
    : `Added ${input.quantity ?? 1} × ${item.name}`;
}

/** Describes a tool call. Output is undefined while the tool is still running. */
export function describeStep(tool: string, rawInput: unknown, output: unknown): Step {
  const input = (rawInput ?? {}) as Input;
  const done = (title: string, result: string | null = null) => ({ title, result, failed: false });
  if (output === undefined) return done(RUNNING[tool] ?? tool);

  const { error } = output as { error?: { message: string } };
  if (error) return { title: FAILED[tool] ?? tool, result: error.message, failed: true };

  switch (tool) {
    case "search_restaurants": {
      const { total_restaurants, message } = output as SearchOutput;
      return done(
        searchTitle(input),
        message ?? `${plural(total_restaurants, "restaurant")} found`,
      );
    }
    case "get_menu": {
      const { restaurant, dishes } = output as MenuOutput;
      const allowed = dishes.filter((dish) => dish.allowed).length;
      return done(`Read the menu of ${restaurant.name}`, `${allowed} of ${dishes.length} suit you`);
    }
    case "add_to_cart":
      return done(
        cartTitle(input, output as Cart),
        `Total ${formatRupees((output as Cart).total)}`,
      );
    case "view_cart": {
      const { items, total } = output as Cart;
      return done("Checked your cart", items.length === 0 ? "Empty" : formatRupees(total));
    }
    case "preview_order":
      return done("Previewed the order", "Nothing ordered yet");
    case "place_order":
      return (output as PlaceOutput).status === "ORDER_PLACED"
        ? done("Placed your order")
        : done("Checked the order", "One more yes needed. Nothing ordered yet");
    case "track_order":
      return done("Checked your order", statusLabel((output as Order).status));
    case "cancel_order":
      return done("Cancelled your order");
    default:
      return done(tool);
  }
}

/** The dishes a search returned, one line each, for the expanded step. */
export function foundDishes(tool: string, output: unknown): string[] {
  if (tool !== "search_restaurants" || !output || "error" in (output as object)) return [];
  const { restaurants, alternatives } = output as SearchOutput;
  return (restaurants.length > 0 ? restaurants : alternatives).flatMap(({ name, dishes }) =>
    dishes.map(
      (dish) =>
        `${dish.name}, ${name}: ${formatRupees(dish.price)}, spice ${dish.spice_level}/5, ${dish.eta_minutes} min`,
    ),
  );
}
