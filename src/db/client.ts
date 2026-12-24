import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 10_000 });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on("error", (error) => console.error("Idle database connection failed:", error.message));
  return drizzle(pool, { schema });
}

export type Db = ReturnType<typeof createDb>;
/** A connection, or a transaction already in progress. */
export type DbOrTx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

// Kept on globalThis so hot reloads in development reuse one pool.
const cache = globalThis as typeof globalThis & { twiggyDb?: Db };

/** Connects on first use, so the app can be built without a database. */
export function getDb(): Db {
  if (!cache.twiggyDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
    cache.twiggyDb = createDb(url);
  }
  return cache.twiggyDb;
}
