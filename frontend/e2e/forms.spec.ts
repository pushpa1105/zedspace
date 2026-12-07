import { expect, test, uniqueName } from "./fixtures";

/**
 * A public form: the owner creates it for a database on a page; a visitor without an
 * account submits it; the row appears on the owner's open page without a reload; closing
 * the form kills the link. Needs the API running.
 */
test("a visitor's form answer becomes a row on the open page", async ({
  browser,
  isMobile,
}) => {
  test.skip(
    isMobile,
    "Desktop journey; the form page itself is checked on a phone below.",
  );
  const ownerContext = await browser.newContext();
  const visitorContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const visitor = await visitorContext.newPage();

  await owner.goto("/register");
  await owner.getByLabel("Name").fill("Alice");
  await owner.getByLabel("Email").fill(`${uniqueName("alice")}@example.com`);
  await owner.getByLabel("Password").fill("Secret123");
  await owner.getByRole("button", { name: "Create account" }).click();
  await owner.getByLabel("Workspace name").fill("Orbit");
  await owner.getByRole("button", { name: "Create workspace" }).click();
  await owner.getByRole("button", { name: "New page" }).click();
  await owner.getByLabel("Page title").filter({ visible: true }).fill("Requests");

  // No database yet: the dialog says what to do instead of offering a dead control.
  await owner.getByRole("button", { name: "Forms" }).click();
  const dialog = owner.getByRole("dialog", { name: "Forms" });
  await expect(dialog.getByText("Add a database to this page first")).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  await owner.getByRole("button", { name: "Task board" }).click();
  await expect(owner.locator(".z-db-row")).toHaveCount(1);
  await owner.getByRole("button", { name: "Forms" }).click();
  await dialog.getByLabel("Form title").fill("Ask the team");
  // A conditional question: Due is asked only for work that is in progress.
  await dialog.getByRole("button", { name: "Add a conditional question" }).click();
  await dialog.getByLabel("Conditional question").selectOption({ label: "Due" });
  await dialog.getByLabel("Depends on").selectOption({ label: "Status" });
  await dialog
    .getByLabel("Answer", { exact: true })
    .selectOption({ label: "In progress" });
  await dialog.getByRole("button", { name: "Create form" }).click();
  const link = await dialog.getByLabel("Link to Ask the team").inputValue();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  // The visitor has no account and sees only the questions.
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "Ask the team" })).toBeVisible();
  await expect(visitor.getByLabel("Assignee")).toHaveCount(0);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByText("Task is required")).toBeVisible();
  await visitor.getByLabel("Task").fill("Fix the printer");
  await expect(visitor.getByLabel("Due")).toHaveCount(0);
  await visitor.getByLabel("Status").selectOption({ label: "In progress" });
  await visitor.getByLabel("Due").fill("2031-05-06");
  await visitor.getByLabel("Estimate").fill("2.5");
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByText("Your answer was received.")).toBeVisible();

  // It shows up on the owner's open page, in the right column, without a reload.
  await expect(owner.locator(".z-db-row")).toHaveCount(2);
  await owner.getByRole("tab", { name: "All tasks" }).click();
  await expect(
    owner.getByRole("textbox", { name: "Task", exact: true }).nth(1),
  ).toHaveValue("Fix the printer");
  await expect(owner.locator(".z-db-row").nth(1)).toContainText("In progress");

  // The owner is told (the inbox is re-read every 30 s; a reload asks now), and the notice
  // leads back to the page.
  await owner.reload();
  await owner.getByRole("button", { name: "Inbox 1 unread" }).click();
  await owner
    .getByRole("button", { name: /New answer to your form: Ask the team/ })
    .click();
  await expect(owner.getByRole("button", { name: "Inbox", exact: true })).toBeVisible();

  // A reviewed form: the answer waits as a request until the owner decides, by keyboard.
  await owner.getByRole("button", { name: "Forms" }).click();
  await dialog.getByLabel("Form title").fill("Intake");
  await dialog.getByLabel("Review answers before they become rows").check();
  await dialog.getByRole("button", { name: "Create form" }).click();
  const intake = await dialog.getByLabel("Link to Intake").inputValue();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await visitor.goto(intake);
  await visitor.getByLabel("Task").fill("Order a desk");
  await visitor.getByLabel("Status").selectOption({ label: "To do" });
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByText("Your answer was received.")).toBeVisible();
  await expect(owner.locator(".z-db-row")).toHaveCount(2); // not a row yet

  await owner.reload();
  await owner.getByRole("button", { name: "Requests 1" }).click();
  const triage = owner.getByRole("dialog", { name: "Requests" });
  await expect(triage.getByRole("heading", { name: "Order a desk" })).toBeVisible();
  await expect(triage.getByText("To do")).toBeVisible();
  await owner.keyboard.press("1");
  await expect(triage.getByText("Accepted: Order a desk")).toBeVisible();
  await expect(triage.getByText("Nothing is waiting.")).toBeVisible();
  await expect(owner.locator(".z-db-row")).toHaveCount(3);
  await triage.getByRole("button", { name: "Undo" }).click();
  await expect(owner.locator(".z-db-row")).toHaveCount(2);
  await triage.getByLabel("Duplicate of (3)").selectOption({ label: "Fix the printer" });
  await expect(triage.getByText("Merged as a duplicate: Order a desk")).toBeVisible();
  await triage.getByRole("button", { name: "Close", exact: true }).click();
  await expect(owner.getByRole("button", { name: /^Requests/ })).toHaveCount(0);
  await expect(owner.locator(".z-db-row")).toHaveCount(2);

  // Closing the form ends the link.
  await owner.getByRole("button", { name: "Forms" }).click();
  await dialog.getByRole("button", { name: "Close form Ask the team" }).click();
  await expect(dialog.getByLabel("Link to Ask the team")).toHaveCount(0);
  await visitor.goto(link);
  await expect(visitor.getByText("no longer open")).toBeVisible();

  await ownerContext.close();
  await visitorContext.close();
});

test("an unknown form link says so", async ({ page }) => {
  await page.goto("/f/this-link-does-not-exist-anywhere");
  await expect(page.getByText("does not exist")).toBeVisible();
});
