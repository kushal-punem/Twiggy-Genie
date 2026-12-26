import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db, DbOrTx } from "../db/client";
import { authTokens } from "../db/schema";
import { DomainError } from "../domain/errors";

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_DAYS = 30;
export const EVAL_TOKEN_DAYS = 7;
export const ASSISTANT_TOKEN_DAYS = 90;

/** A fast hash is enough here: tokens are 256 random bits, so they can't be guessed. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Returns the only copy of the token. The database keeps just its hash. */
export async function issueToken(
  db: DbOrTx,
  userId: string,
  kind: "session" | "api",
  days: number,
) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(authTokens).values({
    tokenHash: hashToken(token),
    userId,
    kind,
    expiresAt: new Date(Date.now() + days * DAY_MS),
  });
  return token;
}

/** The single place where a token becomes a user. */
export async function authenticate(db: DbOrTx, token: string | null): Promise<string> {
  if (token) {
    const [row] = await db
      .select({ userId: authTokens.userId })
      .from(authTokens)
      .where(and(eq(authTokens.tokenHash, hashToken(token)), gt(authTokens.expiresAt, new Date())));
    if (row) return row.userId;
  }
  throw new DomainError(
    "UNAUTHENTICATED",
    "You are not logged in, or your token is invalid or has expired.",
    "Log in again, or request a new token.",
  );
}

const assistantTokens = (userId: string) =>
  and(eq(authTokens.userId, userId), eq(authTokens.kind, "api"));

/** Gives the user a token for an AI assistant. It replaces the last one, so old copies stop working. */
export async function connectAssistant(db: Db, userId: string) {
  return db.transaction(async (tx) => {
    await disconnectAssistant(tx, userId);
    return issueToken(tx, userId, "api", ASSISTANT_TOKEN_DAYS);
  });
}

export async function disconnectAssistant(db: DbOrTx, userId: string) {
  await db.delete(authTokens).where(assistantTokens(userId));
}

export async function isAssistantConnected(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({ expiresAt: authTokens.expiresAt })
    .from(authTokens)
    .where(and(assistantTokens(userId), gt(authTokens.expiresAt, new Date())))
    .limit(1);
  return row !== undefined;
}

export async function revokeToken(db: DbOrTx, token: string) {
  await db.delete(authTokens).where(eq(authTokens.tokenHash, hashToken(token)));
}
