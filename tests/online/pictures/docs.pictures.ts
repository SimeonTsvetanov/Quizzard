import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, type Locator, type Page, expect, test } from "@playwright/test";
import { control, stage } from "../../e2e/support/quiz-ux.ts";
import { openRoom } from "../support/host.ts";
import { joinAs, openJoinPhone } from "../support/join-page.ts";
import { openTeamsScreen, playOnline } from "../support/room-page.ts";
import { backButton, openChip, strip } from "../support/round-page.ts";

// The pictures of docs/how-to/play-online.md (`pnpm docs:images:online`, after `pnpm build`): one real game in English
// with two phones, shot at the seven moments the guide walks through, light and dark, at device scale 2 — the host at
// 1280×800, a phone at 390×844. Numbered marks are drawn on a picture where the guide's steps point at a control; the
// page's alt text and the list under it name each number. Not part of `pnpm docs:images` (that run has no room server)
// nor of `pnpm e2e:online` (the file is not a spec).

const OUT = fileURLToPath(new URL("../../../docs/images/play-online/", import.meta.url));
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ_ID = "docs-play-online";
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Pub night", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "General knowledge", defaults: DEFAULTS,
      questions: [
        { id: "q1", kind: "text", prompt: "Which planet is called the Red Planet?", answer: { type: "choice", options: [{ id: "a", text: "Venus" }, { id: "b", text: "Mars" }, { id: "c", text: "Jupiter" }, { id: "d", text: "Saturn" }], correct: ["b"] } },
        { id: "q2", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
      ],
    }],
  },
};
/** The marking buttons, by their labels. */
const RIGHT = "Right";
const WRONG = "Wrong";
const TEAMS = [{ name: "Smarty Pints", hero: "wizard", river: "The Seine" }, { name: "Quiz Pro Quo", hero: "duck", river: "the Thames" }] as const;

/** A control to mark: at its top left corner, or at its top right one (`end`) where a label stands above its left. */
type Marked = Locator | { readonly control: Locator; readonly end: true };

/** Draws a numbered mark at a top corner of each control, in the order given (1, 2, 3…). */
async function mark(page: Page, controls: readonly Marked[]): Promise<void> {
  const spots: { x: number; y: number }[] = [];
  for (const one of controls) {
    const isEnd = "end" in one;
    const box = await (isEnd ? one.control : one).first().boundingBox();
    if (box === null) throw new Error("A control to mark is not on the page.");
    spots.push({ x: isEnd ? box.x + box.width : box.x, y: box.y });
  }
  await page.evaluate((list) => {
    for (const [index, spot] of list.entries()) {
      const badge = document.createElement("div");
      badge.dataset["docsMark"] = "";
      badge.textContent = String(index + 1);
      const left = Math.min(innerWidth - 30, Math.max(2, spot.x - 14));
      badge.style.cssText = `position:fixed;z-index:2147483647;left:${String(left)}px;top:${String(Math.max(2, spot.y - 14))}px;width:28px;height:28px;border-radius:50%;background:#c2410c;color:#fff;font:700 16px/28px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(0,0,0,.45);pointer-events:none`;
      document.body.append(badge);
    }
  }, spots);
}

