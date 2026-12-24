export type ErrorCode =
  "INVALID_INPUT" | "UNAUTHENTICATED" | "EMAIL_TAKEN" | "RATE_LIMITED" | "NOT_FOUND";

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
