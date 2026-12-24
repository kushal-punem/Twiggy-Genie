import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_DAYS } from "../auth/tokens";
import { DomainError, type ErrorCode } from "../domain/errors";

const STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  RATE_LIMITED: 429,
  DIET_CONFLICT: 422,
  ALLERGEN_CONFLICT: 422,
  ALLERGEN_UNVERIFIABLE: 422,
  RESTAURANT_CLOSED: 409,
  OUT_OF_DELIVERY_AREA: 409,
  CART_RESTAURANT_CONFLICT: 409,
  CART_CHANGED: 409,
  CONFIRMATION_INVALID: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_USED: 409,
  NOT_CANCELLABLE: 409,
};

const SESSION_COOKIE = "twiggy_session";

/** Turns errors into structured JSON. Unexpected ones are logged and never shown. */
export function route(handle: (request: NextRequest) => Promise<Response>) {
  return async (request: NextRequest): Promise<Response> => {
    try {
      return await handle(request);
    } catch (error) {
      if (error instanceof DomainError) {
        const { code, message, nextStep, orderId } = error;
        return NextResponse.json(
          { error: { code, message, next_step: nextStep, order_id: orderId } },
          { status: STATUS[code] },
        );
      }
      const requestId = crypto.randomUUID();
      console.error(`Request ${requestId} failed:`, error);
      return NextResponse.json(
        {
          error: {
            code: "INTERNAL",
            message: "Something went wrong on our side.",
            next_step: `Try again. If it keeps failing, quote request ${requestId}.`,
          },
        },
        { status: 500 },
      );
    }
  };
}

export async function readJson<T extends z.ZodType>(
  request: NextRequest,
  schema: T,
): Promise<z.output<T>> {
  const body: unknown = await request.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) =>
    issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
  );
  throw new DomainError(
    "INVALID_INPUT",
    body === undefined ? "The request body must be valid JSON." : problems.join(" "),
    "Correct the input and try again.",
  );
}

/** A bearer token if one was sent, otherwise the browser's session cookie. */
export function readToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  if (header !== null) return /^Bearer +(\S+)$/i.exec(header)?.[1] ?? null;
  return request.cookies.get(SESSION_COOKIE)?.value ?? null;
}

export function setSession(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Other sites can't send this cookie with a POST, which stops forged requests.
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return response;
}

export function clearSession(response: NextResponse) {
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

/** Vercel sets this header itself, so a caller can't fake it there. */
export function clientIp(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
