import { env } from "./env";

/** Static, app-wide configuration: the product name lives here and nowhere else. */
export const siteConfig = {
  name: "Zedspace",
  shortName: "Zedspace",
  description:
    "A calm workspace for your team's documents, wiki, projects and databases.",
  url: env.NEXT_PUBLIC_APP_URL,
  locale: "en_US",
} as const;

export type SiteConfig = typeof siteConfig;