/** Writes one picture (with its marks), then takes the marks off again. */
async function shoot(page: Page, name: string, theme: Theme): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}${name}-${theme}.png`, animations: "disabled", caret: "hide" });
  await page.evaluate(() => { for (const badge of document.querySelectorAll("[data-docs-mark]")) badge.remove(); });
}

/** The local test address on the stage reads as the site's: a reader types what the picture shows. */
async function sayLiveAddress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.nodeValue !== null && /localhost:\d+\/join/.test(node.nodeValue)) node.nodeValue = node.nodeValue.replace(/localhost:\d+\/join/g, "quizmage.com/join");
    }
  });
}

async function hostPage(browser: Browser, theme: Theme): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce", locale: "en-GB" });
  return context.newPage();
}

for (const theme of THEMES) {
  test(`docs/how-to/play-online.md · ${theme}`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const page = await hostPage(browser, theme);
    await openTeamsScreen(page, QUIZ);
    await mark(page, [playOnline(page)]);
    await shoot(page, "offer", theme);

    const pin = await openRoom(page, QUIZ_ID);
    const phones: Page[] = [];
    for (const [index, team] of TEAMS.entries()) {
      const { page: phone } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${pin}`, width: 390, height: 844, colorScheme: theme });
      await phone.emulateMedia({ reducedMotion: "reduce" });
      if (index === 0) {
        await phone.getByLabel("Team name").fill(team.name);
        await phone.locator(`.join-hero:has([data-hero="${team.hero}"])`).click();
        await mark(phone, [{ control: phone.getByLabel("Team name"), end: true }, { control: phone.locator(`.join-hero:has([data-hero="${team.hero}"])`), end: true }, { control: phone.getByRole("button", { name: "Join the game" }), end: true }]);
        await shoot(phone, "join", theme);
      }
      await joinAs(phone, team.name, team.hero);
      phones.push(phone);
    }
    const [first, second] = phones;
    if (first === undefined || second === undefined) throw new Error("Two phones play.");

    const lobby = stage(page).locator('[data-view="lobby"]');
    await expect(lobby).toContainText("2 of 13 teams");
    await sayLiveAddress(page);
    await mark(page, [lobby.locator("svg, canvas, img").last(), lobby.getByText(pin.slice(0, 3)).last(), lobby.locator("input").first(), control(page, "next")]);
    await shoot(page, "lobby", theme);

    // Question 1 (tapped): the first phone picks Mars, the second Venus.
    await expect(async () => {
      if (!(await first.getByText("Which planet is called the Red Planet?").isVisible())) await control(page, "next").click();
      await expect(first.getByText("Which planet is called the Red Planet?")).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    await first.getByRole("button", { name: /Mars/ }).or(first.getByText("Mars", { exact: true })).first().click();
    await second.getByRole("button", { name: /Venus/ }).or(second.getByText("Venus", { exact: true })).first().click();
    await shoot(first, "answer", theme);
    await shoot(page, "question", theme);

    // Question 2 (typed): each phone writes its river.
    await expect(async () => {
      if (!(await first.getByText("Which river flows through Paris?").isVisible())) await control(page, "next").click();
      await expect(first.getByText("Which river flows through Paris?")).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    for (const [index, phone] of phones.entries()) {
      await phone.locator(".join-page input:visible").first().fill(TEAMS[index]?.river ?? "");
      await phone.getByRole("button", { name: "Save" }).click();
    }
    await expect(stage(page)).toContainText(/Everyone has answered|2 of 2/);

    // Back to question 1 while question 2 is on: the round's questions, the answer given, the way back.
    await openChip(first, { no: 1, text: "Which planet is called the Red Planet?" });
    await mark(first, [strip(first), first.locator(".join-option").filter({ hasText: "Mars" }), backButton(first)]);
    await shoot(first, "earlier", theme);
    await backButton(first).click();

    // The score screen of the typed question: one row for each team.
    await expect(async () => {
      const rows = stage(page).locator(".qp-mark-row");
      if (!(await stage(page).getByText("Which river flows through Paris?").isVisible()) || (await rows.count()) === 0) await control(page, "next").click();
      await expect(stage(page).locator(".qp-mark-view")).toContainText("Which river flows through Paris?", { timeout: 1_500 });
      await expect(rows.first()).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    const row = stage(page).locator(".qp-mark-row").filter({ hasText: "the Thames" });
    await mark(page, [row, row.getByRole("button").first(), control(page, "next")]);
    await shoot(page, "marking", theme);
    await stage(page).locator(".qp-mark-row").filter({ hasText: "The Seine" }).getByRole("button", { name: RIGHT }).click();
    await row.getByRole("button", { name: WRONG }).click();

    // The round's points on the phone.
    await expect(async () => {
      if (!(await first.getByText("your points").isVisible())) await control(page, "next").click();
      await expect(first.locator("h1")).toContainText("your points", { timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    await shoot(first, "points", theme);
    await page.context().close();
  });
}
