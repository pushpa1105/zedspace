import type { Route } from "next";

/**
 * Every app URL, defined once. With `typedRoutes`, TypeScript fails the build if an
 * entry points to a page that doesn't exist.
 */
export const routes = {
  home: "/",
  login: "/login",
  register: "/register",
  workspaces: "/w",
  workspace: (workspaceId: string) => `/w/${workspaceId}` as Route,
  page: (workspaceId: string, pageId: string) => `/w/${workspaceId}/p/${pageId}` as Route,
  myWork: (workspaceId: string) => `/w/${workspaceId}/my-work` as Route,
  form: (token: string) => `/f/${token}` as Route,
  invite: (token: string) => `/invite/${token}` as Route,
} as const;

/** Route Handler endpoints (not pages). */
export const apiRoutes = {
  health: "/api/health",
} as const;

/** Public, indexable pages. Used by the sitemap. */
export const publicRoutes: readonly Route[] = [routes.home];
