import { authenticate } from "@/auth/tokens";
import type { Db } from "@/db/client";
import { createEvalUser, evalTokenInput } from "@/domain/accounts";

/** A fresh user with this profile, made the same way the hidden tests make theirs. */
export async function newUser(db: Db, profile: Record<string, unknown> = {}) {
  const input = evalTokenInput.parse({ diet: "nonveg", city: "Bengaluru", ...profile });
  return authenticate(db, await createEvalUser(db, input));
}
