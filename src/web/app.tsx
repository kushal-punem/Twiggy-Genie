"use client";

import { useCallback, useEffect, useState } from "react";
import type { GenieMessage } from "@/agent/genie";
import { api, ApiError, messageOf, type Profile } from "./api";
import { Auth } from "./auth";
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

  if (session.state === "ready") {
    return (
      <Workspace
        initialProfile={session.profile}
        initialMessages={session.messages}
        onLoggedOut={loggedOut}
      />
    );
  }
  if (session.state === "logged-out") return <Auth onDone={load} />;
  return (
    <main className="grid flex-1 content-center justify-items-center gap-3 p-6 text-center">
      <h1 className="text-headline">Twiggy Genie</h1>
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
