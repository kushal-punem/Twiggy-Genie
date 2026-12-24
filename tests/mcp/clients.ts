import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { Client as Client2025 } from "mcp-client-2025/client/index.js";
import { StreamableHTTPClientTransport as Transport2025 } from "mcp-client-2025/client/streamableHttp.js";
import { NextRequest } from "next/server";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { DELETE, GET, POST } from "@/app/mcp/route";
import { call } from "../api/helpers";

const LIVE_URL = process.env.MCP_TEST_URL;
const HANDLERS = { GET, POST, DELETE };

/** Hands each request straight to our route, so no server has to be running. */
const toRoute = async (url: string | URL | Request, init?: RequestInit) => {
  const request = new NextRequest(url as URL, init as ConstructorParameters<typeof NextRequest>[1]);
  const handler = HANDLERS[request.method as keyof typeof HANDLERS];
  return handler(request, { params: Promise.resolve({}) });
};

const url = new URL("/mcp", LIVE_URL ?? "http://test.local");
const options = (token: string) => ({
  requestInit: { headers: { authorization: `Bearer ${token}` } },
  ...(LIVE_URL ? {} : { fetch: toRoute }),
});
const info = { name: "twiggy-tests", version: "1.0.0" };

/** The three kinds of client in use. We don't know which one the evaluators have. */
export const CONNECT = {
  "2026 client": async (token: string) => {
    const client = new Client(info, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
    await client.connect(new StreamableHTTPClientTransport(url, options(token)));
    return client;
  },
  "2025 client": async (token: string) => {
    const client = new Client(info, { versionNegotiation: { mode: "legacy" } });
    await client.connect(new StreamableHTTPClientTransport(url, options(token)));
    return client;
  },
  "older SDK": async (token: string) => {
    const client = new Client2025(info);
    await client.connect(new Transport2025(url, options(token)));
    return client;
  },
};
export type ClientKind = keyof typeof CONNECT;

export async function newToken(profile = {}): Promise<string> {
  const body = { diet: "nonveg", allergens: [], city: "Bengaluru", ...profile };
  if (LIVE_URL) {
    const response = await fetch(new URL("/api/eval/token", LIVE_URL), {
      method: "POST",
      body: JSON.stringify(body),
    });
    return (await response.json()).token;
  }
  return (await call(evalToken, "POST", { body })).json.token;
}

/** Calls tools as this user. Clients check every result against the tool's output schema. */
export async function connect(kind: ClientKind, token: string) {
  const client = await CONNECT[kind](token);
  // Clients only check results for tools they have seen listed.
  await client.listTools();
  return {
    client,
    async use(name: string, args: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: args });
      const [block] = result.content as { type: string; text: string }[];
      const text = JSON.parse(block.text);
      if (!result.isError) return { data: text, structured: result.structuredContent, error: null };
      return { data: null, structured: result.structuredContent, error: text.error };
    },
  };
}
