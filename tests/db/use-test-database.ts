import { TEST_DATABASE_URL } from "./url";

// Route handlers read this, so tests can never reach the development database.
process.env.DATABASE_URL = TEST_DATABASE_URL;
