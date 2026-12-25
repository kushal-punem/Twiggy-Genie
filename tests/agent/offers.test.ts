import type { UIMessage } from "ai";
import { afterAll, describe, expect, it, vi } from "vitest";
import { chat } from "@/agent/genie";
import { lastOffers } from "@/agent/offers";
import { getDb } from "@/db/client";
import { newUser } from "../db/users";
import { scripted } from "./scripted";

const dish = (id: string, name: string) => ({ id, name, price: 200 });
const place = (id: string, name: string, ...dishes: object[]) => ({ id, name, dishes });
const said = (text: string, type?: string, output?: object) =>
  ({
    id: crypto.randomUUID(),
    role: "assistant",
    parts: [
      ...(type ? [{ type, toolCallId: "c", state: "output-available", input: {}, output }] : []),
      { type: "text", text },
    ],
  }) as UIMessage;

const search = {
  restaurants: [],
  alternatives: [
    place("R075", "Coastal Corner 75", dish("D1865", "Schezwan Fried Rice (Combo)")),
    place("R035", "Royal Point 35", dish("D0800", "Schezwan Fried Rice")),
    place(
      "R003",
      "Royal Point 3",
      dish("D0099", "Hakka Noodles"),
      dish("D0063", "Schezwan Fried Rice (Combo)"),
    ),
  ],
};
const ids = (history: UIMessage[]) =>
  lastOffers(history).map(({ id, dishes }) => [id, ...dishes.map((d) => d.id)]);

describe("lastOffers", () => {
  it("finds the restaurant and dish that were offered, not a namesake", () => {
    const reply = said(
      "Try Schezwan Fried Rice from Royal Point 3?",
      "tool-search_restaurants",
      search,
    );
    expect(ids([reply])).toEqual([["R003", "D0063"]]);
  });

  it("keeps the order of the reply, and remembers earlier results", () => {
    const history = [
      said("Hm.", "tool-search_restaurants", search),
      said("Royal Point 35 or Coastal Corner 75?"),
    ];
    expect(ids(history)).toEqual([
      ["R035", "D0800"],
      ["R075", "D1865"],
    ]);
  });

  it("finds the dish when the reply names no restaurant", () => {
    const results = {
      restaurants: [
        place("R018", "Masala Junction 18", dish("D1", "Masala Dosa"), dish("D2", "Rogan Josh")),
        place("R020", "Curry Co 20", dish("D3", "Chettinad Chicken (Large)")),
      ],
    };
    const reply = said("Chettinad Chicken ya Rogan Josh?", "tool-search_restaurants", results);
    expect(ids([reply])).toEqual([
      ["R020", "D3"],
      ["R018", "D2"],
    ]);
  });

  it("keeps to the size that was offered", () => {
    const sizes = (prefix: string) => [
      dish(`${prefix}1`, "Schezwan Fried Rice (Combo)"),
      dish(`${prefix}2`, "Schezwan Fried Rice (Regular)"),
      dish(`${prefix}3`, "Schezwan Fried Rice"),
    ];
    const results = {
      restaurants: [
        place("R075", "Coastal Corner 75", dish("C1", "Schezwan Fried Rice (Combo)")),
        place("R003", "Royal Point 3", ...sizes("D")),
      ],
    };
    const offer = (text: string) => ids([said(text, "tool-search_restaurants", results)]);
    expect(offer("Royal Point 3 se Schezwan Fried Rice (Regular)?")).toEqual([["R003", "D2"]]);
    expect(offer("Schezwan Fried Rice from Royal Point 3?")).toEqual([["R003", "D3"]]);
    expect(offer("Schezwan Fried Rice (Regular)?")).toEqual([["R003", "D2"]]);
  });

  it("never lists a menu dish that is unsafe for the user", () => {
    const dishes = [
      { ...dish("D1", "Egg Roll"), allowed: false },
      { ...dish("D2", "Veg Roll"), allowed: true },
    ];
    const menu = { restaurant: { id: "R1", name: "Roll Hub 1" }, dishes };
    expect(ids([said("Egg Roll from Roll Hub 1?", "tool-get_menu", menu)])).toEqual([["R1", "D2"]]);
  });

  it("is empty when no restaurant was named or the last message is the user's", () => {
    expect(ids([said("Some South Indian?", "tool-search_restaurants", search)])).toEqual([]);
    const user = { id: "u", role: "user", parts: [{ type: "text", text: "hi" }] } as UIMessage;
    expect(ids([said("Royal Point 3?", "tool-search_restaurants", search), user])).toEqual([]);
  });
});

describe("a reply to an offer", () => {
  const db = getDb();
  afterAll(() => db.$client.end());

  it("tells the model the ids of what it offered", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const user = await newUser(db);
    const menu = [{ tool: "get_menu", input: { restaurant_id: "R001" } }];
    const first = scripted(menu, "One moment.");
    const response = await (await chat(db, user, "menu?", [first])).text();
    const name = response.match(/"restaurant":\{"id":"R001","name":"([^"]+)"/)![1];
    await (await chat(db, user, "and?", [scripted(`Something from ${name}?`)])).text();

    const model = scripted("Ok.");
    await (await chat(db, user, "the first one", [model])).text();
    const [system] = model.doStreamCalls[0].prompt;
    expect(system.content).toMatch(new RegExp(`1\\. ${name} \\(R001\\): .+ D\\d{4} `));
  });
});
