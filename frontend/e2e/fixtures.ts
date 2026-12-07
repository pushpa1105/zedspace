/**
 * E2E adapter: specs import `test` and `expect` from here, never from
 * `@playwright/test` directly.
 */
export { type BrowserContext, expect, type Page, test } from "@playwright/test";

/** Unique, readable test data. Specs run against a shared database. */
export function uniqueName(label: string): string {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
