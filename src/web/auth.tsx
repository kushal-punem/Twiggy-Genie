"use client";

import { useState } from "react";
import { api } from "./api";
import { ProfileFields, readProfileFields } from "./profile-fields";
import { Bill, BillLines, BillTotal } from "./bill";
import { useForm } from "./use-form";

/** A real dish from the menu, to show what a draft looks like. */
const EXAMPLE = [
  { dish_id: "D2114", name: "Mysore Masala Dosa (Regular)", quantity: 1, line_total: 272 },
];

export function Auth({ onDone }: { onDone: () => Promise<void> }) {
  const [isNew, setIsNew] = useState(false);
  const { error, saving, onSubmit } = useForm(async (form) => {
    const login = { email: form.get("email"), password: form.get("password") };
    if (isNew) await api("/api/auth/signup", "POST", { ...login, ...readProfileFields(form) });
    else await api("/api/auth/login", "POST", login);
    await onDone();
  });

  return (
    <main className="grid flex-1 lg:grid-cols-[1fr_34rem] lg:p-6">
      <div className="px-5 py-8 sm:px-10 lg:px-12">
        <div className="grid gap-8 lg:sticky lg:top-[max(4rem,calc(50vh-15rem))]">
          <p className="max-w-2xl text-headline text-balance sm:text-display">
            Say what you feel like eating. Nothing is ordered until you say yes.
          </p>
          <div className="hidden w-full max-w-md lg:block">
            <Bill tone="draft" title="Sweet Corner 85" status="Draft bill. Nothing is ordered yet.">
              <BillLines items={EXAMPLE} />
              <BillTotal total={272} />
            </Bill>
          </div>
        </div>
      </div>
      <div className="grid content-center gap-5 rounded-t-[28px] bg-pane px-5 py-8 sm:px-10 lg:rounded-[28px]">
        <h1 className="text-headline">
          {isNew ? "Create your Twiggy Genie account" : "Log in to Twiggy Genie"}
        </h1>
        <form onSubmit={onSubmit} className="grid gap-4">
          <label className="grid gap-1 text-sm font-medium">
            Email
            <input name="email" type="email" required autoComplete="email" className="field" />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {isNew ? "Password, at least 8 characters" : "Password"}
            <input
              name="password"
              type="password"
              required
              minLength={isNew ? 8 : 1}
              maxLength={128}
              autoComplete={isNew ? "new-password" : "current-password"}
              className="field"
            />
          </label>
          {isNew && <ProfileFields />}
          {error && (
            <p role="alert" className="text-error">
              {error}
            </p>
          )}
          <button className="button-filled" disabled={saving}>
            {saving ? "One moment…" : isNew ? "Create account" : "Log in"}
          </button>
        </form>
        <p>
          {isNew ? "Already have an account? " : "New to Twiggy? "}
          <button
            type="button"
            onClick={() => setIsNew(!isNew)}
            className="min-h-11 cursor-pointer font-medium text-primary underline"
          >
            {isNew ? "Log in" : "Create an account"}
          </button>
        </p>
      </div>
    </main>
  );
}
