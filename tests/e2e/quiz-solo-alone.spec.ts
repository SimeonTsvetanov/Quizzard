import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { tool } from "./support/quiz-desk.ts";

// Playing alone as the audit of 2026-12-11 found it (package P3; docs/research/ux-audit-2026-12-11/E-…md): the Golden
// pyramid, once on paper (E-04), has a field per question since SOLO-SPEC §8 and its score screen one row per answer
// (quiz-solo-pyramid.spec.ts plays it through), no break pills alone (E-09),
// the app's guess of a typed answer is drawn apart from a mark made — not by colour alone (E-08), an answer slide alone
// shows the answer at once (E-13), Back to a question says its answer is final (E-14), the board says what its one bar
// is out of (E-14), the score list is still a keyboard stop with no axe finding (E-02), and the final's main button is
// "Play again" — it asks before the points go and starts the game again (E-05), and the options under a wide video on a
// phone take the slide's width (E-14: they stood in a 114 px column).

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const PLANETS = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }];
const text = (id: string, prompt: string, answer: object, extra: object = {}): object => ({ id, kind: "text", prompt, answer, ...extra });
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: "alone-p3", name: "Alone", createdAt: "2026-12-11T10:00:00.000Z", updatedAt: "2026-12-11T10:00:00.000Z", language: "en", settings: { teams: 1 },
    rounds: [
      { id: "r1", kind: "standard", name: "Space", manualAdvance: true, defaults: DEFAULTS, questions: [
        text("c1", "Which planet is red?", { type: "choice", options: PLANETS, correct: ["a"] }),
        text("o1", "Which river flows through Paris?", { type: "open", text: "The Seine" }),
        text("o2", "Which river flows through Vienna?", { type: "open", text: "The Danube" }),
      ] },
      { id: "rp", kind: "pyramid", name: "Golden pyramid", defaults: { ...DEFAULTS, answerType: "list" }, questions: [1, 2, 3, 4].map((n) => text(`p${String(n)}`, `Name ${String(n)}`, { type: "list", items: Array.from({ length: n }, (_unused, index) => `Item ${String(index + 1)}`) })) },
    ],
  },
};

const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page): Locator => stage(page).locator(".qp-view");
const row = (page: Page, id: string): Locator => stage(page).locator(`[data-solo-row="${id}"]`);

/** Puts the quiz in the library and plays it to its first question. */
async function play(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card button').first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await nextTo(page, "slide-view");
}

/** Presses Next until the stage shows `view`. */
async function nextTo(page: Page, view: string): Promise<void> {
  for (let press = 0; press < 12 && (await shown(page).getAttribute("data-view")) !== view; press += 1) await page.locator('.qp-bar [data-control="next"]').click();
  await expect(shown(page)).toHaveAttribute("data-view", view);
}

/** Answers r1: Mars tapped, "the seine" typed (the app's guess: right), "Rhine" typed (to mark). */
async function answerRound(page: Page): Promise<void> {
  await stage(page).getByRole("button", { name: "A Mars", exact: true }).click();
  await page.locator('.qp-bar [data-control="next"]').click();
  await stage(page).getByRole("textbox", { name: "Your answer" }).fill("the seine");
  await page.locator('.qp-bar [data-control="next"]').click();
  await stage(page).getByRole("textbox", { name: "Your answer" }).fill("Rhine");
  await page.locator('.qp-bar [data-control="next"]').click();
}

