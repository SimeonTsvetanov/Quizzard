import { expect, test, type Locator, type Page } from "@playwright/test";
import { createNewQuiz, longRound, openQuiz, openQuizAgain, pubNight, root, stored, toastWith, undoToast, unfinishedNight, view } from "./support/quiz-ux.ts";
import { desk, fromMenu, tool } from "./support/quiz-desk.ts";
import { everyKind, longestQuiz } from "./support/quiz-desk-file.ts";

// Making a quiz in the workspace of a computer (docs/quiz-creator/WORKSPACE.md §3, §6): the mouse alone and the keyboard
// alone, typing that loses nothing while the slide follows, the longest quiz there may be, and the order of the outline.
test.use({ serviceWorkers: "block" });
test.skip(({ isMobile }) => isMobile, "the workspace is a computer's");

const row = (page: Page, id: string): Locator => root(page).locator(`[data-focus="question:${id}"]`);
const roundRow = (page: Page, id: string): Locator => root(page).locator(`[data-focus="round:${id}"]`);
const next = (page: Page): Locator => root(page).locator(".quiz-desk-next");
const prompt = (page: Page): Locator => root(page).locator("[data-prompt]");
const order = (page: Page, attribute: string): Promise<(string | null)[]> => root(page).locator(`[${attribute}]`).evaluateAll((items, name) => items.map((item) => item.getAttribute(name)), attribute);

test("two rounds of five questions and Play: fewer than 28 presses, and the page never changes under them", { tag: "@key" }, async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("./#/quiz");
  let presses = 0;
  const press = async (target: Locator): Promise<void> => {
    presses += 1;
    await target.click();
  };
  await press(root(page).locator("[data-new-quiz]").first());
  await press(root(page).locator("[data-new-quiz-create]"));
  await press(root(page).locator("[data-pick-standard]"));
  await expect(desk(page)).toBeVisible();
  await desk(page).evaluate((element) => { element.setAttribute("data-same", ""); });
  for (const round of [1, 2]) {
    if (round === 2) {
      await press(root(page).locator("[data-add-round]"));
      await press(root(page).locator("[data-sheet] [data-pick-standard]"));
    }
    await press(root(page).locator(".quiz-desk-form [data-add-question], .quiz-desk-form [data-round-add]").first());
    for (let n = 1; n <= 5; n += 1) {
      await expect(prompt(page)).toBeFocused();
      await page.keyboard.type(`Question ${String(n)} of round ${String(round)}?`);
      await press(root(page).locator("[data-open-answer]"));
      await page.keyboard.type(`Answer ${String(n)}`);
      if (n < 5) await press(root(page).locator("[data-add-another]"));
    }
  }
  await expect(root(page).locator("[data-workspace][data-same]")).toBeVisible(); // the same screen all the way
  await press(tool(page).locator("[data-play-quiz]"));
  await expect(view(page, "title")).toBeVisible();
  expect(presses).toBeLessThan(28);
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds.map((round) => round.questions.length)).toEqual([5, 5]);
});

test("the keyboard alone: the outline walks, moves and opens; the form goes on by itself", async ({ page }) => {
  await openQuiz(page, everyKind());
  await row(page, "q1").focus();
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "q2")).toBeFocused();
  await expect(row(page, "q2")).toHaveAttribute("aria-current", "true");
  await expect(prompt(page)).toHaveValue("Which planet is the largest in our solar system?");
  await expect(row(page, "q2")).toBeFocused(); // the form follows, the focus stays in the list
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => order(page, "data-question").then((ids) => ids.slice(0, 3))).toEqual(["q2", "q1", "q3"]);
  await expect(row(page, "q2")).toBeFocused();
  await page.keyboard.press("Delete"); // a key pressed by mistake loses nothing
  await expect(row(page, "q2")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(prompt(page)).toBeFocused();
  // The list is one Tab stop, its "⋯" another, its round's "Add question" the third; no other round's.
  await row(page, "q2").focus();
  await page.keyboard.press("Tab");
  await expect(root(page).locator('[data-question="q2"] [data-more]')).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(root(page).locator('[data-round-card="r1"] [data-add-question]')).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await root(page).locator(".quiz-desk-scroll").evaluate((rows) => rows.contains(document.activeElement))).toBe(false);
  // ← goes to the round and closes it, → opens it again.
  await row(page, "q2").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(roundRow(page, "r1")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(row(page, "q2")).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(row(page, "q2")).toBeVisible();
  // Ctrl+Enter goes on, Alt+↓ and Alt+↑ step, from inside the form.
  await row(page, "q2").click();
  await prompt(page).focus();
  await page.keyboard.press("Control+Enter");
  await expect(row(page, "q1")).toHaveAttribute("aria-current", "true");
  await expect(prompt(page)).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(row(page, "q3")).toHaveAttribute("aria-current", "true");
});

