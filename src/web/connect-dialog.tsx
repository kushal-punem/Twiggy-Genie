"use client";

import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "./api";
import { CopyText } from "./copy-text";
import { claudeCommand } from "./site";

const PATH = "/api/auth/assistant";

/** Gives the user a token, so an assistant such as Claude Code can order as them. */
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    api<{ connected: boolean }>(PATH).then(
      (status) => setConnected(status.connected),
      (failure) => setError(messageOf(failure)),
    );
  }, []);

  const run = async (method: "POST" | "DELETE") => {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ token?: string }>(PATH, method);
      setToken(result.token ?? null);
      setConnected(method === "POST");
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  const config = token && {
    mcpServers: {
      twiggy: {
        url: `${window.location.origin}/mcp`,
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  };
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="connect-title"
      className="m-auto w-[min(36rem,calc(100%-2rem))] rounded-[28px] bg-pane p-6 text-ink backdrop:bg-black/50"
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        <h2 id="connect-title" className="text-title font-semibold">
          Connect an assistant
        </h2>
        <p>
          Order from Claude Code, or another assistant that supports MCP. It uses this account, with
          your cart, diet and allergies.
        </p>
        {token && config ? (
          <>
            <CopyText
              label="For Claude Code, run this in a terminal"
              text={claudeCommand(window.location.origin, token)}
            />
            <CopyText
              label="For apps with a settings file"
              text={JSON.stringify(config, null, 2)}
            />
            <p className="rounded-xl bg-tertiary-container px-4 py-3 text-sm text-on-tertiary-container">
              Copy it now, because it won&apos;t be shown again. It works for 90 days. Anyone who
              has it can order as you, so keep it private.
            </p>
          </>
        ) : (
          connected && (
            <p>
              You already have a token. Creating a new one turns the old one off, and you&apos;ll
              need to add the new one to your assistant.
            </p>
          )
        )}
        {error && (
          <p role="alert" className="text-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {connected && (
            <button
              type="button"
              className="button-text mr-auto -ml-3"
              disabled={busy}
              onClick={() => run("DELETE")}
            >
              Disconnect
            </button>
          )}
          <button
            type="button"
            className={token ? "button-filled" : "button-text"}
            onClick={onClose}
          >
            {token ? "Done" : "Close"}
          </button>
          {!token && (
            <button
              type="button"
              className="button-filled"
              disabled={busy || connected === null}
              onClick={() => run("POST")}
            >
              {connected ? "Create a new token" : "Create a token"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
