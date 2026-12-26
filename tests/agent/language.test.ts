import { afterAll, describe, expect, it, vi } from "vitest";
import { chat, loadChat } from "@/agent/genie";
import { replyLanguage } from "@/agent/language";
import { getDb } from "@/db/client";
import { HINGLISH } from "../../evals/hinglish";
import { dishes, intents, restaurants } from "../../evals/dataset";
import { newUser } from "../db/users";
import { scripted } from "./scripted";

describe("replyLanguage", () => {
  it("reads every sample intent, dish and restaurant name as English", () => {
    const names = [...dishes.values(), ...restaurants.values()].map(({ name }) => name);
    for (const text of [...intents.map((intent) => intent.text), ...names]) {
      expect([text, replyLanguage([text])]).toEqual([text, "English"]);
    }
  });

  it("reads every scripted Hinglish line as Hinglish", () => {
    const lines = Object.values(HINGLISH).flatMap(({ text, yes, accept, answer, tooMuch }) => [
      text,
      yes,
      accept,
      answer ?? text,
      tooMuch ?? text,
    ]);
    for (const line of lines) expect([line, replyLanguage([line])]).toEqual([line, "Hinglish"]);
  });

  it.each([
    [["दो लोगों के लिए चिकन बिरयानी"], "Hindi"],
    [["halka sa jain lunch"], "Hinglish"],
    [["kuch teekha mangwa do", "Yes"], "Hinglish"],
    [["kuch teekha mangwa do", "egg fried rice"], "Hinglish"],
    [["kuch teekha mangwa do", "Something mild for me instead"], "English"],
    [["order something spicy please", "ok"], "English"],
    [["Can you do the main course to go?"], "English"],
    [["👍"], "English"],
    [[], "English"],
  ])("reads %j as %s", (messages, expected) => {
    expect(replyLanguage(messages)).toBe(expected);
  });
});

describe("the prompt", () => {
  const db = getDb();
  afterAll(() => db.$client.end());

  it("ends with the language to use, and a bare yes keeps it", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const user = await newUser(db);
    const lastLine = async (text: string) => {
      const model = scripted("Ok.");
      await (await chat(db, user, text, [model])).text();
      return (model.doStreamCalls[0].prompt[0].content as string).split("\n").at(-1);
    };
    expect(await lastLine("something spicy under 300")).toMatch(
      /^Write your whole reply in English/,
    );
    expect(await lastLine("kuch teekha do")).toMatch(/^Write your whole reply in Hinglish/);
    expect(await lastLine("Yes")).toMatch(/^Write your whole reply in Hinglish/);
  });

  it("puts the language beside the newest words, and never saves that note", async () => {
    const user = await newUser(db);
    await (await chat(db, user, "kuch teekha do", [scripted("Zaroor!")])).text();
    const model = scripted("Sure.");
    await (await chat(db, user, "I need dessert under 115.", [model])).text();
    const sent = model.doStreamCalls[0].prompt.filter(({ role }) => role === "user");
    expect(JSON.stringify(sent.at(-1))).toMatch(/under 115.+whole reply in English/);
    expect(JSON.stringify(sent.at(0))).not.toContain("Note from the app");
    expect(JSON.stringify(await loadChat(db, user))).not.toContain("Note from the app");
  });
});
