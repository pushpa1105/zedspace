import { expect, type Page, test, uniqueName } from "./fixtures";

/**
 * Finding your way around: Home, favourites, recents, moving a page by dragging it, and
 * deleting for good from the trash. Needs the API running.
 */
async function newPage(page: Page, title: string) {
  const before = page.url();
  await page.getByRole("button", { name: "New page" }).click();
  await expect(page).not.toHaveURL(before); // the new page is open, not the previous one
  await page.getByLabel("Page title").filter({ visible: true }).fill(title);
  await expect(page.getByRole("tree").getByRole("link", { name: title })).toBeVisible();
}

test("star, revisit, move by dragging and delete a page for good", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Dragging needs a pointer; the phone layout has its own test.");
  await page.goto("/register");
  await page.getByLabel("Name").fill("Alice");
  await page.getByLabel("Email").fill(`${uniqueName("alice")}@example.com`);
  await page.getByLabel("Password").fill("Secret123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill("Orbit");
  await page.getByRole("button", { name: "Create workspace" }).click();

  await newPage(page, "Handbook");
  await newPage(page, "Holidays");
  const tree = page.getByRole("tree");

  // Star the open page: it appears under Favorites in the sidebar and on Home.
  await page.getByRole("button", { name: "Favorite" }).click();
  const favorites = page.getByRole("region", { name: "Favorites" });
  await expect(favorites.getByRole("link", { name: "Holidays" })).toBeVisible();
  await page.getByRole("link", { name: "Home" }).click();
  const recent = page.getByRole("region", { name: "Recently opened" }).getByRole("link");
  await expect(recent).toHaveText(["Holidays", "Handbook"]); // most recent first
  await expect(
    page.getByRole("main").getByRole("region", { name: "Favorites" }).getByRole("link"),
  ).toHaveText(["Holidays"]);

  // Drag Holidays onto Handbook: it becomes a sub-page; drag it back out to the top level.
  await tree
    .getByRole("link", { name: "Holidays" })
    .dragTo(tree.getByRole("link", { name: "Handbook" }));
  const nested = tree.getByRole("group").getByRole("link", { name: "Holidays" });
  await expect(nested).toBeVisible();
  await page.reload();
  await expect(nested).toBeVisible(); // saved, not just moved on screen
  await nested.hover();
  await page.mouse.down();
  await page.mouse.move(100, 400, { steps: 5 });
  await page.getByText("Drop here to move to the top level").hover();
  await page.mouse.up();
  await expect(tree.getByRole("group")).toHaveCount(0);

  // Trash, then delete for good.
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Move Holidays to trash" }).click();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  await page.getByRole("button", { name: "Delete forever Holidays" }).click();
  await expect(page.getByText("The trash is empty.")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(favorites).toHaveCount(0);

  // Duplicate: the copy opens, next to the original.
  await tree.getByRole("link", { name: "Handbook" }).hover();
  await page.getByRole("button", { name: "Duplicate Handbook" }).click();
  await expect(page.getByLabel("Page title").filter({ visible: true })).toHaveValue(
    "Handbook (copy)",
  );
  await expect(tree.getByRole("link")).toHaveText(["Handbook", "Handbook (copy)"]);

  // A link to Handbook, written on the copy, shows on Handbook as "Linked from".
  await tree.getByRole("link", { name: "Handbook", exact: true }).click();
  await expect(page.getByLabel("Page title").filter({ visible: true })).toHaveValue(
    "Handbook",
  );
  const handbookUrl = page.url();
  await tree.getByRole("link", { name: "Handbook (copy)" }).click();
  await expect(page.getByLabel("Page title").filter({ visible: true })).toHaveValue(
    "Handbook (copy)",
  );
  await page.locator(".zeditor .z-paragraph").filter({ visible: true }).first().click();
  await page.keyboard.type(`See ${handbookUrl} `);
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(async () => {
    await page.goto(handbookUrl);
    await expect(
      page.getByRole("navigation", { name: "Linked from" }).getByRole("link"),
    ).toHaveText(["Handbook (copy)"], { timeout: 3000 });
  }).toPass({ timeout: 20_000 });

  // Devices: this browser is listed as the current one.
  await page.getByRole("button", { name: "Devices and sessions" }).click();
  const devices = page.getByRole("dialog", { name: "Devices" });
  await expect(devices.getByRole("listitem")).toHaveCount(1);
  await expect(devices.getByText("This device")).toBeVisible();
});
