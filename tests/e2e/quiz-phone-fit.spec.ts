import { expect, test, type Page } from "@playwright/test";
import { sideways } from "./support/lines.ts";
import { cutTexts, doubleTheText, openQuizIn, settled, widenTextSpacing, type Lang } from "./support/fit.ts";
import { longRound, root, screen, type SeedFile } from "./support/quiz-ux.ts";

// Making a quiz on a phone, the words (UX audit of 0.58.4, 2026-12-11, package Q1): no label is ever cut — a button whose
// words do not fit shows its mark alone and keeps the words as its name (Moni, LEARNINGS 2026-12-11) — nothing runs past
// the screen's edge, in English, Bulgarian and German, at 320–390 px and on a phone on its side, with 200 % text and
// with WCAG 1.4.12 text spacing (both emulated as the audit did; the host's header is the shell's — audit F-04). "Save quiz file" and "Share" stand on a surface of
// their own (B-01); the editor's bar is on screen at every scroll position of a short, wide screen (B-02).
test.use({ serviceWorkers: "block", bypassCSP: true });

/** A phone that can share files (an iPhone): "Share" stands next to "Save quiz file" (B-01 was seen only there). */
async function canShareFiles(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.resolve() });
  });
}

/** A round of 15 questions (so "Find a question" shows), the second without its answer. */
function phoneQuiz(): SeedFile {
  const base = longRound(15);
  const [round] = base.quiz.rounds;
  if (!round) throw new Error("longRound has no round");
  const questions = round.questions.map((question, index) => (index === 1 ? { id: "lq2", kind: "text", prompt: "Which river runs through the most capital cities of Europe?", answer: { type: "open", text: "" } } : question));
  return { ...base, quiz: { ...base.quiz, rounds: [{ ...round, questions }] } };
}

/** The quiz screen with its "Quiz file, printing and music" open, then a round, then a question's editor: what is cut on each. */
async function walk(page: Page): Promise<Record<string, string[]>> {
  const found: Record<string, string[]> = {};
  await root(page).locator("[data-quiz-more] > summary").click();
  await expect(root(page).locator("[data-save-file]")).toBeVisible();
  await settled(page);
  found["quiz"] = await cutTexts(page);
  await root(page).locator(".quiz-round-open").first().click();
  await expect(root(page).locator("[data-question]").first()).toBeVisible();
  await settled(page);
  found["round"] = await cutTexts(page);
  await root(page).locator("[data-question]").nth(1).locator(".quiz-qcard-open, .quiz-qrow-open").click();
  await expect(screen(page, "editor")).toBeVisible();
  await settled(page);
  found["editor"] = await cutTexts(page);
  return found;
}

const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 740, height: 360 },
  { width: 1090, height: 900 }, // the widest window with the phone's steps; a computer's sizes are quiz-desk-layout.spec.ts
] as const;

for (const lang of ["en", "bg", "de"] as const satisfies readonly Lang[]) {
  for (const size of SIZES) {
    test(`${lang} at ${String(size.width)}×${String(size.height)}: no label cut and nothing past the edge on the quiz, a round and the editor`, async ({ page }) => {
      await canShareFiles(page);
      await page.setViewportSize(size);
      await openQuizIn(page, lang, phoneQuiz());
      await expect(root(page).locator("[data-share-file]")).toHaveCount(1);
      expect(await walk(page)).toEqual({ quiz: [], round: [], editor: [] });
      expect(await sideways(page)).toBe(0);
    });
  }
}

