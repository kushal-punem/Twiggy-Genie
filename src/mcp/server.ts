import {
  createMcpHandler,
  McpServer,
  type StandardSchemaWithJSON,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { type Db, getDb } from "../db/client";
import { addToCart, addToCartInput, viewCart } from "../domain/cart";
import { getMenu, menuInput, searchInput, searchRestaurants } from "../domain/catalog";
import { describeError, parseInput } from "../domain/errors";
import {
  cancelOrder,
  orderInput,
  placeOrder,
  placeOrderInput,
  previewOrder,
  trackOrder,
} from "../domain/orders";
import { outputs } from "./schemas";

const INSTRUCTIONS = `Twiggy delivers food in 6 Indian cities. The user's city, address, diet, allergies and food budget come from their saved profile, so don't ask for them.

To order: search_restaurants or get_menu, then add_to_cart, then preview_order. Show the user the summary and wait for a clear yes before calling place_order. Never confirm on the user's behalf.

Dishes that break the user's diet or allergies are always refused and can't be overridden. Offer another dish. Only mention dishes, prices and times that a tool returned.`;

const noInput = z.strictObject({});

type Tool<In extends z.ZodObject> = {
  title: string;
  description: string;
  input: In;
  output: z.ZodObject;
  annotations: ToolAnnotations;
  run: (db: Db, userId: string, input: z.output<In>) => Promise<object>;
};

const tool = <In extends z.ZodObject>(definition: Tool<In>) => definition;

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, openWorldHint: false };

const TOOLS = {
  search_restaurants: tool({
    title: "Search restaurants",
    description:
      "Find dishes from open restaurants in the user's city. Every result already fits their diet and allergies. If nothing matches, it says which filter is in the way and offers the nearest safe dishes.",
    input: searchInput,
    output: outputs.search,
    annotations: READ,
    run: searchRestaurants,
  }),
  get_menu: tool({
    title: "Get menu",
    description:
      "Show a restaurant's full menu. Each dish says whether this user may order it, and why not.",
    input: menuInput,
    output: outputs.menu,
    annotations: READ,
    run: getMenu,
  }),
  add_to_cart: tool({
    title: "Add to cart",
    description:
      'Add a dish to the cart by its id. To change a quantity ("make it two"), use mode "set". To remove a dish, use mode "set" with quantity 0. A cart holds dishes from one restaurant.',
    input: addToCartInput,
    output: outputs.cart,
    annotations: { ...WRITE, destructiveHint: false, idempotentHint: false },
    run: addToCart,
  }),
  view_cart: tool({
    title: "View cart",
    description: "Show the cart: dishes, total, delivery time and any warnings.",
    input: noInput,
    output: outputs.cart,
    annotations: READ,
    run: viewCart,
  }),
  preview_order: tool({
    title: "Preview order",
    description:
      "Check the cart and get a confirmation_id for place_order, valid for 10 minutes. Orders nothing. Show the user the dishes, total, address and delivery time, then wait for their yes. Any change to the cart or profile needs a new preview.",
    input: noInput,
    output: outputs.preview,
    annotations: { ...WRITE, destructiveHint: false, idempotentHint: false },
    run: previewOrder,
  }),
  place_order: tool({
    title: "Place order",
    description:
      "Place a real order. Call this only after the user has seen the preview and said yes. Above ₹2,000 or the user's budget it orders nothing at first: it returns a question and a new confirmation_id, to use only if the user says yes again.",
    input: placeOrderInput,
    output: outputs.place,
    // Clients that ask before consequential actions should ask here.
    annotations: { ...WRITE, destructiveHint: true, idempotentHint: true },
    run: placeOrder,
  }),
  track_order: tool({
    title: "Track order",
    description: "Show an order's status, timeline and remaining delivery time.",
    input: orderInput,
    output: outputs.order,
    annotations: READ,
    run: trackOrder,
  }),
  cancel_order: tool({
    title: "Cancel order",
    description:
      "Cancel an order. Works only until the restaurant starts preparing it. Ask the user first.",
    input: orderInput,
    output: outputs.order,
    annotations: { ...WRITE, destructiveHint: true, idempotentHint: false },
    run: cancelOrder,
  }),
};

/** Shows the schema to clients but leaves the checking to us, so errors keep our own format. */
function advertiseOnly(schema: z.ZodObject): StandardSchemaWithJSON {
  return {
    "~standard": { ...schema["~standard"], validate: (value: unknown) => ({ value }) },
  } as StandardSchemaWithJSON;
}

/**
 * Models often add a field that doesn't exist or send null for "not given". Failing the call
 * would help nobody, and ignoring it silently could mislead, so unknown fields are reported.
 */
export function tidyInput(schema: z.ZodObject, raw: unknown) {
  if (raw === undefined || raw === null) return { known: {}, ignored: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) return { known: raw, ignored: [] };
  const given = Object.entries(raw).filter(([, value]) => value !== null && value !== "");
  const isKnown = ([name]: [string, unknown]) => Object.hasOwn(schema.shape, name);
  return {
    known: Object.fromEntries(given.filter(isKnown)),
    ignored: given.filter((entry) => !isKnown(entry)).map(([name]) => name),
  };
}

function register<In extends z.ZodObject>(
  server: McpServer,
  name: string,
  definition: Tool<In>,
  db: Db,
  userId: string,
) {
  const { title, description, input, output, annotations, run } = definition;
  const config = {
    title,
    description,
    annotations,
    inputSchema: advertiseOnly(input),
    outputSchema: output.extend({
      ignored_inputs: z.array(z.string()).optional().describe("Inputs this tool doesn't have"),
    }),
  };
  server.registerTool(name, config, async (raw) => {
    const started = performance.now();
    const log = (outcome: string) =>
      console.log(
        JSON.stringify({
          event: "tool_call",
          tool: name,
          outcome,
          ms: Math.round(performance.now() - started),
        }),
      );
    try {
      const { known, ignored } = tidyInput(input, raw);
      const result = await run(db, userId, parseInput(input, known));
      const structuredContent = {
        ...result,
        ...(ignored.length > 0 && { ignored_inputs: ignored }),
      };
      log("ok");
      return {
        content: [{ type: "text" as const, text: JSON.stringify(structuredContent) }],
        structuredContent,
      };
    } catch (error) {
      const details = describeError(error);
      log(details.code);
      return {
        content: [{ type: "text" as const, text: JSON.stringify({ error: details }) }],
        isError: true,
      };
    }
  });
}

/** Every request gets a new server for one user, so no state is shared between users. */
function buildServer(userId: string) {
  const server = new McpServer(
    { name: "twiggy", title: "Twiggy", version: "1.0.0" },
    // The tools never change while running, so clients needn't hold a stream open to hear of it.
    { instructions: INSTRUCTIONS, capabilities: { tools: { listChanged: false } } },
  );
  const db = getDb();
  for (const [name, definition] of Object.entries(TOOLS)) {
    register(server, name, definition as unknown as Tool<z.ZodObject>, db, userId);
  }
  return server;
}

const handler = createMcpHandler(({ authInfo }) => {
  if (!authInfo) throw new Error("The MCP handler was called without a user.");
  return buildServer(authInfo.clientId);
});

/** Serves both 2025-era and 2026 clients. The caller must have checked the token already. */
export function serveMcp(request: Request, token: string, userId: string) {
  return handler.fetch(request, { authInfo: { token, clientId: userId, scopes: [] } });
}
