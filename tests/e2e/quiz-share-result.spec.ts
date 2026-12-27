import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { app as config, type AppConfig } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { pressExport, tool } from "./support/quiz-desk.ts";

// Moni's two reports of 2026-12-14 from his phone (DECISIONS 2026-12-14). (1) "Share result" hands over one text —
// "🏆 „Тест“ — крайно класиране", the medals, "🧙 Изиграно с Quizmage" and the link alone on the last line — with no
// title (Messenger printed the quiz's name a second time) and no separate url (glued to the last team's line), in the
// app (the shell's share; its Copy fallback copies the same text) and in the exported one-file quiz. (2) The title slide's
// hint names the words of the main button under it ("Start", not "Next"), at 320, 360 and 1280 px in en, bg and de;
// where the button shows its mark alone, the hint shows that mark. `SHOTS=<dir>` saves the title slides as pictures.
const app: AppConfig = config;
type Lang = "en" | "bg" | "de";
const LANGS: readonly Lang[] = ["en", "bg", "de"];
const NAMES: Readonly<Record<Lang, string>> = { en: "Test", bg: "Тест", de: "Test" };
/** The app's address in the quiz's language: a shared result leads there. */
const linkOf = (lang: Lang): string => `https://quizmage.com/${lang === "en" ? "" : `${lang}/`}`;

const root = (page: Page): Locator => page.locator('[data-miniapp="quiz"]');
const shown = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"] .qp-view');

/** A one-round quiz in `lang` named as in Moni's report. */
function quizIn(lang: Lang): object {
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: {
      id: `share-${lang}`, name: NAMES[lang], createdAt: "2026-12-14T10:00:00.000Z", updatedAt: "2026-12-14T10:00:00.000Z", language: lang, settings: { teams: 2 },
      rounds: [{
        id: "r1", kind: "standard", name: "R1", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
        questions: [{ id: "r1q", kind: "text", prompt: "Q?", answer: { type: "open", text: "A" } }],
      }],
    },
  };
}

/** Moni's game: Stichy 2 points, B1 1 point, on the title screen. */
const GAME = {
  v: 1, index: 0, step: 0, nextTeam: 3, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 },
  teams: [{ id: "t1", name: "Stichy" }, { id: "t2", name: "B1" }], scores: { r1: { t1: 2, t2: 1 } },
};

/** Records what the page shares and copies, instead of the device's sheet (`share` left out = a browser without one). */
async function recordSharing(context: BrowserContext, { hasSheet }: { hasSheet: boolean }): Promise<void> {
  await context.addInitScript((sheet) => {
    const record = (kind: string, value: unknown): void => {
      const list = JSON.parse(sessionStorage.getItem("shared") ?? "[]") as unknown[];
      sessionStorage.setItem("shared", JSON.stringify([...list, { kind, value }]));
    };
    Object.defineProperty(navigator, "share", { configurable: true, value: sheet ? (data: unknown) => { record("share", data); return Promise.resolve(); } : undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (text: string) => { record("copy", text); return Promise.resolve(); } } });
  }, hasSheet);
}

const sharedOf = (page: Page): Promise<{ kind: string; value: unknown }[]> =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("shared") ?? "[]") as { kind: string; value: unknown }[]);

/** Puts the quiz and the game in place and opens the quiz's page (Play, Export). */
async function openQuiz(page: Page, lang: Lang, game: object | null): Promise<void> {
  await page.goto(`./${languagePath(app, lang)}#/quiz`);
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [quizIn(lang)]);
  if (game !== null) await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.share-${lang}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
}

/** {@link openQuiz}, then plays it: the game's title screen. */
async function playSaved(page: Page, lang: Lang, game: object | null): Promise<void> {
  await openQuiz(page, lang, game);
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
}

/** Jumps to the final screen by the menu. */
async function toFinal(page: Page): Promise<void> {
  await page.keyboard.press("KeyM");
  await page.locator('[data-dialog="menu"] [data-jump-screen="final"]').click();
  await expect(shown(page)).toHaveAttribute("data-view", "final");
}

