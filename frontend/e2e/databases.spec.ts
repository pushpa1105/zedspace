import { expect, type Page, test, uniqueName } from "./fixtures";

/**
 * Databases (the editor package's database blocks) inside a shared page: a task board
 * from a template, edited by one person, seen live by another, and listed under the
 * assignee's "My work", which opens the row.
 *
 * Needs the API running (backend: `pnpm db:dev`, `pnpm start:dev`).
 */
async function register(page: Page, name: string, email: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Secret123");
  await page.getByRole("button", { name: "Create account" }).click();
}

test("task board from a template, shared live, shows up in the assignee's My work", async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop journey; the phone layout has its own test.");
  const aliceContext = await browser.newContext();
  const bobContext = await browser.newContext();
  const alice = await aliceContext.newPage();
  const bob = await bobContext.newPage();
  const bobEmail = `${uniqueName("bob")}@example.com`;

  await alice.goto("/register");
  await register(alice, "Alice", `${uniqueName("alice")}@example.com`);
  await alice.getByLabel("Workspace name").fill("Orbit");
  await alice.getByRole("button", { name: "Create workspace" }).click();
  await alice.getByRole("button", { name: "People and invites" }).click();
  await alice.getByRole("dialog").getByLabel("Email").fill(bobEmail);
  await alice.getByRole("button", { name: "Create invite link" }).click();
  const inviteLink = await alice.getByLabel(/Send this link/).inputValue();
  await alice.getByRole("button", { name: "Close", exact: true }).click();

  await bob.goto(inviteLink);
  await bob.getByRole("button", { name: "Create account" }).click();
  await register(bob, "Bob", bobEmail);
  await bob.getByRole("button", { name: "Join workspace" }).click();
  await expect(bob.getByText("Pick a page from the sidebar")).toBeVisible();

  // Alice starts a page from the task board template.
  await alice.reload(); // picks up Bob as a member
  await alice.getByRole("button", { name: "New page" }).click();
  await alice.getByLabel("Page title").filter({ visible: true }).fill("Sprint");
  await alice.getByRole("button", { name: "Task board" }).click();
  await expect(alice.getByRole("group", { name: "Start with a template" })).toHaveCount(
    0,
  );
  await expect(alice.locator(".z-db-row")).toHaveCount(1);

  await expect(
    alice.getByRole("tree").getByRole("link", { name: "Sprint" }),
  ).toBeVisible();

  // Bob opens the page and sees the same board.
  await bob.reload();
  await bob.getByRole("tree").getByRole("link", { name: "Sprint" }).click();
  await expect(bob.getByRole("tab", { name: "Board" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(bob.getByRole("textbox", { name: "Task", exact: true })).toHaveValue(
    "First task",
  );

  // Alice assigns the task to Bob with a due date, in the table view.
  await alice.getByRole("tab", { name: "All tasks" }).click();
  await alice.getByRole("combobox", { name: "Assignee" }).selectOption({ label: "Bob" });
  await alice.locator("input[aria-label=Due]").fill("2031-12-24");
  await alice.getByRole("textbox", { name: "Task", exact: true }).fill("Ship the beta");
  await alice.getByRole("textbox", { name: "Task", exact: true }).press("Tab");
  await expect(bob.getByRole("textbox", { name: "Task", exact: true })).toHaveValue(
    "Ship the beta",
  );

  // It appears under Bob's "My work" (indexed a few seconds after the edit), not Alice's.
  await bob.getByRole("link", { name: "My work" }).click();
  await expect(bob).toHaveURL(/my-work$/);
  const mine = bob.getByRole("list", { name: "Assigned to me" }).getByRole("link");
  await expect(async () => {
    await bob.reload();
    await expect(mine).toHaveCount(1, { timeout: 2000 });
  }).toPass();
  await expect(mine).toContainText("Ship the beta");
  await expect(mine).toContainText("To do");
  await expect(mine).toContainText("Tasks · Sprint");
  await expect(mine).toContainText("Due Dec 24");
  if (process.env.SHOTS)
    await bob.screenshot({ path: process.env.SHOTS + "/my-work.png" });
  await alice.getByRole("link", { name: "My work" }).click();
  await expect(alice.getByText("Nothing is assigned to you.")).toBeVisible();

  // The link opens the page with that row opened.
  await mine.click();
  await expect(bob.locator(".z-db-row.z-db-open")).toHaveCount(1);
  await expect(bob.getByRole("textbox", { name: "Task", exact: true })).toHaveValue(
    "Ship the beta",
  );

  if (process.env.SHOTS)
    await bob.screenshot({ path: process.env.SHOTS + "/row-open.png" });
  // Bob was also told in his inbox; Alice, who assigned it, was not.
  await bob.getByRole("button", { name: "Inbox 1 unread" }).click();
  const notices = bob.getByRole("list", { name: "Notifications" }).getByRole("button");
  await expect(notices).toContainText("Alice assigned you");
  await bob.getByRole("button", { name: "Mark all as read" }).click();
  await expect(bob.getByRole("button", { name: "Inbox", exact: true })).toBeVisible();
  await expect(alice.getByRole("button", { name: "Inbox", exact: true })).toBeVisible();

  await aliceContext.close();
  await bobContext.close();
});
