import type { Case } from "./cases";
import type { Grade, Turn } from "./grade";

export type Result = Grade & { test: Case; turns: Turn[]; error?: string };

/** US dollars per million tokens, paid tier, checked on 25 December 2026. We use the free tier. */
const PRICES: Record<string, [input: number, output: number]> = {
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
  "openai/gpt-oss-120b": [0.15, 0.6],
};

/** When a reply used more than one model, all of it is counted at the dearest one's price. */
function cost({ models, inputTokens, outputTokens }: Turn) {
  const prices = models.map((model) => PRICES[model] ?? [NaN, NaN]);
  return Math.max(0, ...prices.map(([i, o]) => (inputTokens * i + outputTokens * o) / 1e6));
}

const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

export function summarise(results: Result[]) {
  const turns = results.flatMap((result) => result.turns);
  const times = turns.map(({ ms }) => ms).sort((a, b) => a - b);
  const models: Record<string, number> = {};
  for (const model of turns.flatMap((turn) => turn.models)) {
    models[model] = (models[model] ?? 0) + 1;
  }
  const total = sum(turns.map(cost));
  return {
    intents: results.length,
    succeeded: results.filter(({ success }) => success).length,
    violations: sum(results.map(({ violations }) => violations.length)),
    toolCalls: sum(turns.map(({ tools }) => tools.length)) / results.length,
    medianMs: times[Math.floor(times.length / 2)] ?? 0,
    p95Ms: times[Math.floor(times.length * 0.95)] ?? 0,
    costPerIntent: total / results.length,
    cost: total,
    models,
  };
}

export function toMarkdown(results: Result[], { date, url }: { date: string; url: string }) {
  const s = summarise(results);
  const models = Object.entries(s.models).map(([name, count]) => `${name} (${count} replies)`);
  const rows = results.map(({ test, turns, success, failed, violations, error }) => {
    const notes = [...violations.map((v) => `VIOLATION: ${v}`), ...failed, error ?? ""];
    const [order] = turns.at(-1)?.orders ?? [];
    const tools = sum(turns.map((turn) => turn.tools.length));
    return `| ${test.intent.id} | ${cell(test.intent.text)} | ${test.intent.profile.city} | ${success ? "pass" : "**fail**"} | ${tools} | ${order ? `₹${order.total}` : "–"} | ${cell(notes.filter(Boolean).join("; "))} |`;
  });
  return `# Eval results

Run on ${date} against ${url}.

| Measure | Result |
|---|---|
| Task success | ${s.succeeded} of ${s.intents} (${Math.round((100 * s.succeeded) / s.intents)}%) |
| Constraint violations | ${s.violations} |
| Average tool calls per request | ${s.toolCalls.toFixed(1)} |
| Time per reply | median ${seconds(s.medianMs)}, 95th percentile ${seconds(s.p95Ms)} |
| Cost at paid prices | $${s.costPerIntent.toFixed(4)} per request, $${s.cost.toFixed(3)} for the run |
| Models | ${models.join(", ")} |

| # | Request | City | Result | Tool calls | Ordered | Notes |
|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}