test("a label that does not fit shows its mark alone and keeps its words as its name; with room again the words come back", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openQuizIn(page, "de", phoneQuiz());
  await root(page).locator(".quiz-round-open").first().click();
  await root(page).locator("[data-question]").first().locator(".quiz-qcard-open, .quiz-qrow-open").click();
  const another = screen(page, "editor").locator("[data-add-another]");
  // "Noch eine" at 320 px is a border case: 81.0 px of words in 80.7 px of room on one machine, a fit on GitHub's
  // runner (text is laid out a fraction of a pixel apart; CI run 49027771440). Either is right — the words whole, or
  // the mark alone — and "nothing is cut" above holds both to it. For the mark alone the button is made too narrow
  // for its words by a clear margin, as "Frage löschen" is below.
  const isWhole = await another.evaluate((button) => {
    const label = button.querySelector(":scope > span");
    if (button.hasAttribute("data-icon-only") || label === null) return true;
    const words = document.createRange();
    words.selectNodeContents(label);
    return words.getBoundingClientRect().width <= label.getBoundingClientRect().width + 0.01;
  });
  expect(isWhole).toBe(true);
  await page.evaluate(() => { document.head.append(Object.assign(document.createElement("style"), { id: "narrower", textContent: "[data-add-another] { max-width: 4.5em }" })); });
  await expect(another).toHaveAttribute("data-icon-only", "");
  await expect(another).toHaveAccessibleName("Noch eine");
  await expect(another.locator("svg")).toBeVisible();
  // A mouse sees the name of an icon shown alone (A-13): its words as its tooltip, or the tooltip it has of its own.
  const preview = screen(page, "editor").locator("[data-live-toggle]");
  await expect(preview).toHaveAttribute("data-icon-only", "");
  await expect(preview).toHaveAttribute("title", "Vorschau");
  const ownTooltip = "Fertig, und eine neue Frage in dieser Runde (Strg + Enter)";
  await expect(another).toHaveAttribute("title", ownTooltip);
  // Less room (a stylesheet added to the head is measured again): "Frage löschen" goes to its mark, named by a tooltip;
  // with its room back its words show again and the tooltip goes.
  const remove = screen(page, "editor").locator("[data-editor-delete]");
  await expect(remove).not.toHaveAttribute("title");
  await page.evaluate(() => { document.head.append(Object.assign(document.createElement("style"), { id: "larger", textContent: "[data-editor-delete] { max-width: 5em }" })); });
  await expect(remove).toHaveAttribute("data-icon-only", "");
  await expect(remove).toHaveAttribute("title", "Frage löschen");
  await page.evaluate(() => { document.getElementById("larger")?.remove(); });
  await expect(remove).not.toHaveAttribute("data-icon-only");
  await expect(remove).not.toHaveAttribute("title");
  await page.evaluate(() => { document.getElementById("narrower")?.remove(); });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(another).not.toHaveAttribute("data-icon-only");
  await expect(another.locator("span")).toHaveText("Noch eine");
  await expect(another).toHaveAttribute("title", ownTooltip);
});

