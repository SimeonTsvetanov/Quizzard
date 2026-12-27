// Tiebreak questions in the creator (TIEBREAK-PLAN §2, TB-04): the section under the rounds adds them once (three
// Number questions), they stay apart — never in the chooser, never dragged, never counted or numbered — their pane
// keeps at least one question, the Number editor reads numbers in the UI language, and they are removed with Undo.
import { expect, test, type Page } from "@playwright/test";
import { type SeedFile, axe, chooseCards, openQuiz, pubNight, root, stored, toastWith, undoToast } from "./support/quiz-ux.ts";
import { fromMenu, tool, useSteps } from "./support/quiz-desk.ts";

// The phone's steps, which a computer's window narrower than 1100 px shows too; the workspace has quiz-desk*.spec.ts.
test.beforeEach(async ({ page }) => { await useSteps(page); });

// A phone opens a round as the list since the audit of 0.58.4 (B-06); these flows were written for the cards.
test.beforeEach(async ({ context }) => { await chooseCards(context); });

const section = (page: Page) => root(page).locator("[data-tiebreak]");
const card = (page: Page) => root(page).locator("[data-tiebreak-card]");
const pane = (page: Page) => root(page).locator(".quiz-pane--round");

/** Back to the quiz's rounds: a phone shows the round as its own page, a wide screen beside them. */
async function toRounds(page: Page): Promise<void> {
  const back = pane(page).locator("[data-up]");
  if (await back.isVisible()) await back.click();
  await expect(root(page).locator("[data-add-round]")).toBeVisible();
}

/** Adds the tiebreak questions from the quiz screen; their pane opens. */
async function addTiebreak(page: Page): Promise<void> {
  await section(page).locator("[data-add-tiebreak]").click();
  await expect(pane(page).locator("#quiz-round-title")).toHaveText("Tiebreak questions");
}

/** The stored kinds and answer types of the first quiz, round by round. */
async function storedShape(page: Page): Promise<{ kind: string | undefined; answers: string[] }[]> {
  const [first] = await stored(page);
  return (first?.quiz.rounds ?? []).map((round) => ({ kind: round.kind, answers: round.questions.map((question) => (question as unknown as { answer: { type: string } }).answer.type) }));
}

