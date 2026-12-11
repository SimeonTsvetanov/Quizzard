import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { app } from "../../app.config.ts";

// The shell's menus with the tools in them (PLAN T-15/T-16; Moni 2026-11-22: "all menus filled in"):
// Help has a section per tool, Settings lists each tool's saved data with its own Clear, Export and
// Import carry the tools' data, and Share app names Quizmage.
const TEAMS_PREFIX = "quizzard-teams:v1:";
const settings = (page: Page) => page.locator('dialog[data-dialog="settings"][open]');
const namesBox = (page: Page) => page.locator('[data-miniapp="teams"] #names');
const teamsKeys = (page: Page) =>
  page.evaluate(
    (prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
    TEAMS_PREFIX,
  );

/** Types a list in Teams and waits until it is saved. */
async function saveTeamsList(page: Page): Promise<void> {
  await page.goto("./#/teams");
  await namesBox(page).fill("Ana\nBoris\nChen\nDana");
  await page
    .locator('[data-miniapp="teams"]')
    .getByRole("button", { name: "Generate teams" })
    .click();
  await expect.poll(() => teamsKeys(page)).toContain(`${TEAMS_PREFIX}names`);
}

async function openSettingsFromMenu(page: Page): Promise<void> {
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="settings"]').click();
  await expect(settings(page)).toBeVisible();
}

test("Help has a section for Teams and for Scores, in English and Bulgarian", async ({ page }) => {
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await expect(help.locator('[data-help-tool="teams"] summary')).toHaveText(
    "Teams — how to use it",
  );
  await expect(help.locator('[data-help-tool="scores"] summary')).toHaveText(
    "Scores — how to use it",
  );
  await help.locator('[data-help-tool="teams"] summary').click();
  await expect(help.locator('[data-help-tool="teams"]')).toContainText("Generate teams");

  await page.evaluate(() => {
    localStorage.setItem("quizzard:v1:lang", '"bg"');
  });
  await page.goto("./");
  await page.goto("./#help");
  await expect(help.locator('[data-help-tool="teams"] summary')).toHaveText(
    "Отбори — как се ползва",
  );
  await expect(help.locator('[data-help-tool="scores"] summary')).toHaveText(
    "Точки — как се ползва",
  );
});

test("Help opened inside a tool starts with that tool's section, open", async ({ page }) => {
  await page.goto("./#/scores");
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="help"]').click();
  const first = page.locator('dialog[data-dialog="help"][open] .help-section').first();
  await expect(first).toHaveAttribute("data-help-tool", "scores");
  await expect(first).toHaveAttribute("open", "");
});

test("Settings lists each tool's saved data; clearing Teams empties Teams only", async ({
  page,
}) => {
  await saveTeamsList(page);
  await page.evaluate(() => {
    localStorage.setItem(
      "quizzard-scores:v1:state",
      '{"players":[],"lastUpdated":"2026-11-23T10:00:00.000Z","version":2}',
    );
    localStorage.setItem("teamsync-random-team-generator:v1:names", '"TeamSync list"');
    localStorage.setItem("other-app:v1:note", "keep me");
  });
  await openSettingsFromMenu(page);
  const teamsRow = settings(page).locator('[data-area="teams"]');
  await expect(teamsRow).toContainText("Teams");
  await expect(teamsRow.locator(".row-value")).not.toHaveText("Nothing saved");
  await expect(settings(page).locator('[data-area="scores"] .row-value')).not.toHaveText(
    "Nothing saved",
  );
  await expect(settings(page).locator(`[data-area="${app.id}"]`)).toContainText(
    "Quizmage settings",
  );

  await teamsRow.getByRole("button", { name: "Clear Teams data" }).click();
  const alert = page.getByRole("alertdialog", { name: "Delete Teams data?" });
  await alert.getByRole("button", { name: "Delete" }).click();

  await expect(settings(page).locator('[data-area="teams"] .row-value')).toHaveText(
    "Nothing saved",
  );
  await expect(settings(page).locator('[data-area="teams"] button')).toHaveCount(0);
  expect(await teamsKeys(page)).toEqual([]);
  // Scores, the TeamSync site's own list and a foreign key stay.
  expect(
    await page.evaluate(() => [
      localStorage.getItem("quizzard-scores:v1:state") !== null,
      localStorage.getItem("teamsync-random-team-generator:v1:names"),
      localStorage.getItem("other-app:v1:note"),
    ]),
  ).toEqual([true, '"TeamSync list"', "keep me"]);
  // The open screen came back empty and did not save its old list again.
  await settings(page).getByRole("button", { name: "Close" }).click();
  await expect(namesBox(page)).toHaveValue("");
  expect(await teamsKeys(page)).toEqual([]);
});

