import { render, screen, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';

import { Providers } from '@/app/providers';
import { createAppRoutes } from '@/app/routes';
import { setAccessToken } from '@/core/api/client';
import { sessionKeys } from '@/core/auth/session';
import { createQueryClient } from '@/core/query/query-client';
import { createMemoryRouter, RouterProvider } from '@/core/router/router';

import { mockSession, USERS } from './server';

type SignInAs = keyof typeof USERS;

/** The real client (same meta handling as the app) without retries. */
export const createTestQueryClient = () => createQueryClient({ retry: false, gcTime: Infinity });

type RenderOptions = {
  /** Initial URL, e.g. '/app/users?page=2'. */
  url?: string;
  /** Route pattern the UI is mounted on, e.g. '/app/workspaces/:workspaceId'. */
  path?: string;
  /** Render as this signed-in account. */
  user?: SignInAs;
};

/**
 * Renders a component with every app provider and a memory router.
 * Use it to test a component or page in isolation.
 */
export async function renderWithProviders(
  ui: ReactElement,
  { url = '/', path = '/', user }: RenderOptions = {},
) {
  const queryClient = createTestQueryClient();
  setAccessToken(user ? `token-of-${user}` : null);
  queryClient.setQueryData(sessionKeys.user, user ? USERS[user] : null);
  const router = createMemoryRouter(
    [
      { path, element: ui },
      { path: '*', element: <div>Navigated away</div> },
    ],
    { initialEntries: [url] },
  );

  const result = render(
    <Providers queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>,
  );
  await waitForLoadingToFinish();

  return { ...result, router, queryClient, userEvent: userEvent.setup() };
}

/**
 * Renders the REAL app (route tree from the module registry, guards, shell)
 * at a URL, restoring the session the way a browser reload does. Use it for
 * flows that cross pages.
 */
export async function renderApp(url: string, { user }: { user?: SignInAs } = {}) {
  setAccessToken(null);
  mockSession(user ?? null);
  const queryClient = createTestQueryClient();
  const router = createMemoryRouter(createAppRoutes(queryClient), { initialEntries: [url] });

  const result = render(
    <Providers queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>,
  );

  return { ...result, router, queryClient, userEvent: userEvent.setup() };
}

export async function waitForLoadingToFinish() {
  const loaders = [...screen.queryAllByRole('status'), ...screen.queryAllByTestId('loading')];
  if (loaders.length) await waitForElementToBeRemoved(loaders, { timeout: 4000 });
}

export * from '@testing-library/react';
export { userEvent };
