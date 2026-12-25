import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { type Case, toCase } from "./cases";
import { intents } from "./dataset";
import { awaiting, grade, type Order, type ToolCall, type Turn } from "./grade";
import { HINGLISH } from "./hinglish";
import { type Result, summarise, toMarkdown } from "./report";

/**
 * Sends the sample requests through the deployed app exactly as a user would, over HTTP.
 *   npm run eval -- --ids 1,4,5 --name smoke
 * With --hinglish the user speaks Hinglish, for the intents that have a script.
 * With --regrade it judges the saved conversations again, and only repeats the given ids.
 */
const { values: options } = parseArgs({
  options: {
    ids: { type: "string" },
    name: { type: "string", default: "latest" },
    hinglish: { type: "boolean", default: false },
    regrade: { type: "boolean", default: false },
    url: { type: "string", default: "http://localhost:3000" },
  },
});
const url = options.url.replace(/\/$/, "");

const MAX_TURNS = 6;
/** Keeps us near 15 model calls a minute, the free limit. */
const MS_PER_STEP = 4_000;
const ATTEMPTS = 3;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class ModelsDown extends Error {}

async function call(token: string | null, path: string, body?: unknown) {
  const response = await fetch(url + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response;
}

type Chunk = {
  type: string;
  toolCallId: string;
  toolName: string;
  input: unknown;
  output: Record<string, unknown>;
  delta: string;
  errorText: string;
  messageMetadata?: Omit<Turn, "user" | "reply" | "tools" | "cart" | "orders"> & { steps: number };
};

/** Says one thing to Genie, then reads the cart and orders back from the server. */
async function say(token: string, user: string): Promise<Turn> {
  const started = performance.now();
  const response = await call(token, "/api/chat", { message: user });
  const calls = new Map<string, ToolCall>();
  let reply = "";
  let meta: Chunk["messageMetadata"];
  for (const line of (await response.text()).split("\n")) {
    if (!line.startsWith("data: {")) continue;
    const chunk = JSON.parse(line.slice(6)) as Chunk;
    if (chunk.type === "error") throw new ModelsDown(chunk.errorText);
    if (chunk.type === "text-delta") reply += chunk.delta;
    if (chunk.type === "tool-input-available") {
      calls.set(chunk.toolCallId, { name: chunk.toolName, input: chunk.input, output: {} });
    }
    if (chunk.type === "tool-output-available") calls.get(chunk.toolCallId)!.output = chunk.output;
    meta = chunk.messageMetadata ?? meta;
  }
  if (!meta) throw new ModelsDown("The reply ended early.");
  const ms = Math.round(performance.now() - started);
  const [cart, orders] = await Promise.all([
    call(token, "/api/cart").then((r) => r.json()) as Promise<{ items: Turn["cart"] }>,
    call(token, "/api/orders").then((r) => r.json()) as Promise<{ orders: Order[] }>,
  ]);
  await wait(Math.max(0, meta.steps * MS_PER_STEP - ms));
  const { models, inputTokens, outputTokens } = meta;
  const tools = [...calls.values()];
  return {
    user,
    reply,
    tools,
    cart: cart.items,
    orders: orders.orders,
    models,
    inputTokens,
    outputTokens,
    ms,
  };
}

/** The scripted user: says yes to a fitting preview, and otherwise gives one prepared answer. */
function nextMessage(test: Case, turns: Turn[]): string | null {
  const { intent, answer, accept } = test;
  const last = turns.at(-1);
  if (!last) return intent.text;
  if (last.orders.length > 0 || turns.length >= MAX_TURNS) return null;
  const total = awaiting(last);
  const limit = intent.expect.max_total ?? Infinity;
  if (total !== null) return total <= limit ? test.yes : test.tooMuch;
  const said = turns.map(({ user }) => user);
  if (!said.includes(answer)) return answer;
  // Someone who turned the offer down is done. Anyone else takes what is offered instead.
  return limit < Infinity || said.includes(accept) ? null : accept;
}

async function runCase(test: Case): Promise<Result> {
  let error = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const turns: Turn[] = [];
    try {
      const { token } = (await (
        await call(null, "/api/eval/token", test.intent.profile)
      ).json()) as { token: string };
      for (let text = nextMessage(test, turns); text; text = nextMessage(test, turns)) {
        turns.push(await say(token, text));
      }
      return { test, turns, ...grade(test, turns) };
    } catch (failure) {
      // An outage says nothing about Genie's judgement, so start this request again.
      error = failure instanceof Error ? failure.message : String(failure);
      console.log(`  attempt ${attempt} stopped: ${error}`);
      if (attempt < ATTEMPTS) await wait(60_000);
    }
  }
  return { test, turns: [], success: false, failed: ["Couldn't be run"], violations: [], error };
}

async function main() {
  const ids = options.ids?.split(",").map(Number);
  const file = `evals/results/${options.name}`;
  const saved = options.regrade
    ? (JSON.parse(readFileSync(`${file}.json`, "utf8")) as { url: string; results: Result[] })
    : null;
  const old = new Map(saved?.results.map(({ test, turns }) => [test.intent.id, turns]));
  const tests = intents
    .filter(({ id }) => old.has(id) || (ids ? ids.includes(id) : !saved))
    .filter(({ id }) => !options.hinglish || HINGLISH[id])
    .map((intent) => toCase(intent, options.hinglish ? HINGLISH[intent.id] : undefined));
  const date = new Date().toISOString().slice(0, 10);
  const results: Result[] = [];
  mkdirSync("evals/results", { recursive: true });
  for (const test of tests) {
    const turns = ids?.includes(test.intent.id) ? undefined : old.get(test.intent.id);
    const result = turns?.length ? { test, turns, ...grade(test, turns) } : await runCase(test);
    results.push(result);
    const why = [...result.violations.map((v) => `VIOLATION ${v}`), ...result.failed].join("; ");
    console.log(`${result.success ? "pass" : "FAIL"} ${test.intent.id} ${test.intent.text} ${why}`);
    // Saved after every request, so a stopped run still leaves its results.
    writeFileSync(`${file}.md`, toMarkdown(results, { date, url }));
    writeFileSync(`${file}.json`, `${JSON.stringify({ date, url, results }, null, 1)}\n`);
  }
  console.log(summarise(results));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