test("Export holds the tools' data and Import brings it back", async ({ page }) => {
  await saveTeamsList(page);
  const saved = await page.evaluate(
    (prefix) =>
      Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith(prefix))),
    TEAMS_PREFIX,
  );
  await openSettingsFromMenu(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    settings(page).getByRole("button", { name: "Export my data" }).click(),
  ]);
  const path = await download.path();
  const file = JSON.parse(await readFile(path, "utf8")) as {
    app: string;
    tools: Record<string, Record<string, string>>;
  };
  expect(file.app).toBe(app.id);
  expect(file.tools["teams"]).toEqual(saved);
  expect(Object.keys(file.tools)).toEqual(["teams", "scores", "sheet", "quiz"]); // quiz: its (empty) localStorage area; quizzes are not in this file

  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.goto("./");
  await page.goto("./#settings");
  // A forged entry outside the tool's area must not be written.
  const forged = {
    ...file,
    tools: { ...file.tools, teams: { ...file.tools["teams"], "other-app:v1:x": "nope" } },
  };
  await settings(page)
    .locator('input[type="file"]')
    .setInputFiles({
      name: "quizzard-data.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(forged)),
    });
  await page.getByRole("alertdialog").getByRole("button", { name: "Replace" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (prefix) =>
          Object.fromEntries(
            Object.entries(localStorage).filter(([key]) => key.startsWith(prefix)),
          ),
        TEAMS_PREFIX,
      ),
    )
    .toEqual(saved);
  expect(await page.evaluate(() => localStorage.getItem("other-app:v1:x"))).toBeNull();
  await page.goto("./#/teams");
  await expect(namesBox(page)).toHaveValue("Ana\nBoris\nChen\nDana");
});

// Audit 2026-12-11 F-06, F-10, F-11: the backup says what it leaves out, Export says what it saved, a file that cannot
// be imported is answered at once (nothing asked), and Clear my data says the quizzes go too.
test("Export names its file and size, says quizzes are not in it; a wrong file is refused without asking", async ({ page }) => {
  await page.goto("./#settings");
  await expect(settings(page)).toContainText("Your quizzes are not in it");
  await expect(settings(page)).toContainText("Save quiz file");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    settings(page).getByRole("button", { name: "Export my data" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^${app.id}-data-\\d{4}-\\d{2}-\\d{2}\\.json$`));
  await expect(page.locator("[data-toasts]").getByText(`Saved “${download.suggestedFilename()}”`)).toBeVisible();

  for (const [contents, message] of [
    ["not json", "Import failed — the file could not be read."],
    [JSON.stringify({ app: "someone-else", prefs: {}, tools: {} }), `This file isn't an export from ${app.name}.`],
  ] as const) {
    await settings(page)
      .locator('input[type="file"]')
      .setInputFiles({ name: "data.json", mimeType: "application/json", buffer: Buffer.from(contents) });
    await expect(page.locator("[data-toasts]").getByText(message)).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  }

  await settings(page).getByRole("button", { name: "Clear my data" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("and the quizzes, which an export does not keep");
});

// Audit 2026-12-11 F-07: all sections open made a desktop Help 18,000 px tall with no way to see what is in it.
test("Help on a wide screen opens one section; the rest is a list of titles", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await expect(help.locator("details.help-section").nth(3)).toBeAttached();
  await expect(help.locator("details.help-section[open]")).toHaveCount(1);
  const body = help.locator(".sheet-body");
  expect(await body.evaluate((element) => element.scrollHeight)).toBeLessThan(4 * 900);

  // Inside a tool its own section is the open one.
  await page.goto("about:blank");
  await page.goto("./#/scores");
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="help"]').click();
  await expect(help.locator('[data-help-tool="scores"]')).toHaveAttribute("open", "");
  await expect(help.locator("details.help-section[open]")).toHaveCount(1);
});

// Audit 2026-12-11 F-05: the changelog is written in English only; a page in another language says so and marks it.
test("What's new on the Bulgarian page says its lines are in English and marks them so", async ({ page }) => {
  await page.goto("./bg/#whats-new");
  const sheet = page.locator('dialog[data-dialog="whats-new"][open]');
  await expect(sheet.locator(".policy-note")).toHaveText("„Какво ново“ е на английски.");
  const versions = sheet.locator('section[lang="en"]');
  expect(await versions.count()).toBeGreaterThan(0);
  await expect(sheet.locator("section:not([lang])")).toHaveCount(0);

  await page.goto("./#whats-new");
  await expect(sheet.locator(".policy-note")).toHaveCount(0);
});

