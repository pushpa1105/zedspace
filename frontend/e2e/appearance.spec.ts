import { expect, test, uniqueName } from "./fixtures";

/** The theme editor: change dials, import JSON, survive a reload, reject bad input, reset. */
test("edit, import, persist and reset the theme", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Name").fill("Alice");
  await page.getByLabel("Email").fill(`${uniqueName("alice")}@example.com`);
  await page.getByLabel("Password").fill("Secret123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill("Orbit");
  await page.getByRole("button", { name: "Create workspace" }).click();

  const root = page.locator("html");
  const variable = (name: string) =>
    root.evaluate((el, key) => el.style.getPropertyValue(key), name);
  const open = async () => {
    await expect(page.getByText("Pick a page from the sidebar")).toBeVisible();
    const menu = page.getByRole("button", { name: "Open navigation" });
    if (await menu.isVisible()) await menu.click(); // phone: the sidebar is a drawer
    await page.getByRole("button", { name: "Appearance" }).click();
  };

  await open();
  const dialog = page.getByRole("dialog", { name: "Appearance" });
  await dialog.getByLabel("Font").selectOption("serif");
  await dialog.getByLabel("High contrast").check();
  await expect(root).toHaveClass(/high-contrast/);
  expect(await variable("--font-body")).toContain("serif");

  const json = dialog.getByLabel("Theme as JSON");
  await json.fill("{ not json");
  await dialog.getByRole("button", { name: "Apply JSON" }).click();
  await expect(dialog.getByRole("alert")).toContainText("not valid JSON");

  await json.fill(JSON.stringify({ accentHue: 300, radius: 0, width: "wide" }));
  await dialog.getByRole("button", { name: "Apply JSON" }).click();
  expect(await variable("--accent-h")).toBe("300");
  expect(await variable("--radius")).toBe("0px");
  await expect(root).not.toHaveClass(/high-contrast/); // the import replaces the whole theme
  await expect(dialog.getByText("passes AA")).toBeVisible();
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/appearance.png` });
  }

  await page.reload();
  await expect.poll(() => variable("--accent-h")).toBe("300");

  await open();
  await dialog.getByRole("button", { name: "Reset to default" }).click();
  expect(await variable("--accent-h")).toBe("285");
});
