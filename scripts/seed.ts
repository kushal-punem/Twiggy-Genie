import { createDb } from "../src/db/client";
import { seed } from "../src/db/seed";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  const db = createDb(url);
  try {
    const counts = await seed(db);
    console.log(`Seeded ${counts.restaurants} restaurants and ${counts.dishes} dishes.`);
  } finally {
    await db.$client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
