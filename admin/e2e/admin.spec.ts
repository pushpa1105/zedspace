import { expect, test, type Page } from '@playwright/test';

/** The API's seeded administrator (`pnpm db:seed` in the backend). */
const EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com';
const PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'ChangeMe123!';
const API = process.env.E2E_API_URL ?? 'http://localhost:4000/api/v1';

async function signIn(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

test('sign in, read the overview, find a user, open and delete a workspace', async ({
  page,
  request,
}) => {
  // A workspace of our own to open and delete, created through the API as the admin.
  const login = await request.post(`${API}/auth/login`, {
    data: { email: EMAIL, password: PASSWORD },
  });
  expect(login.ok(), 'the seeded admin can sign in to the API').toBe(true);
  const { tokens } = (await login.json()) as { tokens: { accessToken: string } };
  const name = `Admin e2e ${Date.now()}`;
  const created = await request.post(`${API}/workspaces`, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
    data: { name },
  });
  expect(created.ok()).toBe(true);

  await signIn(page);

  // Overview: six numbers from the API.
  const numbers = page.locator('p.tabular-nums');
  await expect(numbers).toHaveCount(6);
  for (const text of await numbers.allTextContents()) expect(text).toMatch(/^[\d,.]+$/);

  // Users: search finds the admin; our own row has no actions.
  await page.getByRole('link', { name: 'Users' }).click();
  await page.getByRole('searchbox').fill(EMAIL);
  const row = page.getByRole('row').filter({ hasText: EMAIL });
  await expect(row).toHaveCount(1);
  await expect(row.getByText('You')).toBeVisible();
  await expect(row.getByRole('button')).toHaveCount(0);

  // Workspaces: find ours, open it, see its owner as a member, delete it by typing its name.
  await page.getByRole('link', { name: 'Workspaces' }).click();
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: EMAIL })).toContainText('Owner');

  await page.getByRole('button', { name: 'Delete workspace' }).click();
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Delete workspace' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(name);
  await confirm.click();
  await expect(page).toHaveURL(/\/app\/workspaces$/);
  await page.getByRole('searchbox').fill(name);
  await expect(page.getByText('No workspaces match.')).toBeVisible();

  // The session survives a reload (restored from the httpOnly refresh cookie)...
  await page.goto('/app/automations');
  await expect(page.getByRole('heading', { name: 'Automation health' })).toBeVisible();

  // ...and signing out ends it.
  await page.getByRole('button', { name: new RegExp(EMAIL) }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await page.goto('/app/overview');
  await expect(page).toHaveURL(/\/login/);
});

test('suspend, reactivate, sign out and delete another account', async ({ page, request }) => {
  const user = {
    email: `admin-e2e-${Date.now()}@example.com`,
    password: 'Secret123',
    displayName: 'Admin E2E',
  };
  const registered = await request.post(`${API}/auth/register`, { data: user });
  expect(registered.ok()).toBe(true);
  const { tokens } = (await registered.json()) as { tokens: { refreshToken: string } };
  const login = () => request.post(`${API}/auth/login`, { data: user });

  await signIn(page);
  await page.getByRole('link', { name: 'Users' }).click();
  await page.getByRole('searchbox').fill(user.email);
  const row = page.getByRole('row').filter({ hasText: user.email });
  const act = async (item: string) => {
    await row.getByRole('button', { name: 'Actions for Admin E2E' }).click();
    await page.getByRole('menuitem', { name: item }).click();
    return page.getByRole('dialog');
  };

  await (await act('Suspend')).getByRole('button', { name: 'Suspend' }).click();
  await expect(row.getByText('Suspended')).toBeVisible();
  expect((await login()).status()).toBe(403);
  // Suspending revoked the session the account registered with.
  const refresh = await request.post(`${API}/auth/refresh`, {
    data: { refreshToken: tokens.refreshToken },
  });
  expect(refresh.status()).toBe(401);

  await (await act('Reactivate')).getByRole('button', { name: 'Reactivate' }).click();
  await expect(row.getByText('Active')).toBeVisible();
  expect((await login()).status()).toBe(200);

  await (
    await act('Sign out everywhere')
  )
    .getByRole('button', { name: 'Sign out everywhere' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const dialog = await act('Delete user');
  const confirm = dialog.getByRole('button', { name: 'Delete user' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(user.email);
  await confirm.click();
  await expect(page.getByText('No users match.')).toBeVisible();
  expect((await login()).status()).toBe(401);
});
