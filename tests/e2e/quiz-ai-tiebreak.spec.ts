import { expect, test, type Page } from "@playwright/test";
import { copyPrompt, dialog, fence, field, make, noPictures } from "./support/ai.ts";
import { axe, openQuiz, pubNight, root, screen, undoToast } from "./support/quiz-ux.ts";

// The tiebreak questions an AI writes after a quiz is made (DECISIONS 2026-12-02): an empty quiz filled through
// "Write rounds with AI" gets its 5 with the rounds; an answer short of them is taken "as it is" with empty ones,
// which "Write tiebreak questions with AI" fills later. Moni's case: "Краставица", 0 rounds, Gemini.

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

/** Opens "Write rounds with AI" in the empty quiz and copies its instructions. */
async function writeRounds(page: Page): Promise<string> {
  await openQuiz(page, EMPTY);
  await root(page).locator("[data-ai-open-rounds]").click();
  await noPictures(page);
  return copyPrompt(page);
}

/** Back from the round's own screen (a phone) to the quiz, where its AI buttons are. */
async function toQuiz(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile && (await screen(page, "round").isVisible())) await page.goBack();
  await expect(root(page).locator("[data-tiebreak-card]")).toBeVisible();
}

test.describe("AI: the tiebreak questions after the quiz is made", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("an empty quiz: Write rounds with AI asks for the 5 tiebreak questions and makes them; Undo takes them away with the rounds", async ({ page }) => {
    const prompt = await writeRounds(page);
    expect(prompt).toContain("- Tiebreak: exactly 5 new tiebreak questions, as the list's last item");
    expect(prompt).toContain("It has no tiebreak questions yet.");
    await field(page).fill(fence([...ROUNDS, { type: "tiebreak", questions: TIEBREAK }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => (await rounds(page)).map((round) => `${round.kind}:${round.name}:${String(round.questions.length)}`)).toEqual(["standard:Зеленчуци:3", "standard:Градина:3", "tiebreak:Дузпи:5"]);
    const tiebreak = (await rounds(page)).at(-1);
    expect(tiebreak?.questions.map((question) => question.answer.type)).toEqual(Array(5).fill("number"));
    expect(await tiebreakLines(page)).toEqual(TIEBREAK.map((one) => `${one.q} = ${String(one.number)}`));
    await expect(page.locator("[data-toasts]")).toContainText("2 rounds added. 5 tiebreak questions added");
    // Five it can play: the quiz offers no "Write tiebreak questions with AI" any more.
    await expect(root(page).locator("[data-tiebreak-card]")).toContainText("5 questions");
    await expect(root(page).locator('[data-screen="quiz"] .quiz-pane--rounds [data-ai-open-tiebreak]')).toHaveCount(0);
    await undoToast(page).click();
    await expect.poll(async () => (await rounds(page)).length).toBe(0);
  });

  test("rounds only: the window says the tiebreak questions are missing; as it is makes 5 empty ones, which Write tiebreak questions with AI fills; Undo", async ({ page, isMobile }) => {
    await writeRounds(page);
    await field(page).fill(fence(ROUNDS));
    await make(page).click();
    const problems = dialog(page).locator("[data-ai-problems]");
    await expect(problems.locator("li")).toHaveText(['New tiebreak questions asked for: 5, each with "q" and one "number"; the answer has 0 that can be played. (tiebreak)']);
    await expect(problems).toContainText("“Write tiebreak questions with AI” fills them later");
    await problems.locator("[data-ai-as-is]").click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => tiebreakLines(page)).toEqual(["", "", "", "", ""]);
    await expect(root(page).locator("[data-tiebreak-card]")).toContainText("5 not finished");

    // The quiz's AI buttons now include "Write tiebreak questions with AI": three, one under the other.
    const tools = root(page).locator(".quiz-pane--rounds .quiz-ai-tools");
    await expect(tools).toHaveAttribute("data-count", "3");
    await tools.locator("[data-ai-open-tiebreak]").click();
    await expect(dialog(page).locator("h2")).toHaveText("Write tiebreak questions with AI");
    await expect(dialog(page).locator("[data-ai-per-round]")).toHaveValue("5");
    await expect(dialog(page).locator("[data-ai-per-round] option")).toHaveText(["1", "2", "3", "4", "5"]);
    await expect(dialog(page).locator("[data-ai-pictures], [data-ai-answer-open], [data-ai-rounds]")).toHaveCount(0);
    await axe(page, "ai-tiebreak-window");
    const prompt = await copyPrompt(page);
    expect(prompt).toContain("# Add tiebreak questions to a Quizmage quiz");
    expect(prompt).toContain("- Language of the questions: Bulgarian (\"bg\")\n- Exactly 5 new tiebreak questions\n- Pictures: no");
    expect(prompt).toContain("1. Краставицата плод ли е?");
    await field(page).fill(fence({ questions: TIEBREAK }));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    // They take the empty questions' places: still five, all of them playable; the tiebreak is open.
    await expect.poll(() => tiebreakLines(page)).toEqual(TIEBREAK.map((one) => `${one.q} = ${String(one.number)}`));
    await expect(screen(page, "round")).toBeVisible();
    await expect(page.locator("[data-toasts]")).toContainText("5 tiebreak questions added");
    await undoToast(page).click();
    await expect.poll(() => tiebreakLines(page)).toEqual(["", "", "", "", ""]);
    await toQuiz(page, isMobile);
  });

  test("a quiz with its 5: the button is only in the tiebreak, asks for 1–5 more (3 first) and adds them after its own", async ({ page }) => {
    await writeRounds(page);
    await field(page).fill(fence([...ROUNDS, { type: "tiebreak", questions: TIEBREAK }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await root(page).locator("[data-tiebreak-card] .quiz-round-open").click();
    await expect(screen(page, "round")).toBeVisible();
    await root(page).locator("[data-ai-open-tiebreak]").click();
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
