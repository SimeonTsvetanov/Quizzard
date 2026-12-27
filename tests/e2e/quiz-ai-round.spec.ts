import { expect, test, type Locator, type Page } from "@playwright/test";
import { copyPrompt, dialog, fence, field, make, noPictures } from "./support/ai.ts";
import { type SeedFile, type SeedRound, axe, openQuiz, pubNight, root, stored, undoToast } from "./support/quiz-ux.ts";
import { openAi } from "./support/quiz-desk.ts";

// "Add a round with AI" (DECISIONS 2026-12-13): in a quiz made by hand, one round of the kind chosen — its settings
// shown by kind — and, every time, 3 more tiebreak questions after the quiz's own. Undo takes back the round and
// exactly those questions. On a phone and on a desktop (projects mobile-chrome and chromium).

/** A tiebreak round of hand-written questions, as the creator stores it. */
function tiebreakRound(questions: readonly (readonly [string, number])[]): SeedRound {
  const defaults = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
  return { id: "t1", kind: "tiebreak", name: "Tiebreak", defaults, questions: questions.map(([prompt, value], index) => ({ id: `tq${String(index + 1)}`, kind: "text", prompt, answer: { type: "number", value } })) };
}

/** Three tiebreak questions written by hand. */
const OWN: readonly (readonly [string, number])[] = [["How many keys has a piano?", 88], ["In what year did the Berlin Wall fall?", 1989], ["How many bones has an adult?", 206]];
/** Three more, as the assistant writes them. */
const NEW = [{ q: "How tall is Mount Everest in metres?", number: 8849 }, { q: "In what year was the first e-mail sent?", number: 1971 }, { q: "How many teeth has an adult?", number: 32 }];

/** "Pub night" with the given tiebreak questions last. */
function withTiebreak(questions: readonly (readonly [string, number])[]): SeedFile {
  const base = pubNight();
  return { ...base, quiz: { ...base.quiz, rounds: [...base.quiz.rounds, tiebreakRound(questions)] } };
}

/** The stored quiz's rounds as "kind:name:questions". */
const shape = async (page: Page): Promise<string[]> => ((await stored(page))[0]?.quiz.rounds ?? []).map((round) => `${round.kind ?? "standard"}:${round.name}:${String(round.questions.length)}`);
/** The stored tiebreak's questions, in order ("" for an empty one). */
const tiebreakTexts = async (page: Page): Promise<string[]> => ((await stored(page))[0]?.quiz.rounds.find((round) => round.kind === "tiebreak")?.questions ?? []).map((question) => question.prompt);

/** The stored Safe's time per question and bonus. */
const safeSettings = (page: Page): Promise<unknown> =>
  page.evaluate(() => new Promise<unknown>((resolve) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const all = request.result.transaction("quizzes").objectStore("quizzes").getAll();
      all.onsuccess = () => {
        request.result.close();
        const rounds = (all.result[0] as { quiz: { rounds: { kind: string; defaults: { seconds: number }; data?: { bonus?: number } }[] } }).quiz.rounds;
        const found = rounds.find((round) => round.kind === "safe");
        resolve([found?.defaults.seconds, found?.data?.bonus]);
      };
    };
  }));

/** The window's settings of one kind. */
const block = (page: Page, kind: string): Locator => dialog(page).locator(`[data-ai-round-kind="${kind}"]`);

/** Chooses a kind of round by its tile. */
async function choose(page: Page, kind: string): Promise<void> {
  await dialog(page).locator(`[data-ai-kind="${kind}"]`).check();
  await expect(block(page, kind)).toBeVisible();
}

/** Opens "Add a round with AI" in the open quiz. */
async function openRoundJob(page: Page): Promise<void> {
  await openAi(page, "round");
  await expect(dialog(page).locator("h2")).toHaveText("Add a round with AI");
}

