import { expect, type Page, test, uniqueName } from "./fixtures";

/**
 * Sharing, search and trash through the real UI and API:
 * a guest sees nothing until one page is shared with them, read-only; search finds page
 * text and titles for people allowed to see them, and nothing for the guest before the
 * share; a trashed page can be restored.
 *
 * Needs the API running (backend: `pnpm db:dev`, `pnpm start:dev`).
 */
async function register(page: Page, name: string, email: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Secret123");
  await page.getByRole("button", { name: "Create account" }).click();
}

async function search(page: Page, text: string) {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search pages" }).fill(text);
  return page.getByRole("listbox", { name: "Results" }).getByRole("option");
}

test("share one page with a guest, find it by its text, trash and restore it", async ({
  browser,
  isMobile,
}) => {
  test.skip(
    isMobile,
    "Desktop journey (keyboard shortcut, hover-free actions are in the phone test).",
  );
  const aliceContext = await browser.newContext();
  const gusContext = await browser.newContext();
  const alice = await aliceContext.newPage();
  const gus = await gusContext.newPage();
  const gusEmail = `${uniqueName("gus")}@example.com`;

  // Alice writes a page.
  await alice.goto("/register");
  await register(alice, "Alice", `${uniqueName("alice")}@example.com`);
  await alice.getByLabel("Workspace name").fill("Orbit");
  await alice.getByRole("button", { name: "Create workspace" }).click();
  await alice.getByRole("button", { name: "New page" }).click();
  await alice.getByLabel("Page title").filter({ visible: true }).fill("Roadmap");
  await expect(alice.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await alice.locator(".zeditor .z-paragraph").first().click();
  await alice.keyboard.type("Quarterly rocket budget review");
  const pageUrl = alice.url();

  // She invites Gus as a guest.
  await alice.getByRole("button", { name: "People and invites" }).click();
  await alice.getByRole("dialog").getByLabel("Email").fill(gusEmail);
  await alice.getByRole("dialog").getByLabel("Role").selectOption("guest");
  await alice.getByRole("button", { name: "Create invite link" }).click();
  const inviteLink = await alice.getByLabel(/Send this link/).inputValue();
  await alice.getByRole("button", { name: "Close", exact: true }).click();

  await gus.goto(inviteLink);
  await gus.getByRole("button", { name: "Create account" }).click();
  await register(gus, "Gus", gusEmail);
  await gus.getByRole("button", { name: "Join workspace" }).click();
  await expect(gus.getByText("Nothing is shared with you yet.")).toBeVisible();
  await expect(gus.getByRole("button", { name: "New page" })).toHaveCount(0);

  // Groups: Alice puts Gus in a group and shares a private page with the group.
  await alice.getByRole("button", { name: "New page" }).click();
  await expect(alice).not.toHaveURL(pageUrl);
  await alice.getByLabel("Page title").filter({ visible: true }).fill("Design notes");
  await alice.getByRole("button", { name: "Share" }).click();
  await alice.getByLabel("General access").selectOption("private");
  await alice.getByRole("button", { name: "Close", exact: true }).click();
  await alice.getByRole("button", { name: "People and invites" }).click();
  await alice.getByLabel("New group name").fill("Designers");
  await alice.getByRole("button", { name: "Add group" }).click();
  // The box follows the server: it is ticked once the change is saved.
  const inGroup = alice
    .getByRole("list", { name: "Members of Designers" })
    .getByLabel("Gus");
  await inGroup.click();
  await expect(inGroup).toBeChecked();
  await alice.getByRole("button", { name: "Close", exact: true }).click();
  await alice.getByRole("button", { name: "Share" }).click();
  await alice.getByLabel("Access for the group Designers").selectOption("view");
  await alice.getByRole("button", { name: "Close", exact: true }).click();
  await gus.reload();
  await expect(
    gus.getByRole("tree").getByRole("link", { name: "Design notes" }),
  ).toBeVisible();
  await alice.getByRole("button", { name: "Share" }).click();
  await alice.getByLabel("Access for the group Designers").selectOption("");
  await alice.getByRole("button", { name: "Close", exact: true }).click();
  await gus.reload();
  await expect(gus.getByText("Nothing is shared with you yet.")).toBeVisible();
  await alice.goBack();
  await expect(alice.getByLabel("Page title").filter({ visible: true })).toHaveValue(
    "Roadmap",
  );

  // Teamspaces: a private one opens on its home page, and the guest is told nothing of it.
  await alice.getByRole("button", { name: "New teamspace" }).click();
  const teamspace = alice.getByRole("dialog", { name: "New teamspace" });
  await teamspace.getByLabel("Teamspace name").fill("Leadership");
  await teamspace.getByLabel("Who can see it").selectOption("private");
  await teamspace.getByRole("button", { name: "Create teamspace" }).click();
  await expect(alice.getByLabel("Page title").filter({ visible: true })).toHaveValue(
    "Leadership",
  );
  await expect(
    alice
      .getByRole("region", { name: "Teamspaces" })
      .getByRole("link", { name: "Leadership" }),
  ).toBeVisible();
  await gus.reload();
  await expect(gus.getByText("Nothing is shared with you yet.")).toBeVisible();
  await expect(gus.getByText("Leadership")).toHaveCount(0);
  await alice.goBack();
  await expect(alice.getByLabel("Page title").filter({ visible: true })).toHaveValue(
    "Roadmap",
  );

  // Leaving the page folds the document, which makes its text searchable.
  await alice.goBack();
  await expect(alice.getByText("Pick a page from the sidebar")).toBeVisible();
  await expect(async () => {
    await alice.keyboard.press("Escape");
    await expect(await search(alice, "rocket bud")).toHaveCount(1);
  }).toPass();
  const hit = alice.getByRole("listbox", { name: "Results" }).getByRole("option").first();
  await expect(hit).toContainText("Roadmap");
  await expect(hit.locator("mark").first()).toHaveText(/rocket/i);
  // The words are in the text, not the title; Alice created the page.
  await alice.getByLabel("Titles only").check();
  await expect(alice.getByText("No pages match.")).toBeVisible();
  await alice.getByLabel("Titles only").uncheck();
  await alice.getByLabel("Created by").selectOption({ label: "Alice" });
  await expect(hit).toContainText("Roadmap");
  await alice.getByRole("combobox", { name: "Search pages" }).focus();
  // The same palette runs commands: this one opens the trash.
  await alice.getByRole("combobox", { name: "Search pages" }).fill("trash");
  const command = alice.getByRole("listbox", { name: "Commands" }).getByRole("option");
  await expect(command).toHaveText("Open trash");
  await alice.keyboard.press("Enter");
  const trash = alice.getByRole("dialog", { name: "Trash" });
  await expect(trash).toBeVisible();
  await alice.keyboard.press("Escape");
  await expect(trash).toBeHidden();
  await search(alice, "rocket bud");
  await expect(hit).toContainText("Roadmap");
  // The guest searches the same words and gets nothing: not even a title.
  await expect(await search(gus, "rocket")).toHaveCount(0);
  await expect(gus.getByText("No pages match.")).toBeVisible();
  await gus.keyboard.press("Escape");

  // Enter opens the result. Alice shares the page with Gus, view only.
  await alice.keyboard.press("Enter");
  await expect(alice).toHaveURL(pageUrl);
  await alice.getByRole("button", { name: "Share" }).click();
  await alice.getByLabel("Access for Gus").selectOption("view");
  await expect(alice.getByLabel("Access for Gus")).toHaveValue("view");
  await alice.getByLabel("General access").selectOption("private");
  await expect(alice.getByRole("dialog").getByRole("status")).toContainText(
    "Only you and the 1 person below",
  );
  await alice.getByRole("button", { name: "Close", exact: true }).click();

  await gus.reload();
  await gus.getByRole("tree").getByRole("link", { name: "Roadmap" }).click();
  await expect(gus.getByText("Quarterly rocket budget review")).toBeVisible();
  await expect(gus.getByText("View only")).toBeVisible();
  await expect(gus.getByLabel("Page title").filter({ visible: true })).not.toBeEditable();
  await expect(gus.getByRole("button", { name: "Share" })).toHaveCount(0);

  // Alice stops sharing: Gus's open page closes and says why.
  await alice.getByRole("button", { name: "Share" }).click();
  await alice.getByLabel("Access for Gus").selectOption("");
  await expect(gus.getByText("Access removed")).toBeVisible();
  await alice.getByRole("button", { name: "Close", exact: true }).click();

  // Trash and restore.
  alice.once("dialog", (dialog) => void dialog.accept());
  await alice.getByRole("button", { name: "Move Roadmap to trash" }).click();
  await expect(
    alice.getByRole("tree").getByRole("link", { name: "Roadmap" }),
  ).toHaveCount(0);
  await alice.getByRole("button", { name: "Trash", exact: true }).click();
  await alice.getByRole("button", { name: "Restore Roadmap" }).click();
  await expect(alice.getByText("The trash is empty.")).toBeVisible();
  await alice.getByRole("button", { name: "Close", exact: true }).click();
  await alice.getByRole("tree").getByRole("link", { name: "Roadmap" }).click();
  await expect(alice.getByText("Quarterly rocket budget review")).toBeVisible();

  await aliceContext.close();
  await gusContext.close();
});
