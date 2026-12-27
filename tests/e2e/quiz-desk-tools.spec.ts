import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PICTURES, longRound, openQuiz, openQuizAgain, pubNight, root, stage, stored, toastWith, undoToast, view } from "./support/quiz-ux.ts";
import { backToLibrary, fromMenu, offersAi, openQuizTool, tool } from "./support/quiz-desk.ts";
import { everyKind } from "./support/quiz-desk-file.ts";

// The inventory of the audit (docs/research/CREATOR-AUDIT-2026-12-27.md §4) walked in the workspace: every function of the
// quiz, the round and the question works from its new place. What the parts do in detail is pinned by the specs of the
// phone's steps, which draw the same ones.
test.use({ serviceWorkers: "block" });
test.skip(({ isMobile }) => isMobile, "the workspace is a computer's");

const row = (page: Page, id: string): Locator => root(page).locator(`[data-focus="question:${id}"]`);
const roundRow = (page: Page, id: string): Locator => root(page).locator(`[data-focus="round:${id}"]`);
const form = (page: Page): Locator => root(page).locator(".quiz-desk-form");
const side = (page: Page): Locator => root(page).locator(".quiz-desk-side");
const slide = (page: Page): Locator => side(page).locator(".quiz-slide").first();
const order = (page: Page, attribute: string): Promise<(string | null)[]> => root(page).locator(`[${attribute}]`).evaluateAll((items, name) => items.map((item) => item.getAttribute(name)), attribute);
/** A question as it is stored, whatever is in it. */
const question = async (page: Page, id: string): Promise<Record<string, unknown> | undefined> => (await stored(page))[0]?.quiz.rounds.flatMap((round) => round.questions).find((one) => one.id === id);
/** The path of a clip among the fixtures. */
const CLIP = (name: string): string => fileURLToPath(new URL(`./fixtures/quiz-media/${name}`, import.meta.url));

/** Opens a row of the right column. */
async function unfold(page: Page, name: string): Promise<Locator> {
  const button = root(page).locator(`[data-row="${name}"]`);
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  return root(page).locator(`[data-row-box="${name}"]`);
}

test("the quiz: its name, its totals, Preview, and everything behind the bar's “⋯”", async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { document.documentElement.setAttribute("data-printed", ""); }; });
  await openQuiz(page);
  const name = tool(page).locator("[data-quiz-name]");
  await name.fill("Pub night 2");
  await name.press("Enter");
  await expect(name).toHaveValue("Pub night 2");
  await expect.poll(async () => (await stored(page))[0]?.quiz.name).toBe("Pub night 2");
  await expect(tool(page).locator("[data-total-questions]")).toHaveText("4");

  await openQuizTool(page, "file");
  await expect(root(page).locator("[data-quiz-window] [data-media-size]")).toContainText("15.3 kB of 250 MB");
  const download = page.waitForEvent("download");
  await root(page).locator("[data-save-file]").click();
  expect((await download).suggestedFilename()).toMatch(/\.quizzard$/);
  await openQuizTool(page, "music");
  await expect(root(page).locator("[data-quiz-window] [data-music-row]")).toBeVisible();
  await page.keyboard.press("Escape");
  await openQuizTool(page, "print");
  await root(page).locator("[data-print-answers]").click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", "");
  expect(await offersAi(page, "check")).toBe(true);
  expect(await offersAi(page, "round")).toBe(true);
  expect(await offersAi(page, "questions")).toBe(true);
});

