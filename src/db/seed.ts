import { readFile } from "node:fs/promises";
import path from "node:path";
import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { CITIES, TRACKED_ALLERGENS, VEG_TYPES } from "../domain/constants";
import type { Db } from "./client";
import { dishes, restaurants } from "./schema";

const restaurantRows = z.array(
  z
    .object({
      id: z.string().regex(/^R\d{3}$/),
      name: z.string().min(1),
      city: z.enum(CITIES),
      cuisine: z.string().min(1),
      description: z.string(),
      lat: z.number(),
      lng: z.number(),
      rating: z.number().min(0).max(5),
      open_hours: z.string(),
      is_open: z.boolean(),
      price_band: z.int().min(1).max(4),
    })
    .transform(({ open_hours, is_open, price_band, ...rest }) => ({
      ...rest,
      openHours: open_hours,
      isOpen: is_open,
      priceBand: price_band,
    })),
);

const dishRows = z.array(
  z
    .object({
      id: z.string().regex(/^D\d{4}$/),
      restaurant_id: z.string(),
      name: z.string().min(1),
      veg_type: z.enum(VEG_TYPES),
      jain_friendly: z.boolean(),
      spice_level: z.int().min(0).max(5),
      allergens: z.array(z.enum(TRACKED_ALLERGENS)),
      price: z.int().positive(),
      prep_minutes: z.int().positive(),
      rating: z.number().min(0).max(5),
    })
    .transform(
      ({ restaurant_id, veg_type, jain_friendly, spice_level, prep_minutes, ...rest }) => ({
        ...rest,
        restaurantId: restaurant_id,
        vegType: veg_type,
        jainFriendly: jain_friendly,
        spiceLevel: spice_level,
        prepMinutes: prep_minutes,
      }),
    ),
);

const BATCH_SIZE = 1000;

async function readData(file: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(process.cwd(), "data", file), "utf8"));
}

/** On conflict, overwrite every column except the id with the incoming value. */
function overwriteAll(table: PgTable): Record<string, SQL> {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([key]) => key !== "id")
      .map(([key, column]) => [key, sql`excluded.${sql.identifier(column.name)}`]),
  );
}

/** Loads the dataset. Safe to run again: rows are updated in place, never duplicated. */
export async function seed(db: Db) {
  const restaurantData = restaurantRows.parse(await readData("restaurants.json"));
  const dishData = dishRows.parse(await readData("dishes.json"));

  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantData)
      .onConflictDoUpdate({ target: restaurants.id, set: overwriteAll(restaurants) });
    for (let i = 0; i < dishData.length; i += BATCH_SIZE) {
      await tx
        .insert(dishes)
        .values(dishData.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({ target: dishes.id, set: overwriteAll(dishes) });
    }
  });

  return { restaurants: restaurantData.length, dishes: dishData.length };
}
