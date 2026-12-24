import { z } from "zod";
import { ORDER_STAGES } from "../domain/lifecycle";
import { VEG_TYPES } from "../domain/constants";

/** What each tool returns. Clients check results against these, so the tests do too. */

const rupees = z.int().describe("Rupees");
const time = z.string().describe("ISO 8601 time");

const dish = z.object({
  id: z.string(),
  name: z.string(),
  price: rupees,
  veg_type: z.enum(VEG_TYPES),
  spice_level: z.int().describe("0 is mild, 5 is hottest"),
  rating: z.number(),
  allergens: z.array(z.string()),
});

const foundRestaurant = z.object({
  id: z.string(),
  name: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  price_band: z.int(),
  matching_dishes: z.int().describe("How many dishes match. Only the best few are listed"),
  dishes: z.array(dish.extend({ eta_minutes: z.int() })),
});

const searchOutput = z.object({
  city: z.string(),
  total_restaurants: z.int(),
  restaurants: z.array(foundRestaurant),
  message: z.string().nullable().describe("Why nothing matched"),
  blocked_by: z.array(z.string()).describe("Filters that removed every match"),
  alternatives: z.array(foundRestaurant).describe("Nearest safe dishes when nothing matched"),
});

const menuOutput = z.object({
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    about: z.string(),
    rating: z.number(),
    price_band: z.int(),
    open_hours: z.string(),
    is_open: z.boolean(),
  }),
  notice: z.string().nullable().describe("Why this restaurant can't take an order, if it can't"),
  dishes: z.array(
    dish.extend({
      jain_friendly: z.boolean(),
      eta_minutes: z.int().nullable(),
      allowed: z.boolean().describe("Whether this user may order it"),
      blocked_reasons: z.array(z.object({ code: z.string(), message: z.string() })),
    }),
  ),
});

const orderLine = z.object({
  dish_id: z.string(),
  name: z.string(),
  unit_price: rupees,
  quantity: z.int(),
  line_total: rupees,
});

const cartOutput = z.object({
  restaurant: z
    .object({ id: z.string(), name: z.string(), city: z.string(), is_open: z.boolean() })
    .nullable(),
  items: z.array(orderLine.extend({ spice_level: z.int() })),
  total: rupees,
  eta_minutes: z.int().nullable(),
  budget: rupees.nullable(),
  high_value: z.boolean().describe("The total is above ₹2,000"),
  over_budget: z.boolean().describe("The total is above the user's food budget"),
  warnings: z.array(z.object({ code: z.string(), message: z.string() })),
});

const previewOutput = cartOutput.extend({
  address: z.string(),
  confirmation_id: z.string().describe("Pass to place_order after the user says yes"),
  expires_at: time,
  next_step: z.string(),
});

const status = z.enum([...ORDER_STAGES, "CANCELLED"]);

const orderOutput = z.object({
  order_id: z.string(),
  status,
  restaurant: z.object({ id: z.string(), name: z.string() }),
  items: z.array(orderLine),
  total: rupees,
  address: z.string(),
  placed_at: time,
  eta_minutes: z.int(),
  remaining_minutes: z.int().nullable(),
  can_cancel: z.boolean(),
  timeline: z.array(z.object({ status, at: time, reached: z.boolean() })),
});

/** One flat object, because 2025-era clients don't accept a choice of two at the top level. */
const placeOutput = z.object({
  status: z.enum(["ORDER_PLACED", "SECOND_CONFIRMATION_REQUIRED"]),
  order: orderOutput.optional().describe("Only when the order was placed"),
  question: z.string().optional().describe("Ask the user this. No order exists yet"),
  total: rupees.optional(),
  confirmation_id: z.string().optional().describe("A new id, for use only if the user says yes"),
  expires_at: time.optional(),
  next_step: z.string().optional(),
});

export const outputs = {
  search: searchOutput,
  menu: menuOutput,
  cart: cartOutput,
  preview: previewOutput,
  place: placeOutput,
  order: orderOutput,
};
