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
  | "NOT_CANCELLABLE";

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