test("a round and the tiebreak: added, named, moved, duplicated, deleted with Undo, previewed and played from", async ({ page }) => {
  await openQuiz(page);
  await root(page).locator("[data-add-round]").click();
  await page.locator("[data-sheet] [data-pick-safe]").click();
  const name = form(page).locator("[data-round-name]");
  await expect(name).toHaveValue("Safe");
  await expect(root(page).locator("[data-round-card]")).toHaveCount(3);
  await name.fill("The vault");
  await expect(root(page).locator("[data-round-card-name]").nth(2)).toHaveText("The vault");
  await expect(form(page).locator("[data-bonus]")).toHaveValue("3");

  const history = root(page).locator('[data-round-card="r1"] .quiz-desk-row--round');
  await fromMenu(history, "data-move-down");
  expect((await order(page, "data-round-card")).slice(0, 2)).toEqual(["r2", "r1"]);
  await fromMenu(history, "data-duplicate");
  await expect(root(page).locator("[data-round-card]")).toHaveCount(4);
  await fromMenu(history, "data-delete"); // it has questions: asked first
  await page.keyboard.press("Escape"); // nothing is deleted, and the focus is back on what opened the list
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(history.locator("[data-more]")).toBeFocused();
  await fromMenu(history, "data-delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete round" }).click();
  await expect(root(page).locator('[data-round-card="r1"]')).toHaveCount(0);
  await undoToast(page).click();
  await expect(roundRow(page, "r1")).toHaveAttribute("aria-current", "true");

  await root(page).locator("[data-add-round]").click();
  await page.locator("[data-sheet] [data-add-tiebreak]").click();
  const tiebreak = root(page).locator("[data-tiebreak-card]");
  await expect(tiebreak.locator("[data-question]")).toHaveCount(3);
  await expect(form(page).locator("#quiz-round-title")).toHaveText("Tiebreak questions");
  await fromMenu(tiebreak.locator(".quiz-desk-row--round"), "data-delete");
  await expect(tiebreak).toHaveCount(0);

  await fromMenu(history, "data-play-from");
  await page.locator("[data-unfinished-go]").click(); // the safe added above has nothing in it yet: said before the game
  await expect(stage(page).locator('[data-view="rules"]')).toContainText("History");
});

test("a round's settings: time, points and their note, rules, applied to all, the two switches, what new questions are", async ({ page }) => {
  await openQuiz(page);
  await row(page, "q1").click();
  await side(page).locator("[data-seconds]").fill("20"); // a time of its own: something the round can be applied to
  await side(page).locator("[data-seconds]").press("Tab");
  await roundRow(page, "r1").click();
  await side(page).locator("[data-seconds]").fill("45");
  await side(page).locator("[data-seconds]").press("Tab");
  await side(page).locator("[data-points]").fill("2");
  await side(page).locator("[data-points]").press("Tab");
  await (await unfold(page, "points-note")).getByRole("textbox").fill("one for each half");
  await expect(root(page).locator('[data-row="points-note"]')).toContainText("one for each half");
  await (await unfold(page, "rules")).locator("[data-round-rules]").fill("No phones.");
  await expect(root(page).locator('[data-row-box="points-note"] .quiz-row-body')).toBeHidden(); // one open at a time
  await expect(side(page)).toContainText("No phones."); // the slide that opens the round follows
  await form(page).locator("[data-round-one-by-one]").uncheck();
  await form(page).locator("[data-apply-all]").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Apply to all" }).click();
  await expect(undoToast(page)).toBeVisible();
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]).toMatchObject({ rules: "No phones.", defaults: { seconds: 45, points: { value: 2, note: "one for each half" } } });
  await expect(form(page).locator("[data-round-name]")).toHaveValue("History");
  await form(page).locator('.quiz-chip:has(input[value="picture"])').click();
  await form(page).locator(".quiz-desk-next, [data-round-add]").first().click();
  await expect(root(page).locator("[data-prompt]")).toBeVisible();
});