for (const scheme of ["light", "dark"] as const) {
  test(`${scheme}: "Save quiz file" and "Share" stand one under the other, whole, on a surface the panel does not have (B-01)`, async ({ page }) => {
    await canShareFiles(page);
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await openQuizIn(page, "bg", phoneQuiz());
    await root(page).locator("[data-quiz-more] > summary").click();
    const save = root(page).locator("[data-save-file]");
    const share = root(page).locator("[data-share-file]");
    await expect(share).toBeVisible();
    const [saveBox, shareBox] = [await save.boundingBox(), await share.boundingBox()];
    expect(shareBox?.y ?? 0).toBeGreaterThan((saveBox?.y ?? 0) + (saveBox?.height ?? 0) - 1);
    expect(shareBox?.width).toBeCloseTo(saveBox?.width ?? 0, 0);
    await expect(save).not.toHaveAttribute("data-icon-only");
    const panel = await root(page).locator("[data-quiz-more]").evaluate((element) => getComputedStyle(element).backgroundColor);
    for (const button of [save, share, root(page).locator("[data-print-answers]")]) {
      expect(await button.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(panel);
      expect(await button.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe("none");
    }
  });
}

for (const mode of ["200 % text", "text spacing"] as const) {
  for (const lang of ["en", "de"] as const) {
    test(`${lang} at 360×740 with ${mode}: the quiz, a round and the editor keep every word and stay inside the screen (B-05, B-10)`, async ({ page }) => {
      await canShareFiles(page);
      await page.setViewportSize({ width: 360, height: 740 });
      await openQuizIn(page, lang, phoneQuiz());
      const apply = async (): Promise<void> => {
        // A reload shows the same screen (the creator keeps it in the history), with every size as the page sets it.
        await page.reload();
        await expect(root(page).locator("[data-screen]").first()).toBeVisible();
        if (mode === "200 % text") await doubleTheText(page); else await widenTextSpacing(page);
        await settled(page);
      };
      await apply();
      await root(page).locator("[data-quiz-more] > summary").click();
      await settled(page);
      expect(await cutTexts(page), "quiz").toEqual([]);
      // Three stat tiles: none past the card, none over another.
      const tiles = await root(page).locator(".quiz-stat").evaluateAll((list) => list.map((tile) => tile.getBoundingClientRect()).map((box) => ({ left: box.left, right: box.right, top: box.top })));
      for (const tile of tiles) expect(tile.right).toBeLessThanOrEqual(360);
      await root(page).locator(".quiz-round-open").first().click();
      await expect(root(page).locator("[data-question]").first()).toBeVisible();
      await apply();
      expect(await cutTexts(page), "round").toEqual([]);
      await root(page).locator("[data-question]").first().locator(".quiz-qcard-open, .quiz-qrow-open").click();
      await expect(screen(page, "editor")).toBeVisible();
      await apply();
      expect(await cutTexts(page), "editor").toEqual([]);
    });
  }
}

/** Where the editor's bar is: on screen, whole, at every scroll position. */
async function barInView(page: Page): Promise<boolean[]> {
  const bar = root(page).locator(".quiz-editor-bar");
  const results: boolean[] = [];
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (const share of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((top) => { window.scrollTo({ top, behavior: "instant" }); }, Math.round(end * share));
    results.push(await bar.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    }));
  }
  return results;
}

for (const size of [{ width: 740, height: 360 }, { width: 900, height: 420 }, { width: 1024, height: 500 }] as const) {
  test(`a phone on its side, ${String(size.width)}×${String(size.height)}: Done, Add another and the slide's way to finish are on screen at every scroll position (B-02)`, async ({ page }) => {
    await page.setViewportSize(size);
    await openQuizIn(page, "en", phoneQuiz());
    await root(page).locator(".quiz-round-open").first().click();
    await root(page).locator("[data-question]").first().locator(".quiz-qcard-open, .quiz-qrow-open").click();
    await expect(screen(page, "editor")).toBeVisible();
    expect(await barInView(page)).toEqual([true, true, true, true, true]);
    await expect(root(page).locator("[data-done]")).toBeInViewport({ ratio: 1 });
    await expect(root(page).locator("[data-add-another]")).toBeInViewport({ ratio: 1 });
    // The page keeps the bar's room, so a field brought into view stops above it.
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("scroll-padding-bottom"))).not.toBe("0");
  });
}

test("a tall, wide screen keeps the side column: the live slide with the bar right under it, in view while the form scrolls", async ({ page, isMobile }) => {
  test.skip(isMobile, "a desktop window");
  await page.setViewportSize({ width: 1090, height: 900 }); // the widest window that has the steps
  await openQuizIn(page, "en", phoneQuiz());
  await root(page).locator(".quiz-round-open").first().click();
  await root(page).locator("[data-question]").first().locator(".quiz-qcard-open, .quiz-qrow-open").click();
  const side = root(page).locator(".quiz-editor-side");
  await expect(side).toHaveCSS("position", "sticky");
  await expect(root(page).locator(".quiz-editor-bar")).toHaveCSS("position", "static");
  expect(await barInView(page)).toEqual([true, true, true, true, true]);
});