test.describe("AI: Add a round with AI", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("the kind comes first; each kind shows its own settings from the editor's defaults, and the topic stays", async ({ page }) => {
    await openQuiz(page, pubNight());
    await expect(root(page).locator("[data-ai-open-rounds]")).toHaveCount(0);
    await openRoundJob(page);
    const kinds = dialog(page).locator("[data-ai-kinds] .quiz-ai-kind-name");
    await expect(kinds).toHaveText(["Standard", "Golden pyramid", "Safe", "Make the quizmaster laugh", "Free game"]);
    await expect(dialog(page).locator('[data-ai-kind="standard"]')).toBeChecked();
    await expect(dialog(page).locator("[data-ai-round-tiebreak]")).toHaveText("Also adds 3 tiebreak questions after the ones your quiz has.");
    await dialog(page).locator("[data-ai-topic]").fill("Rivers");
    // Standard: questions, time, points, kinds of answer, pictures.
    const standard = block(page, "standard");
    await expect(standard.locator("[data-ai-round-questions]")).toHaveValue("6");
    await expect(standard.locator("[data-ai-round-seconds]")).toHaveValue("30");
    await expect(standard.locator("[data-ai-round-points]")).toHaveValue("1");
    await expect(dialog(page).locator("[data-ai-answer-open]")).toBeVisible();
    await expect(dialog(page).locator("[data-ai-pictures]")).toBeVisible();
    await expect(dialog(page).locator("[data-ai-audio], [data-ai-video], [data-ai-rounds]")).toHaveCount(0);
    await axe(page, "ai-round-window");

    await choose(page, "pyramid");
    await expect(standard).toBeHidden();
    await expect(block(page, "pyramid").locator("[data-ai-round-note]")).toHaveText("4 questions on one screen; they ask for 1, 2, 3, and 4 answers.");
    await expect(block(page, "pyramid").locator("select")).toHaveCount(1);
    await expect(block(page, "pyramid").locator("[data-ai-round-seconds]")).toHaveValue("60");
    await expect(dialog(page).locator("[data-ai-answer-open]")).toBeHidden();
    await expect(dialog(page).locator("[data-ai-pictures]")).toBeHidden();

    await choose(page, "safe");
    await expect(block(page, "safe").locator("[data-ai-round-note]")).toContainText("5 questions, each answered with one digit");
    await expect(block(page, "safe").locator("[data-ai-round-seconds]")).toHaveValue("45");
    await expect(block(page, "safe").locator("[data-ai-round-bonus]")).toHaveValue("3");
    await expect(dialog(page).locator("[data-ai-pictures]")).toBeVisible();

    await choose(page, "laugh");
    await expect(block(page, "laugh").locator("[data-ai-round-seconds] option:checked")).toHaveText("5 min");
    await expect(block(page, "laugh").locator("[data-ai-round-first]")).toHaveValue("3");
    await expect(block(page, "laugh").locator("[data-ai-round-second]")).toHaveValue("1");
    await expect(dialog(page).locator("[data-ai-difficulty]")).toBeHidden();

    await choose(page, "task");
    await expect(block(page, "task").locator("[data-ai-round-seconds] option:checked")).toHaveText("3 min");
    await expect(block(page, "task").locator("[data-ai-round-points]")).toHaveValue("3");
    await block(page, "task").locator("[data-ai-round-points]").selectOption("5");
    await expect(dialog(page).locator("[data-ai-topic]")).toHaveValue("Rivers");
    const prompt = await copyPrompt(page);
    expect(prompt).toContain("# Add a round to a Quizmage quiz");
    expect(prompt).toContain("- The round: ONE free game (type `task`): a task the teams do in 3 minutes, for up to 5 points");
    expect(prompt).toContain("- Tiebreak: exactly 3 new tiebreak questions, as the list's last item");

    // The kind chosen last and its settings are kept for the next time.
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await openRoundJob(page);
    await expect(dialog(page).locator('[data-ai-kind="task"]')).toBeChecked();
    await expect(block(page, "task").locator("[data-ai-round-points]")).toHaveValue("5");
  });

  test("a Safe takes the settings chosen: time and bonus on the round, never asked of the assistant", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    await choose(page, "safe");
    await block(page, "safe").locator("[data-ai-round-seconds]").selectOption("60");
    await block(page, "safe").locator("[data-ai-round-bonus]").selectOption("7");
    await noPictures(page);
    await copyPrompt(page);
    const digits = [1, 2, 3, 4, 5].map((digit) => ({ q: `Digit ${String(digit)}?`, digit }));
    await field(page).fill(fence([{ type: "safe", name: "The safe", bonus: 2, questions: digits }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "safe:The safe:5", "tiebreak:Tiebreak:6"]);
    expect(await safeSettings(page)).toEqual([60, 7]);
  });

  test("Custom… takes any time in the limits: typed seconds for a question, minutes for a whole round, and kept for the next time", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    // The list now reaches 10 minutes; Custom… opens a field that brings an odd time inside the limits.
    const standard = block(page, "standard");
    await expect(standard.locator("[data-ai-round-seconds] option").last()).toHaveText("Custom…");
    await expect(standard.locator("[data-ai-round-seconds] option").nth(-2)).toHaveText("10 min");
    const typed = standard.locator("[data-ai-round-seconds-custom]");
    await expect(typed).toBeHidden();
    await standard.locator("[data-ai-round-seconds]").selectOption("custom");
    await expect(typed).toHaveValue("30");
    await typed.fill("9000");
    await typed.blur();
    await expect(typed).toHaveValue("600");
    await choose(page, "task");
    const task = block(page, "task");
    await task.locator("[data-ai-round-seconds]").selectOption("custom");
    await task.locator("[data-ai-round-seconds-custom]").fill("7.5");
    await task.locator("[data-ai-round-seconds-custom]").blur();
    expect(await copyPrompt(page)).toContain("a task the teams do in 7.5 minutes");
    await page.keyboard.press("Escape");
    await openRoundJob(page);
    await expect(block(page, "task").locator("[data-ai-round-seconds-custom]")).toHaveValue("7.5");
    await choose(page, "safe");
    await block(page, "safe").locator("[data-ai-round-seconds]").selectOption("custom");
    await block(page, "safe").locator("[data-ai-round-seconds-custom]").fill("75");
    await block(page, "safe").locator("[data-ai-round-seconds-custom]").blur();
    await noPictures(page);
    await copyPrompt(page);
    const digits = [1, 2, 3, 4, 5].map((digit) => ({ q: `Digit ${String(digit)}?`, digit }));
    await field(page).fill(fence([{ type: "safe", name: "The safe", questions: digits }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => safeSettings(page)).toEqual([75, 3]);
    await openRoundJob(page);
    await expect(block(page, "standard").locator("[data-ai-round-seconds-custom]")).toHaveValue("600");
  });

  test("a standard round on a quiz with 3 hand-written tiebreak questions: those stay first, 3 more come after; Undo takes back exactly those", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    await noPictures(page);
    const prompt = await copyPrompt(page);
    expect(prompt).toContain("- The round: ONE standard round of 6 questions");
    expect(prompt).toContain(`3. ${OWN[2]?.[0] ?? ""}`);
    await field(page).fill(fence([{ name: "Rivers", questions: [{ q: "Longest river?", a: "Nile" }, { q: "Does the Danube reach the sea?", a: true }] }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "standard:Rivers:2", "tiebreak:Tiebreak:6"]);
    expect(await tiebreakTexts(page)).toEqual([...OWN.map(([prompt]) => prompt), ...NEW.map((one) => one.q)]);
    await expect(page.locator("[data-toasts]")).toContainText("“Rivers” added · +3 tiebreak questions.");
    await undoToast(page).click();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "tiebreak:Tiebreak:3"]);
    expect(await tiebreakTexts(page)).toEqual(OWN.map(([prompt]) => prompt));
  });

  test("a quiz without tiebreak questions gets them; an answer with two rounds gives the first of the kind chosen and says so", async ({ page }) => {
    await openQuiz(page, pubNight());
    await openRoundJob(page);
    await choose(page, "pyramid");
    await copyPrompt(page);
    const pyramid = { type: "pyramid", name: "Pyramid", questions: [1, 2, 3, 4].map((n) => ({ q: `Name ${String(n)}`, accepted: Array.from({ length: n + 1 }, (_unused, index) => `A${String(index)}`) })) };
    await field(page).fill(fence([{ name: "Plain", questions: [{ q: "One?", a: "1" }] }, pyramid, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "pyramid:Pyramid:4", "tiebreak:Tiebreak:3"]);
    await expect(page.locator("[data-toasts]")).toContainText("“Pyramid” added · +3 tiebreak questions. The answer had 2 rounds: only this one was added.");
    await undoToast(page).click();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1"]);
  });

  test("no tiebreak questions in the answer: the round is still added and the note says so", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    await choose(page, "laugh");
    await copyPrompt(page);
    await field(page).fill(fence([{ type: "laugh", name: "Jokes" }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "laugh:Jokes:1", "tiebreak:Tiebreak:3"]);
    await expect(page.locator("[data-toasts]")).toContainText("“Jokes” added. No tiebreak questions came: “Write tiebreak questions with AI” writes them.");
  });

  test("a tiebreak with room for one: the line and the instructions ask for 1, and the note says no more fit", async ({ page }) => {
    const many = Array.from({ length: 49 }, (_unused, index) => [`Question ${String(index + 1)}?`, index] as const);
    await openQuiz(page, withTiebreak(many));
    await openRoundJob(page);
    await expect(dialog(page).locator("[data-ai-round-tiebreak]")).toHaveText("Also adds 1 tiebreak question after the ones your quiz has.");
    await noPictures(page);
    expect(await copyPrompt(page)).toContain("- Tiebreak: exactly 1 new tiebreak question, as the list's last item");
    await field(page).fill(fence([{ name: "Small", questions: [{ q: "One?", a: "1" }] }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => (await tiebreakTexts(page)).length).toBe(50);
    expect((await tiebreakTexts(page)).at(-1)).toBe(NEW[0]?.q);
    await expect(page.locator("[data-toasts]")).toContainText("“Small” added · +1 tiebreak question: no more fit (50 at most).");
  });
  test("the answer is read for the instructions given: a Safe asked, the Pyramid tile clicked after copying — the Safe comes with its settings", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    await choose(page, "safe");
    await block(page, "safe").locator("[data-ai-round-bonus]").selectOption("6");
    await noPictures(page);
    await copyPrompt(page);
    await choose(page, "pyramid");
    const digits = [1, 2, 3, 4, 5].map((digit) => ({ q: `Digit ${String(digit)}?`, digit }));
    await field(page).fill(fence([{ type: "safe", name: "The safe", bonus: 1, questions: digits }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "safe:The safe:5", "tiebreak:Tiebreak:6"]);
    await expect(page.locator("[data-toasts]")).toContainText("“The safe” added · +3 tiebreak questions.");
    await expect(page.locator("[data-toasts]")).not.toContainText("came");
    expect(await safeSettings(page)).toEqual([45, 6]);
  });

  test("no round of the kind asked for: the window lists it as a problem to send back, and nothing is added", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    await choose(page, "pyramid");
    await copyPrompt(page);
    await field(page).fill(fence([{ name: "Plain", questions: [{ q: "One?", a: "1" }] }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page).locator("[data-ai-problems] li")).toHaveText(['No round of the kind asked for came. Send ONE round with "type": "pyramid". (rounds)']);
    await expect(dialog(page).locator("[data-ai-as-is]")).toHaveCount(0);
    expect(await shape(page)).toEqual(["standard:History:3", "standard:Music:1", "tiebreak:Tiebreak:3"]);
  });

  test("a standard round with more questions than asked keeps the first ones and says so", async ({ page }) => {
    await openQuiz(page, withTiebreak(OWN));
    await openRoundJob(page);
    await block(page, "standard").locator("[data-ai-round-questions]").selectOption("3");
    await noPictures(page);
    await copyPrompt(page);
    await field(page).fill(fence([{ name: "Five", questions: [1, 2, 3, 4, 5].map((n) => ({ q: `Q${String(n)}?`, a: "!" })) }, { type: "tiebreak", questions: NEW }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(["standard:History:3", "standard:Music:1", "standard:Five:3", "tiebreak:Tiebreak:6"]);
    await expect(page.locator("[data-toasts]")).toContainText("“Five” added · +3 tiebreak questions. Kept 3 of 5 questions.");
  });
});