test("alone, round by round: the answer at once, a final answer says so, the guess apart from a mark, no breaks, the pyramid on the screen", async ({ page }) => {
  test.slow();
  await play(page);
  await answerRound(page);

  // E-13: the answer slides alone bring the right answer in at once (a room waits a second for it).
  await nextTo(page, "slide-view");
  await page.locator('.qp-bar [data-control="next"]').click();
  await expect(stage(page).locator(".quiz-slide[data-reveal] .quiz-slide-right")).toHaveText("The Seine");
  expect(await stage(page).locator(".quiz-slide-right").evaluate((element) => getComputedStyle(element).animationDelay)).toBe("0s");

  // E-14: Back to a question already left: its answer is final, and the slide says so.
  await page.locator('.qp-bar [data-control="menu"]').click();
  await page.locator('[data-dialog="menu"] [data-jump-screen="question"]').first().click();
  await expect(stage(page).locator("[data-solo-locked]")).toHaveText("Your answer is final");

  // E-08, E-09: the score screen.
  await nextTo(page, "score");
  await expect(stage(page).locator("[data-break-row], [data-break-start]")).toHaveCount(0);
  await expect(stage(page).locator("[data-solo-hint]")).toHaveText("Mark each typed answer: ✓ right or ✗ wrong.");
  const guess = row(page, "o1");
  await expect(guess).toHaveAttribute("data-proposed", "");
  await expect(guess.locator(".qp-solo-wait")).toHaveText("Suggested: tap ✓ to confirm");
  const look = (button: Locator): Promise<string> => button.evaluate((element) => getComputedStyle(element).backgroundColor);
  const guessed = await look(guess.locator('[data-solo-mark="right"]'));
  await row(page, "o2").locator('[data-solo-mark="right"]').click();
  const marked = await look(row(page, "o2").locator('[data-solo-mark="right"]'));
  expect(guessed).not.toBe(marked);
  await guess.locator('[data-solo-mark="right"]').click();
  await expect(guess).not.toHaveAttribute("data-proposed", "");
  await expect(guess.locator(".qp-solo-wait")).toBeHidden();
  expect(await look(guess.locator('[data-solo-mark="right"]'))).toBe(marked);

  // E-02 still holds, and the new lines pass axe.
  const axe = await new AxeBuilder({ page }).include('.qp-stage[data-stage="live"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);

  // E-14: the board says what its one bar is out of.
  await nextTo(page, "board");
  await expect(stage(page).locator("[data-board-solo]")).toHaveText("3 of 3 points");

  // E-04, replaced by SOLO-SPEC §8: the Golden pyramid is answered on the screen — a field per question, no line about
  // paper; its score screen lists its questions, nothing typed is nothing to mark.
  await nextTo(page, "pyramid");
  await expect(stage(page).locator("[data-pyramid-field]")).toHaveCount(4);
  await expect(stage(page).getByText(/paper/i)).toHaveCount(0);
  await nextTo(page, "score");
  await expect(stage(page).locator("[data-solo-row]")).toHaveCount(4);
  await expect(stage(page).locator("[data-solo-item]")).toHaveCount(10);
  await expect(stage(page).locator("[data-solo-hint]")).toHaveCount(0);
  await expect(stage(page).locator("[data-break-row]")).toHaveCount(0);
});

test("E-05: the final alone has \"Play again\": it asks before the points go, and the game starts again from the title", async ({ page }) => {
  await play(page);
  await stage(page).getByRole("button", { name: "A Mars", exact: true }).click();
  await page.locator('.qp-bar [data-control="menu"]').click();
  await page.locator('[data-dialog="menu"] [data-jump="end"]').click();
  await expect(shown(page)).toHaveAttribute("data-view", "final");
  const again = page.locator('.qp-bar [data-control="next"]');
  await expect(again).toHaveAccessibleName("Play again");
  await expect(again).not.toHaveAttribute("aria-disabled", "true");
  await again.click();
  const dialog = page.getByRole("alertdialog", { name: "Start the game again?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Start again" }).click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await expect(page.locator("[data-undo-strip]")).toContainText("Scores cleared");
});

test("D-14: the pyramid's \"Write n answers\" in its fields reads at the stage's least size on a small phone, the logo under none of them", async ({ page, isMobile }) => {
  test.skip(isMobile, "the check sets its own window size: the desktop project runs it");
  await page.setViewportSize({ width: 320, height: 568 });
  await play(page);
  await nextTo(page, "pyramid");
  const sizes = await stage(page).locator(".qp-pyramid-field-text").evaluateAll((elements) => elements.map((element) => {
    const canvas = element.closest<HTMLElement>(".qp-canvas");
    const scale = canvas ? canvas.getBoundingClientRect().width / canvas.offsetWidth : 1;
    // The real size: the computed size, the `zoom` of the list the fit drew smaller, and the canvas's scale.
    let zoom = 1;
    for (let node: Element | null = element; node && node !== canvas; node = node.parentElement) zoom *= parseFloat(getComputedStyle(node).zoom) || 1;
    return parseFloat(getComputedStyle(element).fontSize) * zoom * scale;
  }));
  // Alone the rule about more answers than asked is not shown: each question has exactly its fields.
  await expect(stage(page).locator(".qp-pyramid-rule")).toHaveCount(0);
  expect(sizes).toHaveLength(4);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  await expect(stage(page).locator('.qp-brand[data-brand="corner"]')).toBeHidden();
});

test("E-14: on a phone the options under a wide video take the slide's width, as under an upright one", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const options = [{ id: "a", text: "Bars" }, { id: "b", text: "A train" }, { id: "c", text: "Nothing" }];
  const video = (id: string, media: string): object => ({ id, kind: "video", prompt: "What moves in the clip?", media: { id: media }, answer: { type: "choice", options, correct: ["a"] } });
  const bytes = (name: string): Buffer => readFileSync(new URL(`./fixtures/quiz-media/${name}`, import.meta.url));
  const quiz = {
    format: "quizzard-quiz", version: 1,
    media: [
      { id: "m-wide", type: "video", mime: "video/mp4", name: "clip.mp4", bytes: bytes("clip.mp4").length, seconds: 2, width: 320, height: 180 },
      { id: "m-tall", type: "video", mime: "video/mp4", name: "portrait.mp4", bytes: bytes("portrait.mp4").length, seconds: 2, width: 180, height: 320 },
    ],
    quiz: { ...QUIZ.quiz, id: "alone-video", rounds: [{ id: "rv", kind: "standard", name: "Clips", manualAdvance: true, defaults: DEFAULTS, questions: [video("v1", "m-wide"), video("v2", "m-tall")] }] },
  };
  await page.goto("./#/quiz");
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz], [
    { quizId: "alone-video", id: "m-wide", mime: "video/mp4", base64: bytes("clip.mp4").toString("base64") },
    { quizId: "alone-video", id: "m-tall", mime: "video/mp4", base64: bytes("portrait.mp4").toString("base64") },
  ]);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card button').first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await nextTo(page, "slide-view");
  const widths = (): Promise<number[]> => stage(page).locator(".qp-solo-option").evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().width)));
  const wide = await widths();
  expect(wide).toHaveLength(3);
  // The slide is 360 px wide: an option takes most of it (it took 114).
  for (const width of wide) expect(width).toBeGreaterThan(280);
  // Play the clip, then the next question with the upright video: the same width.
  await page.locator('.qp-bar [data-control="next"]').click();
  await page.locator('.qp-bar [data-control="next"]').click();
  await expect(stage(page).locator(".quiz-slide-prompt")).toBeVisible();
  await expect.poll(widths).toEqual(wide);
});
