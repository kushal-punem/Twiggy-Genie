"use client";

import { useCallback, useEffect, useState } from "react";
import type { GenieMessage } from "@/agent/genie";
import { api, ApiError, messageOf, type Profile } from "./api";
import { changeUser } from "./change-user";
import { LogoMark } from "./logo";
import { Workspace } from "./workspace";

type Session =
  | { state: "loading" | "logged-out" }
  | { state: "failed"; message: string }
  | { state: "ready"; profile: Profile; messages: GenieMessage[] };

async function loadSession(): Promise<Session> {
  try {
    const [profile, { messages }] = await Promise.all([
      api<Profile>("/api/profile"),
      api<{ messages: GenieMessage[] }>("/api/chat"),
    ]);
    return { state: "ready", profile, messages };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { state: "logged-out" };
    return { state: "failed", message: messageOf(error) };
  }
}

export function App() {
  const [session, setSession] = useState<Session>({ state: "loading" });
  const load = useCallback(async () => setSession(await loadSession()), []);
  const loggedOut = useCallback(() => setSession({ state: "logged-out" }), []);
  useEffect(() => {
    void loadSession().then(setSession);
  }, []);
  useEffect(() => {
    if (session.state === "logged-out") changeUser("/login");
  }, [session.state]);

  if (session.state === "ready") {
    return (
      <Workspace
        initialProfile={session.profile}
        initialMessages={session.messages}
        onLoggedOut={loggedOut}
      />
    );
  }
  return (
    <main className="grid flex-1 content-center justify-items-center gap-3 p-6 text-center">
      <LogoMark className="size-14 justify-self-center" />
      <h1 className="text-headline font-semibold">Twiggy Genie</h1>
      {session.state === "failed" ? (
        <>
          <p role="alert">{session.message}</p>
          <button className="button-filled" onClick={load}>
            Try again
          </button>
        </>
      ) : (
        <p role="status" className="text-muted">
          Loading…
        </p>
      )}
    </main>
  );
}
