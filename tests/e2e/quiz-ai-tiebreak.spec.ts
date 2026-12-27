import { expect, test, type Page } from "@playwright/test";
import { copyPrompt, dialog, fence, field, make, noPictures } from "./support/ai.ts";
import { type SeedFile, axe, openQuiz, pubNight, root, screen, undoToast } from "./support/quiz-ux.ts";
import { isDesk, offersAi, openAi } from "./support/quiz-desk.ts";

// The tiebreak questions an AI writes after a quiz is made: "Add a round with AI" brings 3 more every time
// (DECISIONS 2026-12-13); an answer without them still adds its round, and "Write tiebreak questions with AI" writes
// them alone. Moni's case: "Краставица", 0 rounds, Gemini.

/** The quiz Moni started from: Bulgarian, no rounds, no tiebreak. */
const EMPTY = pubNight({ name: "Краставица", language: "bg", rounds: [] });

/** Two standard rounds of three questions, as the assistant wrote them. */
const ROUNDS = [
  { name: "Зеленчуци", questions: [{ q: "Краставицата плод ли е?", a: true }, { q: "Откъде е доматът?", a: "Америка" }, { q: "Колко е 2 + 2?", options: ["3", "4"], correct: 2 }] },
  { name: "Градина", questions: [{ q: "Какво е лехата?", a: "Ивица земя" }, { q: "Тиквата расте ли на дърво?", a: false }, { q: "Цвят на морковите?", a: "Оранжев" }] },
];

/** Five tiebreak questions, each answered with one number. */
const TIEBREAK = [
  { q: "Колко клавиша има пианото?", number: 88 },
  { q: "В коя година падна Берлинската стена?", number: 1989 },
  { q: "Колко кости има тялото на възрастен човек?", number: 206 },
  { q: "Колко метра е висок Еверест?", number: 8848.86, unit: "m" },
  { q: "В коя година е изпратен първият имейл?", number: 1971 },
];

/** The stored quiz's rounds: kind, name and each question's text and answer type. */
const rounds = (page: Page): Promise<{ kind: string; name: string; questions: { prompt: string; answer: { type: string; value?: number } }[] }[]> =>
  page.evaluate(() => new Promise((resolve) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const all = request.result.transaction("quizzes").objectStore("quizzes").getAll();
      all.onsuccess = () => {
        request.result.close();
        resolve(((all.result[0] as { quiz?: { rounds?: never[] } } | undefined)?.quiz?.rounds ?? []));
      };
    };
  }));

/** The stored tiebreak's questions as "text = number" ("" for an empty one). */
async function tiebreakLines(page: Page): Promise<string[]> {
  const tiebreak = (await rounds(page)).find((round) => round.kind === "tiebreak");
  return (tiebreak?.questions ?? []).map((question) => (question.prompt === "" ? "" : `${question.prompt} = ${String(question.answer.value)}`));
}

/** Opens "Add a round with AI" in a quiz (the empty one by default) and copies its instructions. */
async function addRound(page: Page, file: SeedFile = EMPTY): Promise<string> {
  await openQuiz(page, file);
  await openAi(page, "round");
  await noPictures(page);
  return copyPrompt(page);
}

/** "Краставица" with its 5 tiebreak questions written by hand. */
function withFive(): SeedFile {
  const defaults = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
  const questions = TIEBREAK.map((one, index) => ({ id: `tq${String(index + 1)}`, kind: "text", prompt: one.q, answer: { type: "number", value: one.number } }));
  return pubNight({ name: "Краставица", language: "bg", rounds: [{ id: "t1", kind: "tiebreak", name: "Дузпи", defaults, questions }] });
}

/** Back from the round's own screen (a phone) to the quiz, where its AI buttons are. */
async function toQuiz(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile && (await screen(page, "round").isVisible())) await page.goBack();
  await expect(root(page).locator("[data-tiebreak-card]")).toBeVisible();
}

