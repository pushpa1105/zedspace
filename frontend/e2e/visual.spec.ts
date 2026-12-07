import { expect, test, uniqueName } from "./fixtures";

const SHOTS = process.env.SHOTS;

/** Captures the main screens for manual review and proves the PDF export produces a file. */
test("main screens render and a page exports to PDF", async ({
  page,
  isMobile,
}, info) => {
  test.skip(!SHOTS, "Set SHOTS=<dir> to capture review screenshots.");
  const shot = (name: string) =>
    page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });

  await page.goto("/");
  await shot("landing");
  await page.goto("/register");
  await shot("register");
  await page.getByLabel("Name").fill("Alice Rivera");
  await page.getByLabel("Email").fill(`${uniqueName("alice")}@example.com`);
  await page.getByLabel("Password").fill("Secret123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill("Northwind");
  await shot("onboarding");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByText("Welcome back, Alice")).toBeVisible();
  await shot("home");

  const openNav = async () => {
    if (isMobile) await page.getByRole("button", { name: "Open navigation" }).click();
  };
  await openNav();
  await page.getByRole("button", { name: "New page" }).click();
  await page.getByLabel("Page title").filter({ visible: true }).fill("Q1 launch plan");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.locator(".zeditor .z-paragraph").first().click();
  for (const line of [
    "# Goals",
    "Ship the collaborative editor to the first three teams.",
    "- Invite flow with expiring links",
    "- Live cursors and comments",
    "[] Write the migration guide",
    "Decisions are recorded on this page.",
  ]) {
    await page.keyboard.type(line);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("/");
  await shot("slash-menu");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");

  await openNav();
  const parentUrl = page.url();
  await page.getByRole("button", { name: /Add a page inside/ }).click();
  await expect(page).not.toHaveURL(parentUrl);
  await page.getByLabel("Page title").filter({ visible: true }).fill("Risks");
  await openNav();
  await page.getByRole("tree").getByRole("link", { name: "Q1 launch plan" }).click();
  await expect(page.getByText("Decisions are recorded")).toBeVisible();
  await shot("page-light");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Q1 launch plan.pdf");
  const stream = await file.createReadStream();
  const head = await new Promise<string>((resolve) =>
    stream.once("data", (chunk: Buffer) => resolve(chunk.subarray(0, 5).toString())),
  );
  expect(head).toBe("%PDF-");

  await openNav();
  await shot("nav");
  await page.getByRole("button", { name: "People and invites" }).click();
  await shot("people-dialog");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Toggle theme" }).click();
  if (isMobile)
    await page
      .getByRole("button", { name: "Close navigation" })
      .click({ position: { x: 380, y: 300 } });
  await shot("page-dark");
});