/** The shapes an icon draws: each part's attributes, to tell one mark from another. */
const shapes = (svg: Locator): Promise<string[]> =>
  svg.evaluate((element) => Array.from(element.querySelectorAll("*"), (part) => Array.from(part.attributes, (attribute) => `${attribute.name}=${attribute.value}`).join(" ")));

/** One text: the quiz's name once, in its heading; the closing line, then the link alone on the last line. */
function expectOneText(text: string, lang: Lang): void {
  const name = NAMES[lang];
  const lines = text.split("\n");
  expect(text.split(name)).toHaveLength(2);
  expect(lines[0]).toMatch(new RegExp(`^🏆 .${name}. — `, "u"));
  expect(lines.at(-1)).toBe(linkOf(lang));
  expect(lines.at(-2)).toMatch(/^🧙 /u);
}

test.describe("Share result", () => {
  for (const lang of LANGS) {
    test(`hands the device's sheet one text with no title and no link beside it (${lang})`, async ({ page, context }) => {
      await recordSharing(context, { hasSheet: true });
      await playSaved(page, lang, GAME);
      await toFinal(page);
      await shown(page).locator("[data-final-share]").click();
      await expect.poll(async () => (await sharedOf(page)).length).toBe(1);
      const [shared] = await sharedOf(page);
      expect(shared?.kind).toBe("share");
      const payload = shared?.value as Record<string, string>;
      expect(Object.keys(payload)).toEqual(["text"]);
      expectOneText(payload["text"] ?? "", lang);
      expect(payload["text"]).toContain("\n\n🥇 Stichy — 2 ");
      expect(payload["text"]).toContain("\n🥈 B1 — 1 ");
    });
  }

  test("without a sheet, Copy copies the same text", async ({ page, context }) => {
    await recordSharing(context, { hasSheet: false });
    await playSaved(page, "bg", GAME);
    await toFinal(page);
    await shown(page).locator("[data-final-share]").click();
    await page.locator('dialog[data-dialog="share"][open]').getByRole("button", { name: "Копирай" }).click();
    await expect.poll(async () => (await sharedOf(page)).length).toBe(1);
    const [copied] = await sharedOf(page);
    expect(copied?.kind).toBe("copy");
    expect(copied?.value).toBe(`🏆 „Тест“ — крайно класиране\n\n🥇 Stichy — 2 точки\n🥈 B1 — 1 точка\n\n🧙 Изиграно с Quizmage\n${linkOf("bg")}`);
  });

  test("the exported one-file quiz hands over the same kind of text", async ({ page, browser, isMobile }, testInfo) => {
    await openQuiz(page, "bg", null);
    const download = page.waitForEvent("download");
    await pressExport(page);
    const path = testInfo.outputPath("share.html");
    await (await download).saveAs(path);
    const context = await browser.newContext({ offline: true, ...(isMobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}) });
    await recordSharing(context, { hasSheet: true });
    const file = await context.newPage();
    await file.goto(pathToFileURL(path).href);
    await expect(file.locator('.qp-stage[data-stage="live"] .qp-view')).toHaveAttribute("data-view", "title");
    await toFinal(file);
    await file.locator('.qp-stage[data-stage="live"] [data-final-share]').click();
    await expect.poll(async () => (await sharedOf(file)).length).toBe(1);
    const payload = (await sharedOf(file))[0]?.value as Record<string, string>;
    expect(Object.keys(payload)).toEqual(["text"]);
    expectOneText(payload["text"] ?? "", "bg");
    await context.close();
  });
});

