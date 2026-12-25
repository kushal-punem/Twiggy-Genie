import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { jsonSchema, tool, type ToolSet } from "ai";
import { serveMcp } from "../mcp/server";

type Json = Record<string, unknown>;

/** Genie is an ordinary client of our MCP server. The calls just don't need the network. */
async function connect(userId: string) {
  const client = new Client(
    { name: "genie", version: "1.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://genie.internal/mcp"), {
      fetch: (url, init) => serveMcp(new Request(url, init), "in-process", userId),
    }),
  );
  return client;
}

/** The same 8 MCP tools outside clients get. place_order takes its id from the gate instead. */
export async function genieTools(userId: string, approvedId: string | null): Promise<ToolSet> {
  const client = await connect(userId);
  const { tools } = await client.listTools();
  let unusedId = approvedId;

  const call = async (name: string, args: Json) => {
    const { content } = await client.callTool({ name, arguments: args });
    return JSON.parse((content as { text: string }[])[0].text) as Json;
  };
  const placeOrder = async () => {
    const confirmation_id = unusedId;
    unusedId = null;
    if (confirmation_id) return call("place_order", { confirmation_id });
    return {
      error: {
        code: "NEEDS_USER_YES",
        message: "The user has not said yes to this order. Nothing was ordered.",
        next_step: "Show the preview and wait for the user's reply.",
      },
    };
  };

  // Models often ask for "add" and "preview" together. Run at once, the preview could miss the dish.
  let queue: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(run: () => Promise<T>): Promise<T> => {
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  };

  return Object.fromEntries(
    tools.map(({ name, description, inputSchema }) => {
      const isPlace = name === "place_order";
      return [
        name,
        tool({
          description: isPlace ? "Place the order the user just said yes to." : description,
          inputSchema: jsonSchema<Json>(
            isPlace ? { type: "object", properties: {} } : (inputSchema as Json),
          ),
          execute: (input) => inOrder(() => (isPlace ? placeOrder() : call(name, input))),
          toModelOutput: ({ output }) => ({
            type: "json",
            value: forModel(name, output as Json) as never,
          }),
        }),
      ];
    }),
  );
}

type MenuDish = Json & { allowed: boolean };

/**
 * What the model sees of a result. The address is private and the confirmation id is not its
 * business. The rest only saves tokens. The web app still gets everything.
 */
export function forModel(name: string, output: Json): Json {
  if (output.error) return output;
  if (name === "get_menu") {
    const dishes = output.dishes as MenuDish[];
    const allowed = dishes.filter((dish) => dish.allowed);
    return {
      restaurant: output.restaurant,
      notice: output.notice,
      hidden_unsafe_dishes: dishes.length - allowed.length,
      dishes: allowed.map(({ id, name, price, spice_level, rating, eta_minutes }) => ({
        id,
        name,
        price,
        spice_level,
        rating,
        eta_minutes,
      })),
    };
  }
  const hidden = ["address", "confirmation_id", "expires_at", "next_step", "timeline"];
  const visible = Object.fromEntries(
    Object.entries(output).filter(([key]) => !hidden.includes(key)),
  );
  if (name === "place_order" && output.order) {
    visible.order = forModel("track_order", output.order as Json);
  }
  return visible;
}