test.describe("AI: the tiebreak questions after the quiz is made", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("an empty quiz: Add a round with AI asks for 3 tiebreak questions and makes a tiebreak of them; Undo takes them away with the round", async ({ page }) => {
    const prompt = await addRound(page);
    expect(prompt).toContain("- Tiebreak: exactly 3 new tiebreak questions, as the list's last item");
    expect(prompt).toContain("It has no tiebreak questions yet.");
    await field(page).fill(fence([ROUNDS[0], { type: "tiebreak", questions: TIEBREAK.slice(0, 3) }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => (await rounds(page)).map((round) => `${round.kind}:${round.name}:${String(round.questions.length)}`)).toEqual(["standard:Зеленчуци:3", "tiebreak:Дузпи:3"]);
    const tiebreak = (await rounds(page)).at(-1);
    expect(tiebreak?.questions.map((question) => question.answer.type)).toEqual(Array(3).fill("number"));
    expect(await tiebreakLines(page)).toEqual(TIEBREAK.slice(0, 3).map((one) => `${one.q} = ${String(one.number)}`));
    await expect(page.locator("[data-toasts]")).toContainText("“Зеленчуци” added · +3 tiebreak questions.");
    // Fewer than 5 it can play: the quiz offers "Write tiebreak questions with AI" too.
    await expect(root(page).locator("[data-tiebreak-card]")).toContainText("3 questions");
    if (!isDesk(page)) expect(await offersAi(page, "tiebreak")).toBe(true); // the workspace's list is opened in the next test: here Undo waits
    await undoToast(page).click();
    await expect.poll(async () => (await rounds(page)).length).toBe(0);
  });

  test("a round only: no problem step, the note says the tiebreak questions are missing; Write tiebreak questions with AI writes them; Undo", async ({ page, isMobile }) => {
    await addRound(page);
    await field(page).fill(fence([ROUNDS[0]]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator("[data-toasts]")).toContainText("“Зеленчуци” added. No tiebreak questions came: “Write tiebreak questions with AI” writes them.");
    await expect.poll(async () => (await rounds(page)).map((round) => round.kind)).toEqual(["standard"]);

    // The quiz now offers "Write tiebreak questions with AI": in the phone's steps the third button, one under the other.
    if (!isDesk(page)) await expect(root(page).locator(".quiz-pane--rounds .quiz-ai-tools")).toHaveAttribute("data-count", "3");
    await openAi(page, "tiebreak");
    await expect(dialog(page).locator("h2")).toHaveText("Write tiebreak questions with AI");
    await expect(dialog(page).locator("[data-ai-per-round]")).toHaveValue("5");
    await expect(dialog(page).locator("[data-ai-per-round] option")).toHaveText(["1", "2", "3", "4", "5"]);
    await expect(dialog(page).locator("[data-ai-pictures], [data-ai-answer-open], [data-ai-rounds], [data-ai-kinds]")).toHaveCount(0);
    await axe(page, "ai-tiebreak-window");
    const prompt = await copyPrompt(page);
    expect(prompt).toContain("# Add tiebreak questions to a Quizmage quiz");
    expect(prompt).toContain("- Language of the questions: Bulgarian (\"bg\")\n- Exactly 5 new tiebreak questions\n- Pictures: no");
    expect(prompt).toContain("1. Краставицата плод ли е?");
    await field(page).fill(fence({ questions: TIEBREAK }));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => tiebreakLines(page)).toEqual(TIEBREAK.map((one) => `${one.q} = ${String(one.number)}`));
    await expect(screen(page, "round")).toBeVisible();
    await expect(page.locator("[data-toasts]")).toContainText("5 tiebreak questions added");
    await undoToast(page).click();
    await expect.poll(() => tiebreakLines(page)).toEqual([]);
    if (isMobile && (await screen(page, "round").isVisible())) await page.goBack();
    // The phone's steps keep a place for the tiebreak questions; the workspace adds them from "+ Round".
    if (isDesk(page)) await expect(root(page).locator("[data-tiebreak-card]")).toHaveCount(0);
    else await expect(root(page).locator("[data-tiebreak] [data-add-tiebreak]")).toBeVisible();
  });

  test("a quiz with its 5: Add a round with AI adds 3 more after them, in order; Undo leaves the 5", async ({ page }) => {
    const prompt = await addRound(page, withFive());
    expect(prompt).toContain(`5. ${TIEBREAK[4]?.q ?? ""}`);
    const more = [{ q: "Колко са зъбите на възрастен?", number: 32 }, { q: "Колко струни има цигулката?", number: 4 }, { q: "Колко са дните във високосна година?", number: 366 }];
    await field(page).fill(fence([ROUNDS[1], { type: "tiebreak", questions: more }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    const own = TIEBREAK.map((one) => `${one.q} = ${String(one.number)}`);
    await expect.poll(() => tiebreakLines(page)).toEqual([...own, ...more.map((one) => `${one.q} = ${String(one.number)}`)]);
    await expect.poll(async () => (await rounds(page)).map((round) => round.kind)).toEqual(["standard", "tiebreak"]);
    await undoToast(page).click();
    await expect.poll(() => tiebreakLines(page)).toEqual(own);
  });

  test("a quiz with its 5: Write tiebreak questions with AI is only in the tiebreak, asks for 1–5 more (3 first) and adds them after its own", async ({ page, isMobile }) => {
    await openQuiz(page, withFive());
    await toQuiz(page, isMobile);
    // The workspace opens this quiz at its only round, the tiebreak itself: there it is offered.
    expect(await offersAi(page, "tiebreak")).toBe(isDesk(page));
    await root(page).locator('[data-focus="round:t1"]').click();
    await expect(screen(page, "round")).toBeVisible();
    await openAi(page, "tiebreak");
    await expect(dialog(page).locator("[data-ai-per-round]")).toHaveValue("3");
    await expect(dialog(page)).toContainText("This quiz has its 5 tiebreak questions.");
    const prompt = await copyPrompt(page);
    expect(prompt).toContain("- Exactly 3 new tiebreak questions");
    expect(prompt).toContain(`5. ${TIEBREAK[4]?.q ?? ""}`);
    await field(page).fill(fence({ tiebreak: [{ q: "Колко са зъбите на възрастен?", number: 32 }] }));
    await make(page).click();
    await expect(dialog(page).locator("[data-ai-problems] li")).toHaveText([/asked for: 3, .* the answer has 1 that can be played/]);
    await dialog(page).locator("[data-ai-as-is]").click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => (await tiebreakLines(page)).at(-1)).toBe("Колко са зъбите на възрастен? = 32");
    expect(await tiebreakLines(page)).toHaveLength(6);
  });
});
