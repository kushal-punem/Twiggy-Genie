"use client";

import { useLayoutEffect } from "react";
import { Icon } from "./icon";

const saved = () => {
  try {
    return localStorage.getItem("theme");
  } catch {
    return null; // The browser blocks storage. The choice then lasts until the page is reloaded.
  }
};

/** Light or dark. The layout's script applies the saved choice before the page is drawn. */
export function ThemeToggle() {
  // React clears the script's attribute in development only, so it is set again here.
  useLayoutEffect(() => {
    if (saved() === "dark") document.documentElement.dataset.theme = "dark";
  }, []);

  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
  };

  // CSS picks the icon, so the server doesn't need to know the theme.
  return (
    <button type="button" className="button-text w-11 shrink-0 px-0" onClick={toggle}>
      <span className="dark:hidden" title="Dark mode">
        <Icon name="moon" />
        <span className="sr-only">Switch to dark mode</span>
      </span>
      <span className="hidden dark:inline" title="Light mode">
        <Icon name="sun" />
        <span className="sr-only">Switch to light mode</span>
      </span>
    </button>
  );
}
