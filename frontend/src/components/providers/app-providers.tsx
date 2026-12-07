import type { ReactNode } from "react";

import { ThemeProvider } from "./theme-provider";

/**
 * Composes every app-wide client provider that is feature-agnostic. Feature providers
 * (the session) are added by the root layout, which is allowed to import features.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>;
}
