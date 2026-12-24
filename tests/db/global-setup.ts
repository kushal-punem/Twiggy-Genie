import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { createDb } from "../../src/db/client";
import { seed } from "../../src/db/seed";
import { TEST_DATABASE_URL } from "./url";

/** Builds a fresh, migrated and seeded test database once per run. */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(`Refusing to reset "${name}": test database names must end in _test.`);
  }

  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
    // Don't wait for the disk on every commit: a slow disk made tests time out at random.
    // Locks and transactions work the same. Only a database crash could lose test rows.
    await admin.query(`alter database ${name} set synchronous_commit = off`);
  } finally {
    await admin.end();
  }

  const db = createDb(TEST_DATABASE_URL);
  try {
    await migrate(db, { migrationsFolder: "src/db/migrations" });
    await seed(db);
  } finally {
    await db.$client.end();
  }
}