test("a question: its kinds, answers, time and points of its own, explanation, note, music, the file with the answer, Show answer", async ({ page }) => {
  await openQuiz(page);
  await row(page, "q1").click();
  for (const [value, field] of [["choice", ".quiz-options"], ["trueFalse", 'input[name="quiz-correct"], [data-true-false], .quiz-truefalse'], ["number", "[data-number-answer]"], ["open", "[data-open-answer]"]] as const) {
    await form(page).locator(`.quiz-chip:has(input[name="quiz-answer-type"][value="${value}"])`).click();
    await expect(form(page).locator(`input[name="quiz-answer-type"][value="${value}"]`)).toBeChecked();
    if (value !== "trueFalse") await expect(form(page).locator(field).first()).toBeVisible();
  }
  await root(page).locator("[data-open-answer]").fill("The Seine");
  await side(page).locator('[data-seconds]').fill("50");
  await side(page).locator('[data-points]').fill("3");
  await expect(slide(page).locator("[data-slide-points]")).toHaveText("3 points");
  await (await unfold(page, "points-note")).getByRole("textbox").fill("one for the river");
  await (await unfold(page, "explanation")).locator("[data-explanation]").fill("It runs to Le Havre.");
  await (await unfold(page, "note")).locator("[data-host-note]").fill("Also: Seine.");
  await expect(root(page).locator('[data-row="note"]')).toContainText("Also: Seine.");
  await expect.poll(() => question(page, "q1")).toMatchObject({ seconds: 50, points: { value: 3, note: "one for the river" }, explanation: "It runs to Le Havre.", note: "Also: Seine." });
  await (await unfold(page, "answer-file")).locator("input[type=file]").first().setInputFiles(PICTURES.landscape);
  await expect(root(page).locator('[data-row="answer-file"]')).toContainText("landscape.jpg");
  await expect((await unfold(page, "music")).locator("input[type=file]").first()).toBeAttached();
  const reveal = side(page).locator("[data-reveal-toggle]");
  await reveal.click();
  await expect(slide(page)).toContainText("The Seine");
  // The row open for one question is open for the next: ten explanations are ten texts, not twenty presses.
  await unfold(page, "explanation");
  await row(page, "q2").click();
  await expect(root(page).locator('[data-row="explanation"]')).toHaveAttribute("aria-expanded", "true");
});

test("the files of a question: picked, replaced, taken away and back; a sound and a video are cut from where they stand", async ({ page }) => {
  await openQuiz(page);
  await row(page, "q3").click();
  const file = form(page).locator("[data-media-file]");
  await expect(file.locator("[data-media-name]")).toHaveText("landscape.jpg");
  await expect(slide(page).locator("[data-slide-picture]")).toBeVisible();
  await form(page).locator("[data-media-input]").setInputFiles(PICTURES.tall);
  await expect(file.locator("[data-media-name]")).toHaveText("tall.png");
  await form(page).locator("[data-media-remove]").click();
  await expect(form(page).locator("[data-media-choose]")).toBeVisible();
  await undoToast(page).click();
  await expect(file.locator("[data-media-name]")).toHaveText("tall.png");
  await form(page).locator('.quiz-chip:has(input[value="audio"])').click();
  const sound = readFileSync(new URL("./fixtures/quiz-media/clip.mp3", import.meta.url));
  await form(page).locator("[data-media-input]").setInputFiles({ name: "clip.mp3", mimeType: "audio/mpeg", buffer: sound });
  await expect(file.locator("[data-media-name]")).toHaveText("clip.mp3");
  await expect(row(page, "q3")).toBeVisible();
  await expect.poll(() => question(page, "q3")).toMatchObject({ kind: "audio" });
});

test("music: a song of its own on one question, then a playlist from the bar's “⋯” fills the ones without", async ({ page }) => {
  await openQuiz(page, longRound(3));
  const songs = async (): Promise<(string | null)[]> => ((await stored(page))[0]?.quiz.rounds[0]?.questions ?? []).map((one) => (one as { music?: { id: string } }).music?.id ?? null);
  await row(page, "lq1").click();
  await (await unfold(page, "music")).locator("[data-music-input]").setInputFiles(CLIP("clip.mp3"));
  await expect(root(page).locator('[data-row="music"]')).toContainText("clip.mp3");
  await expect.poll(async () => (await songs()).map((id) => id !== null)).toEqual([true, false, false]);
  await openQuizTool(page, "music");
  await page.locator("[data-quiz-window] [data-music-files-input]").setInputFiles(CLIP("clip.m4a"));
  await expect.poll(async () => (await songs()).filter((id) => id !== null).length, { timeout: 20_000 }).toBe(3);
  const [own, second, third] = await songs();
  expect(second).toBe(third);
  expect(own).not.toBe(second);
});