test.describe("the title slide's hint", () => {
  for (const lang of LANGS) {
    test(`names the main button's own words, or shows its mark where the button does, at 320, 360 and 1280 px (${lang})`, async ({ page }) => {
      await playSaved(page, lang, null);
      for (const width of [320, 360, 1280]) {
        await page.setViewportSize({ width, height: width === 1280 ? 720 : 640 });
        const button = page.locator(".qp-bar [data-primary]");
        const hint = shown(page).locator(".qp-hint");
        const label = await button.getAttribute("aria-label");
        // The hint's words (for a screen reader too) name the button's words, quotes and all.
        expect([...((await hint.textContent()) ?? "").matchAll(/[„“]([^“”]+)[“”]/gu)].map((match) => match[1])).toEqual([label]);
        // Where the button shows its mark alone (ui/bar-words.ts: at 320 px, and 340 px in Bulgarian), the hint shows that
        // same mark in place of the words; elsewhere the words, as the button does. Read in one frame, after the bar's
        // words were fitted to the new width (a ResizeObserver).
        const seen = await page.evaluate(() => new Promise<{ isMarkOnly: boolean; hasHintMark: boolean; hasButtonWords: boolean; hintWordsWidth: number }>((resolve) => {
          requestAnimationFrame(() => { requestAnimationFrame(() => {
            const primary = document.querySelector(".qp-bar [data-primary]");
            const shows = (element: Element | null | undefined): boolean => element instanceof HTMLElement && element.checkVisibility();
            resolve({
              isMarkOnly: primary?.hasAttribute("data-mark-only") === true,
              hasHintMark: shows(document.querySelector('.qp-stage[data-stage="live"] .qp-hint-mark')),
              hasButtonWords: shows(primary?.querySelector(".qp-bar-words")),
              hintWordsWidth: document.querySelector('.qp-stage[data-stage="live"] .qp-hint-words')?.getBoundingClientRect().width ?? 0,
            });
          }); });
        }));
        const { isMarkOnly } = seen;
        expect(seen).toEqual({ isMarkOnly, hasHintMark: isMarkOnly, hasButtonWords: !isMarkOnly, hintWordsWidth: seen.hintWordsWidth });
        if (isMarkOnly) expect(seen.hintWordsWidth).toBeLessThanOrEqual(1);
        else expect(seen.hintWordsWidth).toBeGreaterThan(20);
        expect(await shapes(hint.locator(".qp-hint-mark svg"))).toEqual(await shapes(button.locator("svg").first()));
        if (width === 1280) expect(isMarkOnly).toBe(false);
        const dir = process.env["SHOTS"];
        if (dir !== undefined) {
          mkdirSync(dir, { recursive: true });
          // The title's entrance has played out (endless loops aside).
          await shown(page).evaluate((view) => Promise.all(view.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getTiming().iterations !== Infinity).map((animation) => animation.finished)));
          await page.screenshot({ path: `${dir}/title-${lang}-${String(width)}.png` });
        }
      }
    });
  }

  test("names the button again once a black screen, under which the language changed, lifts — words and mark (320 px)", async ({ page }) => {
    // The title is drawn anew in the new language under the black screen, and not again when it lifts.
    await playSaved(page, "en", null);
    await page.setViewportSize({ width: 320, height: 640 });
    const button = page.locator(".qp-bar [data-primary]");
    await page.keyboard.press("KeyB");
    await page.keyboard.press("KeyM");
    await page.locator('[data-dialog="menu"] [data-lang="bg"]').click();
    // Under the black screen the button only uncovers the stage: "Напред" (Next).
    await expect(button).toHaveAttribute("aria-label", "Напред");
    await button.click();
    await expect(button).toHaveAttribute("aria-label", "Начало");
    await expect(button).toHaveAttribute("data-mark-only", "");
    const hint = shown(page).locator(".qp-hint");
    expect([...((await hint.textContent()) ?? "").matchAll(/[„“]([^“”]+)[“”]/gu)].map((match) => match[1])).toEqual(["Начало"]);
    await expect(hint.locator(".qp-hint-mark")).toBeVisible();
    expect(await shapes(hint.locator(".qp-hint-mark svg"))).toEqual(await shapes(button.locator("svg").first()));
  });
});
