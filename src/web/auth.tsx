"use client";

import Link from "next/link";
import { api } from "./api";
import { changeUser } from "./change-user";
import { DemoButton } from "./demo-button";
import { Leaf } from "./leaf";
import { Logo } from "./logo";
import { ProfileFields, readProfileFields } from "./profile-fields";
import { ThemeToggle } from "./theme-toggle";
import { useForm } from "./use-form";

export function Auth({ isNew }: { isNew: boolean }) {
  const { error, saving, onSubmit } = useForm(async (form) => {
    const login = { email: form.get("email"), password: form.get("password") };
    if (isNew) await api("/api/auth/signup", "POST", { ...login, ...readProfileFields(form) });
    else await api("/api/auth/login", "POST", login);
    changeUser("/chat");
  });

  return (
    <div className="grid flex-1 lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden lg:block">
        <Leaf className="unroll absolute top-[-15%] left-[-45%] h-[130%] w-[140%]" />
        <p className="heading sticky top-[38vh] max-w-md px-12 text-[2.75rem] leading-[1.05] text-white">
          {isNew
            ? "Tell Genie once what you can't eat. Every order is checked."
            : "Welcome back. What do you feel like eating?"}
        </p>
      </aside>
      <main className="grid content-start bg-pane justify-items-center px-5 py-6 sm:px-10 lg:content-center lg:py-12">
        <div className="grid w-full max-w-md gap-6">
          <div className="flex items-center justify-between">
            <Link href="/">
              <Logo />
            </Link>
            <ThemeToggle />
          </div>
          <h1 className="heading text-[2rem] leading-tight">
            {isNew ? "Create your account" : "Log in"}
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
            <button className="button-filled min-h-14 text-base" disabled={saving}>
              {saving ? "One moment…" : isNew ? "Create account" : "Log in"}
            </button>
          </form>
          <p>
            {isNew ? "Already have an account? " : "New to Twiggy? "}
            <Link
              href={isNew ? "/login" : "/signup"}
              className="font-semibold text-primary underline"
            >
              {isNew ? "Log in" : "Create an account"}
            </Link>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-outline-variant pt-5">
            <p className="mr-auto text-muted">Just looking around?</p>
            <DemoButton className="button-tonal" />
          </div>
        </div>
      </main>
    </div>
  );
}
