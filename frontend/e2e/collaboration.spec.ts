import { type BrowserContext, expect, type Page, test, uniqueName } from "./fixtures";

/**
 * Milestone 1 acceptance journey, through the real UI, API and database:
 * Alice creates a workspace and a page and invites Bob. In separate browser contexts
 * both edit the same paragraph; Bob comments; both reload and see everything; Carol
 * (a third account) cannot read the page; removing Bob closes his open editor.
 *
 * Needs the API running (backend: `pnpm db:dev`, `pnpm start:dev`).
 */
const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const PASSWORD = "Secret123";

async function register(page: Page, name: string, email: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

const paragraph = (page: Page) => page.locator(".zeditor .z-paragraph").first();
const synced = (page: Page) =>
  expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

test("two people edit and comment on one page; a third account is locked out", async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, "The desktop journey; the mobile layout is covered below.");
  const contexts: BrowserContext[] = [];
  const open = async () => {
    const context = await browser.newContext();
    contexts.push(context);
    return context.newPage();
  };
  const [alice, bob, carol] = [await open(), await open(), await open()];
  const bobEmail = `${uniqueName("bob")}@example.com`;

  // Alice: account → workspace → page → first paragraph.
  await alice.goto("/register");
  await register(alice, "Alice", `${uniqueName("alice")}@example.com`);
  await alice.getByLabel("Workspace name").fill("Acme");
  await alice.getByRole("button", { name: "Create workspace" }).click();
  await alice.getByRole("button", { name: "New page" }).click();
  await alice.getByLabel("Page title").filter({ visible: true }).fill("Launch plan");
  await synced(alice);
  await paragraph(alice).click();
  await alice.keyboard.type("Shared paragraph.");
  const pageUrl = alice.url();

  // Alice invites Bob by email and copies the link.
  await alice.getByRole("button", { name: "People and invites" }).click();
  await alice.getByRole("dialog").getByLabel("Email").fill(bobEmail);
  await alice.getByRole("button", { name: "Create invite link" }).click();
  const inviteLink = await alice.getByLabel(/Send this link/).inputValue();
  await alice.getByRole("button", { name: "Close" }).click();

  // Bob follows the link, creates his account, joins and opens the page.
  await bob.goto(inviteLink);
  await expect(bob.getByRole("heading", { name: "Join Acme" })).toBeVisible();
  await bob.getByRole("button", { name: "Create account" }).click();
  await register(bob, "Bob", bobEmail);
  await bob.getByRole("button", { name: "Join workspace" }).click();
  await bob.getByRole("link", { name: "Launch plan" }).click();
  await expect(paragraph(bob)).toHaveText("Shared paragraph.");
  await synced(bob);

  // Each sees the other, and both type into the same paragraph at the same time.
  await expect(alice.getByLabel("Also here").getByText("Bob")).toBeAttached();
  await expect(bob.getByLabel("Also here").getByText("Alice")).toBeAttached();
  const typeAt = async (page: Page, key: "Home" | "End", text: string) => {
    await paragraph(page).click();
    await page.keyboard.press(key);
    await page.keyboard.type(text);
  };
  await Promise.all([
    typeAt(alice, "End", " Alice was here."),
    typeAt(bob, "Home", "Bob too. "),
  ]);
  const merged = "Bob too. Shared paragraph. Alice was here.";
  await expect(paragraph(alice)).toHaveText(merged);
  await expect(paragraph(bob)).toHaveText(merged);

  // Same caret position, same moment (row E-07): each person's words stay together.
  const typeAtEnd = async (page: Page, text: string) => {
    await paragraph(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type(text, { delay: 25 });
  };
  await Promise.all([typeAtEnd(alice, " aaaaaaaaaa"), typeAtEnd(bob, " bbbbbbbbbb")]);
  const grouped = /here\.( a{10} b{10}| b{10} a{10})$/;
  await expect(paragraph(alice)).toHaveText(grouped);
  await expect(paragraph(bob)).toHaveText(grouped);
  // Put the paragraph back for the steps below: from its end, remove both additions.
  await paragraph(alice).click();
  await alice.keyboard.press("End");
  for (let i = 0; i < 22; i++) await alice.keyboard.press("Backspace");
  await expect(paragraph(alice)).toHaveText(merged);
  await expect(paragraph(bob)).toHaveText(merged);

  // History: both leave (a version is kept), Alice rewrites the paragraph and restores.
  await Promise.all([synced(alice), synced(bob)]); // nothing unsaved is left behind
  await Promise.all([alice.goto("/w"), bob.goto("/w")]);
  // "/w" redirects to the workspace home: let that finish before opening the page again.
  for (const page of [alice, bob])
    await expect(page.getByText("Welcome back")).toBeVisible();
  await Promise.all([alice.goto(pageUrl), bob.goto(pageUrl)]);
  await expect(paragraph(alice)).toHaveText(merged);
  await paragraph(alice).click();
  await alice.keyboard.press("Control+a");
  await alice.keyboard.type("Rewritten.");
  await expect(paragraph(bob)).toHaveText("Rewritten.");
  await alice.getByRole("button", { name: "Page history" }).click();
  const history = alice.getByRole("dialog", { name: "Page history" });
  await expect(history.getByLabel("Version text")).toContainText(merged);
  await history.getByRole("button", { name: "Restore this version" }).click();
  await expect(paragraph(alice)).toHaveText(merged);
  await expect(paragraph(bob)).toHaveText(merged); // Bob sees the restore happen

  // Bob comments on the paragraph; Alice sees the thread without reloading.
  await paragraph(bob).click();
  await bob.keyboard.press("Home");
  await bob.keyboard.press("Shift+End");
  await bob.getByRole("button", { name: "Comments" }).click();
  await bob.getByLabel("New comment").fill("Can we ship this on Friday?");
  await bob.getByRole("button", { name: "Comment", exact: true }).click();
  await alice.getByRole("button", { name: "Comments" }).click();
  await expect(alice.getByText("Can we ship this on Friday?")).toBeVisible();

  // Both reload: text, title and comment came from the server.
  for (const page of [alice, bob]) {
    await page.reload();
    await expect(page.getByLabel("Page title").filter({ visible: true })).toHaveValue(
      "Launch plan",
    );
    await expect(paragraph(page)).toHaveText(merged);
    await page.getByRole("button", { name: "Comments" }).click();
    await expect(page.getByText("Can we ship this on Friday?")).toBeVisible();
  }

  // Carol has an account but no membership: the UI bounces her, and the API says 404.
  await carol.goto("/register");
  await register(carol, "Carol", `${uniqueName("carol")}@example.com`);
  await expect(carol.getByLabel("Workspace name")).toBeVisible();
  await carol.goto(pageUrl);
  await expect(carol.getByLabel("Workspace name")).toBeVisible();
  await expect(carol.getByText("Shared paragraph.")).toHaveCount(0);
  const refreshed = await carol.request.post(`${API}/api/v1/auth/refresh`, { data: {} });
  const { accessToken } = (await refreshed.json()) as { accessToken: string };
  const direct = await carol.request.get(
    `${API}/api/v1/pages/${pageUrl.split("/p/")[1]}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
    },
  );
  expect(direct.status()).toBe(404);

  // Alice removes Bob while his editor is open: it closes and says why.
  await alice.getByRole("button", { name: "People and invites" }).click();
  alice.once("dialog", (dialog) => void dialog.accept());
  await alice.getByRole("button", { name: "Remove" }).click();
  await expect(bob.getByText("Access removed")).toBeVisible();

  await Promise.all(contexts.map((context) => context.close()));
});

test("the workspace works on a phone and switches theme", async ({ page, isMobile }) => {
  await page.goto("/register");
  await register(page, "Dana", `${uniqueName("dana")}@example.com`);
  await page.getByLabel("Workspace name").fill("Pocket");
  await page.getByRole("button", { name: "Create workspace" }).click();
  if (isMobile) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "New page" }).click();
  await page.getByLabel("Page title").filter({ visible: true }).fill("Notes");
  await synced(page);
  await paragraph(page).click();
  await page.keyboard.type("Written on a small screen");
  await expect(paragraph(page)).toHaveText("Written on a small screen");
  // Nothing scrolls sideways at this width.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);

  if (isMobile) await page.getByRole("button", { name: "Open navigation" }).click();
  const html = page.locator("html");
  const wasDark = ((await html.getAttribute("class")) ?? "").includes("dark");
  await page.getByRole("button", { name: "Toggle theme" }).click();
  const themed = wasDark ? expect(html).not : expect(html);
  await themed.toHaveClass(/dark/);
  await page.reload(); // the choice persists
  await (wasDark ? expect(html).not : expect(html)).toHaveClass(/dark/);
});
