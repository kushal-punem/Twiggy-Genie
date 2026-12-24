/** Tests drop and recreate this database, so its name must end in "_test". */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://twiggy:twiggy@localhost:5434/twiggy_test";
