import type { QueryClient } from '@tanstack/react-query';

import { RequireAdmin, RequireGuest } from '@/core/auth/guards';
import { HOME_AFTER_LOGIN, routes } from '@/core/config/routes';
import type { FeatureModule, FeatureRoute } from '@/core/feature/define-feature';
import { Navigate, redirect, type RouteObject } from '@/core/router/router';
import { PageLoader } from '@/shared/components/page-loader';

import { modules as registeredModules } from './modules';
import { NotAdminPage, RouteError } from './pages/error-pages';
import { getRoutes } from './registry';
import { AppShell } from './shell/app-shell';
import { AuthShell } from './shell/auth-shell';

/** Turns a feature route into a lazy route object (code-split, optional loader). */
function toRouteObject(route: FeatureRoute, queryClient: QueryClient): RouteObject {
  return {
    path: route.path,
    lazy: async () => {
      const { default: Component, loader } = await route.page();
      return { Component, loader: loader?.({ queryClient }) };
    },
  };
}

/**
 * The whole route tree, assembled from the module registry:
 *
 *   /                 redirects into the app
 *   (guest layout)    every `guest` route: /login
 *   /app              app shell + every `protected` route (platform administrators only)
 *   *                 404
 */
export function createAppRoutes(
  queryClient: QueryClient,
  modules: FeatureModule[] = registeredModules,
): RouteObject[] {
  const routesFor = (access: FeatureRoute['access']) =>
    getRoutes(modules, access).map((route) => toRouteObject(route, queryClient));

  return [
    {
      HydrateFallback: PageLoader,
      errorElement: <RouteError />,
      children: [
        { path: routes.home.path, element: <Navigate to={HOME_AFTER_LOGIN.href()} replace /> },
        {
          element: (
            <RequireGuest>
              <AuthShell />
            </RequireGuest>
          ),
          children: routesFor('guest'),
        },
        {
          path: routes.app.path,
          element: (
            <RequireAdmin forbidden={<NotAdminPage />}>
              <AppShell />
            </RequireAdmin>
          ),
          children: [
            {
              errorElement: <RouteError />, // keeps the shell visible when a page fails
              children: [
                { index: true, loader: () => redirect(HOME_AFTER_LOGIN.href()) },
                ...routesFor('protected'),
              ],
            },
          ],
        },
        {
          path: '*',
          lazy: () => import('./pages/not-found-page').then((m) => ({ Component: m.default })),
        },
      ],
    },
  ];
}