test("200 characters typed fast: none is lost, the caret stays where it is, and the row and the slide say them", { tag: "@key" }, async ({ page }) => {
  await openQuiz(page);
  await row(page, "q1").click();
  await prompt(page).fill("Start end");
  await prompt(page).evaluate((field: HTMLTextAreaElement) => { field.setSelectionRange(6, 6); });
  const words = "the quick brown fox jumps over the lazy dog ".repeat(5).slice(0, 200);
  await page.keyboard.type(words);
  await expect(prompt(page)).toBeFocused();
  await expect(prompt(page)).toHaveValue(`Start ${words}end`);
  expect(await prompt(page).evaluate((field: HTMLTextAreaElement) => [field.selectionStart, field.selectionEnd])).toEqual([206, 206]);
  await expect(root(page).locator(".quiz-desk-side .quiz-slide-prompt")).toHaveText(`Start ${words}end`);
  await expect(row(page, "q1")).toContainText(`Start ${words}`.slice(0, 60));
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]?.questions[0]?.prompt).toBe(`Start ${words}end`);
});

/** The middle time, in ms, from a press on a question to its form with its layout done, over several questions of round `b3`. */
const selectingTakes = (page: Page): Promise<number> => page.evaluate(async () => {
  const times: number[] = [];
  for (let n = 1; n <= 9; n += 1) {
    const from = performance.now();
    document.querySelector<HTMLElement>(`[data-focus="question:b3q${String(n)}"]`)?.click();
    while (document.querySelector<HTMLTextAreaElement>("[data-prompt]")?.value.startsWith(`Question ${String(n + 1)} `) !== true) await new Promise((resolve) => { setTimeout(resolve, 0); });
    document.body.getBoundingClientRect(); // the layout is part of it
    times.push(performance.now() - from);
  }
  return times.sort((a, b) => a - b)[4] ?? 0;
});

test("the longest quiz, 20 rounds of 30 questions: selecting a question takes no longer than in a short one", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "measured in one browser");
  test.setTimeout(60_000);
  const long = longestQuiz();
  const measure = async (file: ReturnType<typeof longestQuiz>): Promise<number> => {
    await openQuizAgain(page, file);
    await roundRow(page, "b3").click();
    await expect(row(page, "b3q0")).toBeVisible();
    return selectingTakes(page);
  };
  await openQuiz(page);
  const short = await measure({ ...long, quiz: { ...long.quiz, rounds: long.quiz.rounds.slice(3, 4) } });
  const longest = await measure(long);
  // Against the same machine at the same moment, so a busy one is no failure; the milliseconds are in the test's report.
  test.info().annotations.push({ type: "ms", description: `short ${String(Math.round(short))}, longest ${String(Math.round(longest))}` });
  expect(longest).toBeLessThan(short * 2 + 40);
});

test("dragging: a question by its row, a round by its row; Escape puts it back", async ({ page }) => {
  await openQuiz(page, longRound(5));
  const drag = async (from: Locator, to: Locator, isDropped = true): Promise<void> => {
    const [a, b] = [await from.boundingBox(), await to.boundingBox()];
    if (!a || !b) throw new Error("nothing to drag");
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 8, { steps: 2 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 2, { steps: 8 });
    await expect(root(page).locator("[data-dragging]")).toHaveCount(1);
    if (!isDropped) await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(root(page).locator("[data-dragging]")).toHaveCount(0);
  };
  await drag(row(page, "lq1"), row(page, "lq3"));
  expect(await order(page, "data-question")).toEqual(["lq2", "lq3", "lq1", "lq4", "lq5"]);
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]?.questions.map((question) => question.id)).toEqual(["lq2", "lq3", "lq1", "lq4", "lq5"]);
  await drag(row(page, "lq2"), row(page, "lq4"), false);
  expect(await order(page, "data-question")).toEqual(["lq2", "lq3", "lq1", "lq4", "lq5"]);
});

