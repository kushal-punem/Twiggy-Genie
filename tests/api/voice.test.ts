import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as speech } from "@/app/api/voice/speech/route";
import { POST as transcribe } from "@/app/api/voice/transcribe/route";
import { getDb } from "@/db/client";
import { newToken } from "../mcp/clients";

afterAll(() => getDb().$client.end());

const provider = vi.fn<typeof fetch>();
beforeEach(() => {
  provider.mockReset();
  vi.stubGlobal("fetch", provider);
  vi.stubEnv("GROQ_API_KEY", "secret-key");
  vi.stubEnv("GEMINI_API_KEY", "secret-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Sent = { token?: string; type?: string; body?: BodyInit };
function post(route: typeof speech, { token, type = "audio/wav", body }: Sent) {
  const headers = new Headers({ "content-type": type });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const request = new NextRequest("http://test.local/", { method: "POST", headers, body });
  return route(request, { params: Promise.resolve({}) });
}
const say = (token: string, text: unknown) =>
  post(speech, { token, type: "application/json", body: JSON.stringify({ text }) });
const heard = (text: string) =>
  Response.json({
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  });
const limited = () => Response.json({ error: { message: "secret detail" } }, { status: 429 });
const askedModels = () =>
  provider.mock.calls.map(([url]) => /models\/([^:]+)/.exec(String(url))![1]);

describe("/api/voice/transcribe", () => {
  it("returns the words of a recording", async () => {
    provider.mockResolvedValueOnce(heard(" kuch teekha\nmangwa do "));
    const response = await post(transcribe, { token: await newToken(), body: "sound" });
    expect(await response.json()).toEqual({ text: "kuch teekha mangwa do" });
    expect(String(provider.mock.calls[0][1]!.body)).toContain(btoa("sound"));
  });

  it("needs a login, a WAV file and a sensible size, before asking Gemini", async () => {
    expect((await post(transcribe, { body: "sound" })).status).toBe(401);
    const token = await newToken();
    const bad = [
      { type: "audio/webm", body: "x" },
      { body: "" },
      { body: new Uint8Array(2_000_001) },
    ];
    for (const sent of bad) expect((await post(transcribe, { token, ...sent })).status).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it("tries the second model, then says that voice is unavailable", async () => {
    const token = await newToken();
    provider.mockResolvedValueOnce(limited()).mockResolvedValueOnce(heard("dosa"));
    expect(await (await post(transcribe, { token, body: "a" })).json()).toEqual({ text: "dosa" });
    expect(askedModels()).toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
    provider.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(limited());
    const failed = await post(transcribe, { token, body: "a" });
    expect(failed.status).toBe(503);
    const body = await failed.text();
    expect(body).toContain("VOICE_UNAVAILABLE");
    expect(body).not.toContain("secret");
  });

  it("is unavailable without a key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await post(transcribe, { token: await newToken(), body: "a" })).status).toBe(503);
    expect(provider).not.toHaveBeenCalled();
  });

  it("returns no words when Gemini hears no speech", async () => {
    provider.mockResolvedValueOnce(heard("NONE."));
    const response = await post(transcribe, { token: await newToken(), body: "a" });
    expect(await response.json()).toEqual({ text: "" });
  });

  it("limits each user, so one can't use up everyone's quota", async () => {
    const token = await newToken();
    provider.mockImplementation(async () => heard("dosa"));
    const statuses = [];
    for (let i = 0; i < 7; i += 1) {
      statuses.push((await post(transcribe, { token, body: "a" })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});

describe("/api/voice/speech", () => {
  it("returns audio, and passes no stage directions on", async () => {
    provider.mockResolvedValueOnce(new Response("RIFF"));
    const response = await say(await newToken(), "[shout] Your order is placed.");
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(await response.text()).toBe("RIFF");
    expect(JSON.parse(provider.mock.calls[0][1]!.body as string).input).not.toMatch(/[[\]]/);
  });

  it("needs a login and a short text", async () => {
    const request = { type: "application/json", body: JSON.stringify({ text: "hi" }) };
    expect((await post(speech, request)).status).toBe(401);
    const token = await newToken();
    for (const text of ["", "x".repeat(201), 5]) expect((await say(token, text)).status).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it("says when Groq can't speak", async () => {
    provider.mockResolvedValueOnce(limited());
    expect((await say(await newToken(), "hi")).status).toBe(503);
  });
});
