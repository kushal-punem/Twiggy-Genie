import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";

// Each route has its own params type, so the test helper can't name one.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (request: NextRequest, context: { params: Promise<any> }) => Promise<Response>;
type Options = {
  body?: unknown;
  token?: string;
  cookie?: string;
  ip?: string;
  raw?: string;
  params?: Record<string, string>;
  query?: string;
};

/** Calls a route handler directly. Each call comes from a new IP unless one is given. */
export async function call(handler: Handler, method: string, options: Options = {}) {
  const headers = new Headers({ "x-forwarded-for": options.ip ?? randomUUID() });
  if (options.token !== undefined) headers.set("authorization", `Bearer ${options.token}`);
  if (options.cookie !== undefined) headers.set("cookie", `twiggy_session=${options.cookie}`);
  const body =
    options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const url = `http://test.local/?${options.query ?? ""}`;
  const response = await handler(new NextRequest(url, { method, headers, body }), {
    params: Promise.resolve(options.params ?? {}),
  });
  const setCookie = response.headers.get("set-cookie") ?? "";
  return {
    status: response.status,
    json: await response.json(),
    setCookie,
    session: /twiggy_session=([^;]+)/.exec(setCookie)?.[1],
  };
}

export const newEmail = () => `${randomUUID()}@example.com`;

export const signUpBody = (email = newEmail()) => ({
  email,
  password: "correct horse battery",
  diet: "veg",
  allergens: ["milk"],
  city: "Pune",
  address: "12 Test Road",
  budget: 500,
});
