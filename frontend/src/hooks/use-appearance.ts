"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

import { DEFAULT_THEME, parseTheme, type Theme, themeVars } from "@/lib/theme";

/** The person's theme, kept in this browser. Other tabs follow through the storage event. */
const KEY = "zedspace.theme";
const listeners = new Set<() => void>();
let cached: { raw: string | null; theme: Theme } = { raw: null, theme: DEFAULT_THEME };

function read(): Theme {
  const raw = localStorage.getItem(KEY);
  if (raw !== cached.raw) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw ?? "null");
    } catch {
      // unreadable storage falls back to the default theme
    }
    cached = { raw, theme: parseTheme(parsed) };
  }
  return cached.theme;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", listener);
  };
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(KEY, JSON.stringify(parseTheme(theme)));
  for (const listener of listeners) listener();
}

export const useAppearance = () =>
  useSyncExternalStore(subscribe, read, () => DEFAULT_THEME);

/** Writes the theme onto <html>. Mounted once, in the root layout. */
export function useApplyAppearance() {
  const theme = useAppearance();
  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const [name, value] of Object.entries(themeVars(theme))) {
      root.style.setProperty(name, value);
    }
    root.classList.toggle("high-contrast", theme.highContrast);
  }, [theme]);
}
