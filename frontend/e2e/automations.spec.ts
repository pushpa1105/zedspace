import { expect, test, uniqueName } from "./fixtures";

/**
 * Buttons and automations on a page's database: a button that asks first and adds one
 * row, and an automation that sets a property on rows people add. Needs the API running.
 */
test("a button adds a row and an automation fills in new rows", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop journey: the database table needs the width.");
  await page.goto("/register");
  await page.getByLabel("Name").fill("Alice");
  await page.getByLabel("Email").fill(`${uniqueName("alice")}@example.com`);
  await page.getByLabel("Password").fill("Secret123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill("Orbit");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "New page" }).click();
  await page.getByLabel("Page title").filter({ visible: true }).fill("Sprint");
  await page.getByRole("button", { name: "Task board" }).click();
  await page.getByRole("tab", { name: "All tasks" }).click();
  const rows = page.locator(".z-db-row");
  await expect(rows).toHaveCount(1);

  // A button that asks before it runs.
  await page.getByRole("button", { name: "Buttons and automations" }).click();
  const dialog = page.getByRole("dialog", { name: "Buttons and automations" });
  await dialog.getByLabel("Name").fill("Add standup");
  await dialog.getByLabel("Title of the new row").fill("Standup");
  await dialog.getByLabel("Ask before running").check();
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    dialog.getByText("A button is pressed → add the row “Standup”"),
  ).toBeVisible();

  // Editing it adds a second action.
  await dialog.getByRole("button", { name: "Edit Add standup" }).click();
  await dialog.getByRole("button", { name: "Add another action" }).click();
  await dialog.getByLabel("Title of the new row").nth(1).fill("Retro");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    dialog.getByText("add the row “Standup”, add the row “Retro”"),
  ).toBeVisible();

  // An automation: rows people add start as "In progress".
  await dialog.getByLabel("Name").fill("Start work");
  await dialog.getByLabel("When").selectOption({ label: "A row is added" });
  await dialog.getByLabel("Action").selectOption({ label: "Set a property" });
  await dialog.getByLabel("New value").selectOption({ label: "In progress" });
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    dialog.getByText("A row is added → set Status to In progress"),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  // Declining the question runs nothing; accepting runs it once: two rows.
  const button = page.getByRole("button", { name: "Add standup" });
  let asked = page.waitForEvent("dialog");
  await button.click();
  await (await asked).dismiss();
  asked = page.waitForEvent("dialog");
  await button.click();
  await (await asked).accept();
  await expect(page.getByText("Add standup: done")).toBeVisible();
  await expect(rows).toHaveCount(3);
  // The button's rows came from an automation, so "Start work" leaves it alone.
  await expect(rows.nth(1)).not.toContainText("In progress");

  // A row added by hand is picked up within a few seconds.
  await page.locator(".z-database").getByRole("button", { name: "New" }).first().click();
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toContainText("In progress", { timeout: 15_000 });

  await page.getByRole("button", { name: "Buttons and automations" }).click();
  await dialog.getByRole("button", { name: "History of Start work" }).click();
  await expect(dialog.getByRole("list", { name: "Run history" })).toContainText("done");
  // A paused button disappears from the page.
  await dialog.getByRole("button", { name: "Pause Add standup" }).click();
  await expect(dialog.getByText("Paused")).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(button).toHaveCount(0);
});
