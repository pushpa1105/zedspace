import { http, HttpResponse } from 'msw';

import { apiUrl, page, server, USERS } from '@/testing/server';
import { renderWithProviders, screen, waitFor, within } from '@/testing/test-utils';

import UsersPage from '../pages/users-page';

describe('Users page', () => {
  it('offers no actions on your own account and deletes only after the email is typed', async () => {
    const deleted: string[] = [];
    server.use(
      http.get(apiUrl('/users'), () => page([USERS.admin, USERS.user])),
      http.delete(apiUrl('/users/:id'), ({ params }) => {
        deleted.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { userEvent } = await renderWithProviders(<UsersPage />, { user: 'admin' });

    const own = (await screen.findByText(USERS.admin.email)).closest('tr')!;
    expect(within(own).getByText('You')).toBeInTheDocument();
    expect(within(own).queryByRole('button')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Uma User' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete user' }));

    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Delete user' });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByRole('textbox'), USERS.user.email);
    await userEvent.click(confirm);

    await waitFor(() => expect(deleted).toEqual([USERS.user.id]));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
