import { expect, test, type Locator } from "@playwright/test";
import { openApp } from "../support/entry.ts";

// The names box after the audit of 2026-12-11 (Quizmage `docs/research/ux-audit-2026-12-11/F-shell-and-other-tools.md`):
// typed commas separate names as pasted ones do, one name gets a message it can act on, the count stays beside an
// error, names typed twice and more teams than names are pointed out while typing (F-17), and the line being typed is
// never under the floating Generate button with the keyboard up (F-03).

const generate = (root: Locator) => root.getByRole("button", { name: "Generate teams" }).click();

test("F-17: typed commas separate names, as in a pasted list", async ({ page }) => {
  const root = await openApp(page);
  await root.locator("#names").fill("");
  await root.locator("#names").pressSequentially("Ana, Boris; Cveti");
  await expect(root.locator("[data-names-count]")).toHaveText("3 names");
  await generate(root);
  await expect(root.getByRole("article")).toHaveCount(2);
});

test("F-17: one name asks for one more instead of fewer teams", async ({ page }) => {
  const root = await openApp(page);
  await root.locator("#names").fill("Ana");
  await generate(root);
  await expect(root.getByRole("alert")).toHaveText("One name is not enough — add at least one more.");
});

test("F-17: a name over 100 characters is quoted and selected, and the count stays", async ({ page }) => {
  const root = await openApp(page);
  const long = `Alexandra${"x".repeat(100)}`;
  await root.locator("#names").fill(`Ana\n${long}\nBoris`);
  await generate(root);
  await expect(root.getByRole("alert")).toHaveText("“Alexandraxxxxxxxxxxx…” is longer than 100 characters — shorten it.");
  await expect(root.locator("[data-names-count]")).toHaveText("3 names");
  expect(await root.locator("#names").evaluate((area: HTMLTextAreaElement) => area.value.slice(area.selectionStart, area.selectionEnd))).toBe(long);
});

test("F-17: names written twice and more teams than names are pointed out while typing; nothing is refused", async ({ page }) => {
  const root = await openApp(page, { query: "teams=4" });
  const namesNote = root.locator("[data-names-note]");
  const teamsNote = root.locator("[data-teams-note]");
  await root.locator("#names").fill("Ana\nBoris\nana");
  await expect(namesNote).toHaveText("More than once: Ana. Add an initial to tell them apart.");
  await expect(teamsNote).toHaveText("4 teams need at least 4 names.");
  await root.getByRole("button", { name: "Fewer teams" }).click();
  await expect(teamsNote).toBeHidden();
  await root.locator("#names").fill("Ana\nBoris\nVesko");
  await expect(namesNote).toBeHidden();
  await generate(root);
  await expect(root.getByRole("article")).toHaveCount(3);
});

test.describe("F-03: a phone with the keyboard up (360 × 380)", () => {
  test.use({ viewport: { width: 360, height: 380 }, hasTouch: true });

  test("the line being typed stays above the Generate button, which is still reachable", async ({ page }) => {
    const root = await openApp(page);
    const area = root.locator("#names");
    await area.fill("");
    await area.click();
    for (let i = 1; i <= 14; i++) await page.keyboard.type(`Person number ${String(i)}\n`);
    await page.keyboard.type("Person number 15");
    // The caret's line is the box's last visible line (the box scrolls to it); the button must not lie over it.
    const overlap = await root.evaluate((element) => {
      const box = element.querySelector("#names")?.getBoundingClientRect();
      const button = element.querySelector(".cta-bar")?.getBoundingClientRect();
      if (box === undefined || button === undefined) return "missing";
      const lineBottom = Math.min(box.bottom, window.innerHeight);
      const lineTop = lineBottom - 24;
      return button.top < lineBottom && button.bottom > lineTop ? `button ${String(button.top)}–${String(button.bottom)} over the line ${String(lineTop)}–${String(lineBottom)}` : "none";
    });
    expect(overlap).toBe("none");
    await area.blur();
    await generate(root);
    await expect(root.getByRole("article")).toHaveCount(2);
  });
});
