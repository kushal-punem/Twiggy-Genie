import type { getProfile } from "@/domain/accounts";
import type { viewCart } from "@/domain/cart";
import type { listOrders } from "@/domain/orders";

export type Profile = Awaited<ReturnType<typeof getProfile>>;
export type Cart = Awaited<ReturnType<typeof viewCart>>;
export type Order = Awaited<ReturnType<typeof listOrders>>["orders"][number];

const OFFLINE = "Can't reach Twiggy. Check your connection and try again.";
const UNKNOWN = "Something went wrong. Please try again.";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The plain message in one of our API's error bodies. */
function errorMessage(body: string) {
  try {
    const { error } = JSON.parse(body) as { error?: { message?: string } };
    return error?.message ?? UNKNOWN;
  } catch {
    return UNKNOWN;
  }
}

/** Calls our own API. The browser adds the session cookie, which scripts can't read. */
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(OFFLINE, 0);
  }
  if (!response.ok) throw new ApiError(errorMessage(await response.text()), response.status);
  return (await response.json()) as T;
}

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : UNKNOWN);

/** The chat library puts a refused request's whole body in the message, so unwrap it. */
export function chatErrorMessage({ message }: Error) {
  if (message.startsWith("{")) return errorMessage(message);
  return /fetch|network/i.test(message) ? OFFLINE : message || UNKNOWN;
}
