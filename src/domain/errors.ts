import type { z } from "zod";
import type { DishBlock } from "./guardrails";

export type ErrorCode =
  | DishBlock["code"]
  | "INVALID_INPUT"
  | "UNAUTHENTICATED"
  | "EMAIL_TAKEN"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "RESTAURANT_CLOSED"
  | "OUT_OF_DELIVERY_AREA"
  | "CART_RESTAURANT_CONFLICT"
  | "CART_CHANGED"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "NOT_CANCELLABLE"
  | "VOICE_UNAVAILABLE";

/** An expected failure that is safe to show the user, with what to do next. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly nextStep: string,
    readonly orderId?: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) =>
    issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
  );
  throw new DomainError("INVALID_INPUT", problems.join(" "), "Correct the input and try again.");
}

/** What a caller may see about an error. Unexpected ones are logged and never shown. */
export function describeError(error: unknown) {
  if (error instanceof DomainError) {
    const { code, message, nextStep, orderId } = error;
    return { code, message, next_step: nextStep, ...(orderId && { order_id: orderId }) };
  }
  const requestId = crypto.randomUUID();
  console.error(`Request ${requestId} failed:`, error);
  return {
    code: "INTERNAL" as const,
    message: "Something went wrong on our side.",
    next_step: `Try again. If it keeps failing, quote request ${requestId}.`,
  };
}