test("a question's “⋯”: preview, play from here, the ends, another round, and the special rounds keep theirs", async ({ page }) => {
  await openQuiz(page, longRound(5));
  await fromMenu(root(page).locator('[data-question="lq4"]'), "data-move-top");
  expect(await order(page, "data-question")).toEqual(["lq4", "lq1", "lq2", "lq3", "lq5"]);
  await fromMenu(root(page).locator('[data-question="lq1"]'), "data-move-bottom");
  expect((await order(page, "data-question")).at(-1)).toBe("lq1");
  await backToLibrary(page);
  await openQuizAgain(page, pubNight());
  await row(page, "q2").click();
  await fromMenu(root(page).locator('[data-question="q2"]'), "data-move-round-menu");
  await page.locator("[data-sheet] [data-pick-round]").nth(1).click();
  await expect(toastWith(page, "Question 2 moved to “Music”")).toBeVisible();
  await expect(root(page).locator('[data-round-card="r2"] [data-question="q2"]')).toHaveCount(1);
  await fromMenu(root(page).locator('[data-question="q3"]'), "data-preview");
  await expect(root(page).locator("[data-preview-slide]")).toContainText("What is this test card called?");
  await page.goBack();
  await fromMenu(root(page).locator('[data-question="q3"]'), "data-play-from");
  await expect(view(page, "slide-view")).toContainText("What is this test card called?");
  await page.goBack();

  await backToLibrary(page);
  await openQuizAgain(page, everyKind());
  await row(page, "q1").waitFor();
  await roundRow(page, "rp").click();
  await root(page).locator('[data-question="y1"] [data-more]').click();
  await expect(page.locator("[data-sheet] [data-preview]")).toBeVisible();
  await expect(page.locator("[data-sheet] :is([data-delete], [data-duplicate], [data-move-up], [data-move-round-menu])")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(root(page).locator('[data-round-card="rp"] [data-add-question]')).toHaveCount(0);
  await expect(form(page).locator("[data-round-fixed]")).toContainText("exactly 4 questions");
  // The rounds that state their own task: what the teams see, and the text under it.
  await roundRow(page, "rl").click();
  await form(page).locator("[data-round-task-text]").fill("About the birthday girl");
  await expect(slide(page)).toContainText("birthday girl");
  await expect((await unfold(page, "music")).locator("[data-music-input]")).toBeAttached(); // one press, no second fold inside
  await expect(root(page).locator('[data-row-box="music"] [data-music-choose]')).toBeVisible();
  await expect(side(page).locator('[data-round-value="first"]')).toHaveValue("3");
  await roundRow(page, "rk").click();
  await row(page, "k1").click(); // a free game's task is its one question
  await form(page).locator("[data-prompt]").fill("Fold the longest paper plane");
  await expect(slide(page)).toContainText("paper plane");
});

test("a quiz without a round asks for the first one in the middle; a round without a question for its first", async ({ page }) => {
  await openQuiz(page, pubNight({ rounds: [] }));
  await expect(root(page).locator("[data-hide-texts]")).toBeHidden(); // no texts yet, nothing to hide
  await expect(root(page).locator("[data-outline-empty]")).toHaveText("Your rounds will be listed here.");
  await form(page).locator("[data-pick-standard]").click();
  await expect(root(page).locator("[data-round-card]")).toHaveCount(1);
  await expect(root(page).locator("[data-outline-empty]")).toBeHidden();
  await expect(side(page)).toContainText("This round has no questions yet.");
  await form(page).locator(":is([data-add-question], [data-round-add])").first().click();
  await expect(root(page).locator("[data-prompt]")).toBeFocused();
  await expect(root(page).locator("[data-question]")).toHaveCount(1);
});

test("an option is read whole while it is written: it grows by lines, takes no line break, and Enter goes on to the next", async ({ page }) => {
  await openQuiz(page, everyKind());
  await row(page, "q3").click();
  const options = form(page).locator("[data-option-text]");
  const isWhole = (field: Locator): Promise<boolean> => field.evaluate((one) => one.scrollHeight <= one.clientHeight + 1 && one.scrollWidth <= one.clientWidth + 1);
  for (const field of await options.all()) expect(await isWhole(field)).toBe(true);
  const [first, second] = [options.first(), options.nth(1)];
  const before = (await first.boundingBox())?.height ?? 0;
  await first.fill("A long answer that its author must be able to read from the first word to the last one, all of it at once\nand more");
  await expect(first).toHaveValue("A long answer that its author must be able to read from the first word to the last one, all of it at once and more");
  await expect.poll(async () => (await first.boundingBox())?.height ?? 0).toBeGreaterThan(before);
  expect(await isWhole(first)).toBe(true);
  await first.press("Enter");
  await expect(second).toBeFocused();
  await expect(form(page).locator("[data-add-option]")).toHaveText("8 options at most");
});
