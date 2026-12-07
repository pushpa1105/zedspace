import { http, HttpResponse } from 'msw';

import { apiUrl, server } from '@/testing/server';
import { renderApp, screen } from '@/testing/test-utils';

const overview = () =>
  http.get(apiUrl('/admin/overview'), () =>
    HttpResponse.json({
      users: 12,
      workspaces: 3,
      pages: 40,
      activeSessions: 5,
      recentSignups: 2,
      recentFailedRuns: 1,
    }),
  );

describe('access control', () => {
  it('redirects signed-out visitors to sign in', async () => {
    const { router } = await renderApp('/app/users');
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?redirectTo=%2Fapp%2Fusers');
  });

  it('lets a platform admin in, with the navigation from the manifests', async () => {
    server.use(overview());
    const { router } = await renderApp('/login', { user: 'admin' });

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app/overview');
    expect(await screen.findByText('40')).toBeInTheDocument();
    for (const name of ['Users', 'Workspaces', 'Automations', 'Settings']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
  });

  it('refuses a signed-in account that is not a platform admin', async () => {
    let signedOut = false;
    server.use(
      http.post(apiUrl('/auth/logout'), () => {
        signedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { userEvent, router } = await renderApp('/app/users', { user: 'user' });

    expect(await screen.findByText(/not a platform administrator/i)).toBeInTheDocument();
    expect(screen.getByText(/uma@example.com is signed in/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(signedOut).toBe(true);
    expect(router.state.location.pathname).toBe('/login');
  });
});
