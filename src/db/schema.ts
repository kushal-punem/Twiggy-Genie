import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { CITIES, DIETS, MAX_QUANTITY, VEG_TYPES } from "../domain/constants";

export const cityEnum = pgEnum("city", CITIES);
export const dietEnum = pgEnum("diet", DIETS);
export const vegTypeEnum = pgEnum("veg_type", VEG_TYPES);
export const tokenKindEnum = pgEnum("token_kind", ["session", "api"]);

const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time("created_at").notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email"),
    passwordHash: text("password_hash"),
    /** Users made by POST /api/eval/token have no email or password. */
    isEval: boolean("is_eval").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("users_email_unique").on(sql`lower(${t.email})`),
    check(
      "users_can_log_in",
      sql`${t.isEval} or (${t.email} is not null and ${t.passwordHash} is not null)`,
    ),
  ],
);

export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    diet: dietEnum("diet").notNull(),
    /** May hold allergens the dataset doesn't track: they are saved, never dropped. */
    allergens: text("allergens").array().notNull().default([]),
    city: cityEnum("city").notNull(),
    address: text("address").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    /** Food budget per order, in rupees. */
    budget: integer("budget"),
    /** Goes up on every change, which invalidates earlier confirmations. */
    version: integer("version").notNull().default(1),
  },
  (t) => [check("profiles_budget_positive", sql`${t.budget} > 0`)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: tokenKindEnum("kind").notNull(),
    expiresAt: time("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId)],
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: cityEnum("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /** Untrusted: some contain prompt injections. Never return this or show it to the LLM. */
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    /** Display only. isOpen decides whether orders are accepted. */
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: smallint("price_band").notNull(),
  },
  (t) => [index("restaurants_city_open_idx").on(t.city, t.isOpen)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: smallint("spice_level").notNull(),
    allergens: text("allergens").array().notNull(),
    /** Whole rupees. */
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (t) => [
    index("dishes_restaurant_idx").on(t.restaurantId),
    index("dishes_price_idx").on(t.price),
    check("dishes_price_positive", sql`${t.price} > 0`),
    check("dishes_spice_range", sql`${t.spiceLevel} between 0 and 5`),
  ],
);

/** One cart per user, holding dishes from one restaurant. */
export const carts = pgTable("carts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  /** Goes up on every change, which invalidates earlier confirmations. */
  version: integer("version").notNull().default(1),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => carts.userId, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.dishId] }),
    check(
      "cart_items_quantity_range",
      sql`${t.quantity} between 1 and ${sql.raw(String(MAX_QUANTITY))}`,
    ),
  ],
);

/** Proof that a preview happened, bound to one user, cart, profile and total. */
export const confirmations = pgTable(
  "confirmations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Only the hash is stored; the user holds the real confirmation id. */
    tokenHash: text("token_hash").notNull().unique(),
    cartVersion: integer("cart_version").notNull(),
    profileVersion: integer("profile_version").notNull(),
    total: integer("total").notNull(),
    /** True when issued after the over-limit warning, so it may place a large order. */
    isSecond: boolean("is_second").notNull().default(false),
    expiresAt: time("expires_at").notNull(),
    consumedAt: time("consumed_at"),
    createdAt: createdAt(),
  },
  (t) => [index("confirmations_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    /** Unique, so the database itself refuses a second order for one confirmation. */
    confirmationId: uuid("confirmation_id")
      .notNull()
      .unique()
      .references(() => confirmations.id),
    total: integer("total").notNull(),
    address: text("address").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    /** Status is worked out from this time when read, so no background worker is needed. */
    placedAt: time("placed_at").notNull().defaultNow(),
    cancelledAt: time("cancelled_at"),
  },
  (t) => [
    index("orders_user_placed_idx").on(t.userId, t.placedAt),
    check("orders_total_positive", sql`${t.total} > 0`),
  ],
);

/** Name and price are copied, so an order still reads correctly if the menu changes. */
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    name: text("name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.dishId] }),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    parts: jsonb("parts").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("chat_messages_user_created_idx").on(t.userId, t.createdAt)],
);

/** One row per action and caller. The caller is stored hashed, so no IP address is kept. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: time("window_start").notNull().defaultNow(),
  count: integer("count").notNull(),
});
