import { http, HttpResponse } from 'msw';

import { apiUrl, page, problem, server, USERS } from '@/testing/server';
import { renderApp, renderWithProviders, screen, waitFor } from '@/testing/test-utils';

import { SignInForm } from '../components/sign-in-form';

describe('SignInForm', () => {
  it('validates the fields', async () => {
    const { userEvent } = await renderWithProviders(<SignInForm />);

    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/enter a valid email/i)).toBeInTheDocument();
  });

  it('shows why the API refused the credentials', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        problem(403, 'ACCOUNT_SUSPENDED', 'This account is suspended'),
      ),
    );
    const { userEvent } = await renderWithProviders(<SignInForm />);

    await userEvent.type(screen.getByLabelText(/email/i), 'uma@example.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'Secret123');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/this account is suspended/i)).toBeInTheDocument();
  });

  it('signs an admin in and returns them to the page they asked for', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json({ user: USERS.admin, tokens: { accessToken: 'token-of-admin' } }),
      ),
      http.get(apiUrl('/users'), () => page([USERS.admin])),
    );
    const { userEvent, router } = await renderApp('/app/users');

    // The guard bounced us to /login?redirectTo=/app/users
    await userEvent.type(await screen.findByLabelText(/email/i), USERS.admin.email);
    await userEvent.type(screen.getByLabelText(/password/i), 'Secret123');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/users'));
    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
  });
});
