"use client";

import { useState } from "react";

/** Something to paste elsewhere, with a button that copies it. */
export function CopyText({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Copied");
    } catch {
      setCopied("Select and copy it");
    }
  };
  return (
    <div className="grid min-w-0 gap-2 rounded-2xl bg-[#0b2a1e] p-4 text-[#e6f3ea]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{label}</span>
        <button
          type="button"
          className="button min-h-9 border border-current/40 px-4"
          onClick={copy}
        >
          <span aria-live="polite">{copied ?? "Copy"}</span>
        </button>
      </div>
      <pre className="font-mono text-[0.8125rem] leading-6 break-all whitespace-pre-wrap">
        {text}
      </pre>
    </div>
  );
}
