import type { DishBlock } from "./guardrails";

export type ErrorCode =
  | DishBlock["code"]
  | "INVALID_INPUT"
  | "UNAUTHENTICATED"
  | "EMAIL_TAKEN"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "RESTAURANT_CLOSED"
  | "CART_RESTAURANT_CONFLICT";

/** An expected failure that is safe to show the user, with what to do next. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly nextStep: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