test("TB4-1: added once from its section — three Number questions, apart from the rounds, never in the chooser or the totals", async ({ page }) => {
  await openQuiz(page);
  await expect(section(page)).toContainText("Played only if two or more teams finish level on first place");
  await addTiebreak(page);
  await expect(pane(page).locator(".quiz-qcard")).toHaveCount(3);
  await expect(pane(page).locator("[data-ai-open-questions]")).toHaveCount(0);
  await pane(page).locator("[data-round-action='more']").click();
  await expect(page.locator("[data-sheet] [data-preview]")).toBeVisible();
  await expect(page.locator("[data-sheet] [data-duplicate], [data-sheet] [data-play-from]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(pane(page).locator("[data-unfinished-count]").first()).toHaveText("3 not finished");
  await expect.poll(() => storedShape(page)).toEqual([
    { kind: "standard", answers: ["open", "open", "open"] },
    { kind: "standard", answers: ["open"] },
    { kind: "tiebreak", answers: ["number", "number", "number"] },
  ]);
  // A fourth question is a Number too (the kind's own new answer type).
  await pane(page).locator("[data-add-question]").click();
  await expect(root(page).locator("[data-number-answer]")).toBeVisible();
  await root(page).locator("[data-done]").click();
  await expect(pane(page).locator(".quiz-qcard")).toHaveCount(4);

  await toRounds(page);
  await expect(card(page)).toContainText("4 questions");
  await expect(section(page).locator("[data-add-tiebreak]")).toHaveCount(0);
  await expect(card(page).locator("[data-drag]")).toHaveCount(0);
  await expect(root(page).locator(".quiz-rounds [data-tiebreak-card]")).toHaveCount(0);
  await expect(root(page).locator(".quiz-rounds .quiz-round-tile")).toHaveText(["1", "2"]);
  await expect(tool(page).locator("[data-total-rounds]")).toHaveText("2");
  await expect(tool(page).locator("[data-total-questions]")).toHaveText("4");

  // The chooser has no tiebreak; a new round goes above it, is "Round 3" and starts as Open.
  await root(page).locator("[data-add-round]").click();
  await expect(page.locator("[data-sheet]")).toContainText("Golden pyramid");
  await expect(page.locator("[data-pick-tiebreak]")).toHaveCount(0);
  await page.locator("[data-pick-standard]").click();
  await expect(root(page).locator("[data-round-name]")).toHaveValue("Round 3");
  await pane(page).locator("[data-add-question]").click();
  await expect(root(page).locator("[data-prompt]")).toBeVisible();
  await expect(root(page).locator("[data-number-answer]")).toHaveCount(0);
  await root(page).locator("[data-done]").click();
  await expect.poll(async () => (await storedShape(page)).map((round) => `${String(round.kind)}:${round.answers.join(",")}`)).toEqual([
    "standard:open,open,open", "standard:open", "standard:open", "tiebreak:number,number,number,number",
  ]);

  // Kept on the device.
  await page.reload();
  await expect(root(page).locator("[data-round-name]")).toHaveValue("Round 3");
  await toRounds(page);
  await expect(card(page)).toContainText("4 questions");
  await expect(root(page).locator(".quiz-rounds .quiz-round-tile")).toHaveText(["1", "2", "3"]);
});

test("TB4-2: the Number editor reads the UI language — “8,849” is read as 8849 in English, “8848,86” in Bulgarian — and rounds to 3 decimals on leaving", async ({ page }) => {
  await openQuiz(page);
  await addTiebreak(page);
  await pane(page).locator(".quiz-qcard-open").first().click();
  const field = root(page).locator("[data-number-answer]");
  await field.fill("8,849");
  await expect(root(page).locator("[data-number-read]")).toHaveText("Read as 8849");
  await field.fill("3.14159");
  await root(page).locator("[data-number-unit]").focus();
  await expect(field).toHaveValue("3.142");
  await expect(root(page).locator("[data-number-read]")).toHaveText("Read as 3.142");
  await field.fill("1,5");
  await root(page).locator("[data-number-unit]").focus();
  await expect(root(page).locator("[data-number-error]")).toBeVisible();

  await page.evaluate(() => { localStorage.setItem("quizzard:v1:lang", JSON.stringify("bg")); });
  await page.reload();
  await expect(field).toBeVisible();
  await field.fill("8848,86");
  await expect(root(page).locator("[data-number-read]")).toHaveText("Прочетено: 8848,86");
  await expect(root(page).locator("[data-number-error]")).toBeHidden();
  await expect.poll(async () => ((await stored(page))[0]?.quiz.rounds[2]?.questions[0] as unknown as { answer: { value?: number } } | undefined)?.answer.value).toBe(8848.86);
});

test("TB4-3: the tiebreak keeps its last question; its questions are not played from, have no points and need no music", async ({ page }) => {
  await openQuiz(page, pubNight({ settings: { teams: 4, music: true } }));
  await expect(root(page).locator("[data-quiz-no-music]")).toHaveAttribute("data-quiz-no-music", "4");
  await addTiebreak(page);
  const questions = pane(page).locator(".quiz-qcard");
  await fromMenu(questions.first(), "data-delete");
  await expect(questions).toHaveCount(2);
  await fromMenu(questions.first(), "data-delete");
  await expect(pane(page).locator(".quiz-qcard")).toHaveCount(1);
  await expect(pane(page).locator("[data-tiebreak-keep-one]")).toHaveText("Keep at least one question, or remove the tiebreak questions.");
  await expect(pane(page).locator(".quiz-qcard .quiz-fact--points, .quiz-qcard [data-slide-points]")).toHaveCount(0);
  await pane(page).locator(".quiz-qcard [data-more]").click();
  await expect(page.locator("[data-sheet] [data-preview]")).toBeVisible();
  await expect(page.locator("[data-sheet] [data-delete]")).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("[data-sheet] [data-duplicate]")).toBeEnabled();
  await expect(page.locator("[data-sheet] [data-play-from], [data-sheet] [data-move-round-menu]")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // The settings: its time, no points, its rules empty with the stage's text as the placeholder.
  await pane(page).locator("[data-round-settings] summary").click();
  await expect(pane(page).locator("[data-round-gist]")).toHaveText("30 s");
  await expect(pane(page).locator("[data-tiebreak-points]")).toContainText("No points");
  await expect(pane(page).locator("[data-round-rules]")).toHaveValue("");
  await expect(pane(page).locator("[data-round-rules]")).toHaveAttribute("placeholder", /closest answer wins/);
  await expect(pane(page).locator("[data-round-one-by-one], [data-round-auto], [data-duplicate-round]")).toHaveCount(0);

  await toRounds(page);
  await expect(root(page).locator("[data-quiz-no-music]")).toHaveAttribute("data-quiz-no-music", "4");

  // Preview: the tiebreak's slide has no round place and no points.
  await card(page).locator("[data-more]").click();
  await expect(page.locator("[data-sheet] [data-play-from], [data-sheet] [data-move-top]")).toHaveCount(0);
  await page.locator("[data-sheet] [data-preview]").click();
  const slide = root(page).locator("[data-preview-slide]");
  await expect(slide.locator(".quiz-slide-round")).toHaveText("Tiebreak");
  await expect(slide.locator("[data-slide-points]")).toHaveCount(0);
  await expect(slide.locator("[data-slide-time]")).toBeVisible();
  await root(page).locator("[data-previous]").click();
  await expect(slide.locator(".quiz-slide-round")).toContainText("Music");
  await expect(slide.locator(".quiz-slide-round")).toContainText("Round");
  await expect(slide.locator("[data-slide-points]")).toBeVisible();
});

test("TB4-4: removed from its card at once with Undo; with written questions it asks first", async ({ page }) => {
  await openQuiz(page);
  await addTiebreak(page);
  await toRounds(page);
  await fromMenu(card(page), "data-delete");
  await expect(toastWith(page, "Tiebreak questions removed")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(section(page).locator("[data-add-tiebreak]")).toBeFocused();
  // Undo brings it back and shows it.
  await undoToast(page).click();
  await expect(pane(page).locator("#quiz-round-title")).toHaveText("Tiebreak questions");
  await expect(card(page)).toContainText("3 questions");
  await expect.poll(async () => (await storedShape(page)).at(-1)?.kind).toBe("tiebreak");

  await pane(page).locator(".quiz-qcard-open").first().click();
  await root(page).locator("[data-prompt]").fill("In which year did the Berlin Wall fall?");
  await root(page).locator("[data-done]").click();
  await fromMenu(pane(page).locator(".quiz-round-head"), "data-delete");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Remove the tiebreak questions?");
  await dialog.getByRole("button", { name: "Remove tiebreak questions" }).click();
  await expect(toastWith(page, "Tiebreak questions removed")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect.poll(async () => (await storedShape(page)).map((round) => round.kind)).toEqual(["standard", "standard"]);
});

test("TB4-5: a quiz with only its tiebreak shows the empty state, and the tiebreak stays reachable", async ({ page }) => {
  const base = pubNight();
  const tiebreak = { id: "t1", kind: "tiebreak", name: "Tiebreak", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions: [{ id: "tq1", kind: "text", prompt: "How many keys has a piano?", answer: { type: "number", value: 88 } }] };
  const only: SeedFile = { ...base, media: [], quiz: { ...base.quiz, id: "tb-only", rounds: [tiebreak] } };
  await openQuiz(page, only);
  await expect(root(page).locator(".quiz-empty")).toBeVisible();
  await expect(tool(page).locator("[data-total-rounds]")).toHaveText("0");
  await expect(card(page)).toContainText("1 question");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`TB4-6: no serious accessibility problem on the quiz and the tiebreak's pane (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openQuiz(page);
    await axe(page, "quiz without tiebreak");
    await addTiebreak(page);
    await pane(page).locator("[data-round-settings] summary").click();
    await axe(page, "tiebreak pane");
    await toRounds(page);
    await expect(card(page)).toBeVisible();
    await axe(page, "quiz with tiebreak");
  });
}