test("a press that ends a drag selects nothing; a plain press selects", async ({ page }) => {
  await openQuiz(page);
  await row(page, "q1").click();
  const [a, b] = [await roundRow(page, "r1").boundingBox(), await roundRow(page, "r2").boundingBox()];
  if (!a || !b) throw new Error("nothing to drag");
  await page.mouse.move(a.x + 60, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + b.height / 2 + 4, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => order(page, "data-round-card")).toEqual(["r2", "r1"]);
  await expect(row(page, "q1")).toHaveAttribute("aria-current", "true");
});

test("after a delete the question that took the place is selected; Undo brings the deleted one back and selects it", async ({ page }) => {
  await openQuiz(page);
  await row(page, "q2").click();
  await fromMenu(root(page).locator('[data-question="q2"]'), "data-delete");
  await expect(row(page, "q3")).toHaveAttribute("aria-current", "true");
  await undoToast(page).click();
  await expect(row(page, "q2")).toHaveAttribute("aria-current", "true");
  await expect(prompt(page)).toHaveValue("Who built the first pyramid?");
  // The form's own "⋯" says the same things as the row's.
  await root(page).locator(".quiz-desk-form-head [data-form-more]").click();
  await page.locator("[data-sheet] [data-duplicate]").click();
  await expect(toastWith(page, "Copied as question 3")).toBeVisible();
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]?.questions.length).toBe(4);
});

test("“to finish” leads from one unfinished question to the next, the dots say which, and the one filled button moves to Play", async ({ page }) => {
  await openQuiz(page, unfinishedNight());
  const finish = tool(page).locator("[data-quiz-unfinished]");
  await expect(finish).toHaveText("2 to finish");
  await expect(root(page).locator(".quiz-desk-row [data-unfinished]")).toHaveCount(2);
  await finish.click();
  await expect(row(page, "q2")).toHaveAttribute("aria-current", "true");
  await expect(root(page).locator("[data-missing]")).toHaveText("Not finished: the answer is empty.");
  await root(page).locator("[data-open-answer]").fill("Imhotep");
  await expect(finish).toHaveText("1 to finish");
  await finish.click();
  await expect(row(page, "q4")).toHaveAttribute("aria-current", "true");
  await prompt(page).fill("Name the band.");
  await expect(finish).toBeHidden();
  await expect(root(page).locator(".quiz-desk-row [data-unfinished]")).toHaveCount(0);
  // A new quiz: the way on is the filled button until there is something to play.
  await page.goBack();
  await createNewQuiz(page);
  const play = tool(page).locator(".quiz-bar-play");
  await expect(play).not.toHaveClass(/button--primary/);
  await root(page).locator(".quiz-desk-form :is([data-add-question], [data-round-add])").first().click();
  await expect(next(page)).toHaveClass(/button--primary/);
  await prompt(page).fill("Which river flows through Paris?");
  await root(page).locator("[data-open-answer]").fill("The Seine");
  await expect(play).toHaveClass(/button--primary/);
  await expect(next(page)).not.toHaveClass(/button--primary/);
});

test("the eye hides the words of the list and not of the open question; Find looks through every round from 13 questions on", async ({ page }) => {
  await openQuiz(page, pubNight());
  await expect(root(page).locator("[data-find-question]")).toBeHidden();
  const eye = root(page).locator("[data-hide-texts]");
  await eye.click();
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  await expect(root(page).locator('[data-question="q2"] .quiz-desk-text')).toHaveCSS("filter", /blur/);
  await row(page, "q2").click();
  await expect(prompt(page)).toBeVisible();
  await expect(prompt(page)).toHaveCSS("filter", "none");
  await eye.click();
  await expect(root(page).locator('[data-question="q2"] .quiz-desk-text')).toHaveCSS("filter", "none");

  await page.goBack();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
});

test("Find: the rows that match in every round, none says so, cleared brings them back", async ({ page }) => {
  await openQuiz(page, longestQuiz());
  const find = root(page).locator("[data-find-question]");
  await find.fill("Question 28 of the subject 12,");
  await expect(root(page).locator(".quiz-desk-questions [data-question]:visible")).toHaveCount(1);
  await find.fill("no such words");
  await expect(root(page).locator("[data-find-none]")).toBeVisible();
  await find.fill("");
  await expect(root(page).locator("[data-find-none]")).toBeHidden();
  await expect(roundRow(page, "b19")).toBeAttached();
});
