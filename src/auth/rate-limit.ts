import { sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { rateLimits } from "../db/schema";
import { DomainError } from "../domain/errors";
import { hashToken } from "./tokens";

const WINDOW_SECONDS = 60;

/**
 * Allows `perMinute` calls for each action and caller, counted in fixed one-minute windows.
 * The count lives in Postgres because each server copy has its own memory.
 */
export async function rateLimit(db: DbOrTx, action: string, caller: string, perMinute: number) {
  const expired = sql`${rateLimits.windowStart} <= now() - make_interval(secs => ${WINDOW_SECONDS})`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key: `${action}:${hashToken(caller)}`, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql`case when ${expired} then now() else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count });

  if (row.count > perMinute) {
    throw new DomainError(
      "RATE_LIMITED",
      "Too many requests in a short time.",
      "Wait a minute, then try again.",
    );
  }
}
