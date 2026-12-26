"use client";

import { useState } from "react";
import { api, messageOf } from "./api";
import { changeUser } from "./change-user";

/** Opens the chat as a new guest, with nothing to fill in. */
export function DemoButton({ className }: { className: string }) {
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({
    busy: false,
    error: null,
  });
  const start = async () => {
    setState({ busy: true, error: null });
    try {
      await api("/api/auth/demo", "POST");
      changeUser("/chat");
    } catch (failure) {
      setState({ busy: false, error: messageOf(failure) });
    }
  };
  return (
    <>
      <button type="button" className={className} disabled={state.busy} onClick={start}>
        {state.busy ? "Opening the demo…" : "Try the demo"}
      </button>
      {state.error && (
        <p role="alert" className="basis-full">
          {state.error}
        </p>
      )}
    </>
  );
}