test("Share app says Quizmage and gives the Quizmage link", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: unknown) => {
        (window as unknown as { shared: unknown }).shared = data;
        return Promise.resolve();
      },
    });
  });
  await page.goto("./");
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="share"]').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shared?: unknown }).shared))
    .toEqual({ title: app.name, text: `${app.name} — ${app.tagline}`, url: app.url });
});

// Audit 2026-12-11 F-12: what sending does is said first, the technical details are opt-in and shown, the one way to
// send looks like the main action, and an email address is offered to people without a GitHub account.
test("Report a problem says up front it becomes a public GitHub issue and adds only the details ticked", async ({ page }) => {
  await page.goto("./#report");
  const report = page.locator('dialog[data-dialog="report"][open]');
  await expect(report.locator(".report-intro")).toHaveText(
    "Your report becomes a public issue on GitHub that anyone can read. Sending opens GitHub — a free GitHub account is needed.",
  );
  // No email field: without a webhook nothing could be sent to it.
  await expect(report.locator('input[type="email"]')).toHaveCount(0);
  const support = app.contact.support;
  await expect(report.getByRole("link", { name: support })).toHaveAttribute("href", `mailto:${support}`);

  const details = report.locator("fieldset.diag");
  await expect(details.locator("legend")).toBeVisible();
  const boxes = details.locator('input[type="checkbox"]');
  expect(await boxes.count()).toBeGreaterThan(1);
  await expect(details.locator('input[name="d-app"]')).toBeChecked();
  await expect(details.locator('input:checked')).toHaveCount(1);

  const github = report.locator("a.button");
  await expect(github).toHaveClass(/button--primary/);
  await report.locator('input[name="title"]').fill("Tiles overlap");
  await report.locator('textarea[name="text"]').fill("On my phone");
  const issue = new URL((await github.getAttribute("href")) ?? "");
  expect(issue.searchParams.get("title")).toBe("[Problem] Tiles overlap");
  const body = issue.searchParams.get("body") ?? "";
  expect(body).toContain("On my phone");
  expect(body).toContain(`app: ${app.name}`);
  expect(body).not.toContain("browser:");
  await details.locator('input[type="checkbox"]').nth(1).check();
  const ticked = await details.locator('input[type="checkbox"]').nth(1).evaluate((box) => (box.parentElement?.textContent ?? "").split(":")[0] ?? "");
  expect(new URL((await github.getAttribute("href")) ?? "").searchParams.get("body")).toContain(`${ticked}:`);
});

// Moni 2026-11-23: a dialog opened from the menu needs a way back to the menu, and closing it
// must leave the menu open instead of dropping two steps back to the screen.
test("a dialog opened from the menu has Back to menu; Back, ✕ and Escape all return to the open menu", async ({
  page,
}) => {
  await page.goto("./#/teams");
  const menu = page.locator("dialog[data-menu]");
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="help"]').click();
  const help = page.locator('dialog[data-dialog="help"][open]');
  await expect(help).toBeVisible();
  await expect(menu).not.toHaveAttribute("open", "");
  await help.getByRole("button", { name: "Back to menu" }).click();
  await expect(help).toHaveCount(0);
  await expect(menu).toHaveAttribute("open", "");
  await expect(page.locator('[data-menu] [data-action="help"]')).toBeFocused();

  await page.locator('[data-menu] [data-action="about"]').click();
  const about = page.locator('dialog[data-dialog="about"][open]');
  await about.getByRole("button", { name: "Close" }).click();
  await expect(menu).toHaveAttribute("open", "");

  await page.locator('[data-menu] [data-action="whats-new"]').click();
  await expect(page.locator('dialog[data-dialog="whats-new"][open]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('dialog[data-dialog="whats-new"]')).toHaveCount(0);
  await expect(menu).toHaveAttribute("open", "");
  // Leaving the menu itself goes back to the tool (Escape: the desktop menu has no Close button).
  await page.keyboard.press("Escape");
  await expect(menu).not.toHaveAttribute("open", "");
  await expect(page.locator('[data-miniapp="teams"]')).toBeVisible();
});

test("Settings opened from the menu keeps its way back after it redraws itself (language change)", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="settings"]').click();
  await settings(page).locator('label[for="lang-bg"]').click();
  await expect(settings(page).locator("h2")).toHaveText("Настройки");
  await settings(page).getByRole("button", { name: "Назад към менюто" }).click();
  await expect(page.locator("dialog[data-menu]")).toHaveAttribute("open", "");
});

test("a dialog opened by a link (not from the menu) has no Back and closes to the screen", async ({
  page,
}) => {
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await expect(help).toBeVisible();
  await expect(help.getByRole("button", { name: "Back to menu" })).toHaveCount(0);
  await help.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("dialog[data-menu]")).not.toHaveAttribute("open", "");
});
