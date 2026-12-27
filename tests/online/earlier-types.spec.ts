import { type Page, expect, test } from "@playwright/test";
import { control } from "../e2e/support/quiz-ux.ts";
import { answerField, expectSaved, optionButton, saveLine } from "./support/answer-page.ts";
import { joinTitle } from "./support/join-page.ts";
import { gameQuiz, roundPoints, startGame, toAsked } from "./support/real-game.ts";
import { markRow, toMarking } from "./support/marking.ts";
import { backButton, handedAnswers, handedLine, openChip, strip, todoButton, words } from "./support/round-page.ts";

// The host pushes on through a whole round before anybody answers, and a phone fills in every earlier question
// afterwards, as people do — taps, typing, the way back (docs/online/EARLIER-ANSWERS.md): one question of each answer type
// a phone has in such a round, then the five digits of a Safe. Every answer is in the marking and in the points. (A list is
// answered on phones only in a Golden pyramid, all of it on one screen: pyramid-ten.spec.ts.)

const QUIZ_ID = "online-earlier-types";
const DEFAULTS = { seconds: 120, points: { value: 1 }, questionKind: "text" };
const Q = {
  open: "What is the capital of Norway?",
  choice: "Which planet is called the Red Planet?",
  trueFalse: "The Danube flows through Vienna.",
  number: "How many players has a football team on the pitch?",
  last: "What is the capital of Italy?",
} as const;
/** The Safe's code. */
const CODE = [4, 0, 7, 1, 9] as const;
const digitPrompt = (no: number): string => `Digit ${String(no)} of the code?`;
const QUIZ = gameQuiz(QUIZ_ID, [
  { id: "r1", kind: "standard", name: "A bit of everything", defaults: { ...DEFAULTS, answerType: "open" }, questions: [
    { id: "q1", kind: "text", prompt: Q.open, answer: { type: "open", text: "Oslo" } },
    { id: "q2", kind: "text", prompt: Q.choice, answer: { type: "choice", options: [{ id: "a", text: "Venus" }, { id: "b", text: "Mars" }, { id: "c", text: "Saturn" }], correct: ["b"] } },
    { id: "q3", kind: "text", prompt: Q.trueFalse, answer: { type: "trueFalse", correct: true } },
    { id: "q4", kind: "text", prompt: Q.number, answer: { type: "number", value: 11 } },
    { id: "q5", kind: "text", prompt: Q.last, answer: { type: "open", text: "Rome" } },
  ] },
  { id: "r2", kind: "safe", name: "Safe", data: { bonus: 0 }, defaults: { ...DEFAULTS, answerType: "digit" }, questions: CODE.map((digit, index) => ({ id: `d${String(index + 1)}`, kind: "text", prompt: digitPrompt(index + 1), answer: { type: "digit", digit } })) },
]);

/** Types an answer, digit by digit or letter by letter, and presses Enter. */
async function type(page: Page, text: string): Promise<void> {
  await answerField(page).pressSequentially(text);
  await page.keyboard.press("Enter");
}

/** Taps an option of the question on the phone. */
const tap = (words: string) => async (page: Page): Promise<void> => { await optionButton(page, words).first().tap(); };

/** The host goes on through the round's questions, both phones only following. */
async function pushThrough(page: Page, phones: readonly Page[], prompts: readonly string[]): Promise<void> {
  const [first] = phones;
  if (first === undefined) throw new Error("no phone");
  for (const prompt of prompts) await toAsked(page, first, prompt);
  for (const phone of phones) await expect(words(phone)).toHaveText(prompts.at(-1) ?? "");
}

test("the host pushes on; afterwards a phone fills in every question of the round, one of each type, then a Safe's digits: all marked, all counted", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const { owls, lions, close } = await startGame(page, browser, baseURL ?? "", QUIZ);
  try {
    await test.step("five questions pass with no answer; the phone says how many are empty", async () => {
      await pushThrough(page, [owls, lions], Object.values(Q));
      await expect(todoButton(owls)).toHaveText("4 questions without an answer");
    });

    await test.step("one phone fills in all of them, from the strip; the other only the last", async () => {
      const fills: readonly (readonly [string, (page: Page) => Promise<void>])[] = [
        [Q.open, (phone) => type(phone, "Oslo")], [Q.choice, tap("Mars")], [Q.trueFalse, tap("True")], [Q.number, (phone) => type(phone, "11")],
      ];
      await todoButton(owls).click();
      await expect(words(owls)).toHaveText(Q.open);
      for (const [index, [text, fill]] of fills.entries()) {
        await openChip(owls, { no: index + 1, text });
        await fill(owls);
        await expect(saveLine(owls)).toHaveAttribute("data-state", "saved");
      }
      await expect(backButton(owls)).toContainText("Back to question 5");
      await backButton(owls).click();
      await expect(words(owls)).toHaveText(Q.last);
      await expect(todoButton(owls)).toBeHidden();
      for (const phone of [owls, lions]) {
        await type(phone, "Rome");
        await expectSaved(phone, "Saved. You can change it until the round ends.");
      }
      await expect(strip(owls).locator('[data-state="answered"]')).toHaveCount(5);
    });

    await test.step("the round ends: the list, the quizmaster's word, the marking of the typed ones, the points", async () => {
      await control(page, "next").click();
      await expect(joinTitle(owls)).toHaveText("The round is over");
      await expect(handedAnswers(owls)).toHaveText(["Oslo", "Mars", "True", "11", "Rome"]);
      await expect(handedLine(owls)).toHaveText("The quizmaster has your answers. 5\u00A0of\u00A05 answered.");
      await expect(handedLine(lions)).toHaveText("The quizmaster has your answers. 1\u00A0of\u00A05 answered.");
      await toMarking(page, Q.open);
      await expect(markRow(page, "Oslo")).toHaveCount(1);
      await toMarking(page, Q.last);
      await expect(markRow(page, "Rome").first()).toBeVisible();
      await control(page, "next").click();
      await expect.poll(() => roundPoints(page, QUIZ_ID, "r1"), { timeout: 20_000 }).toEqual({ Owls: 5, Lions: 1 });
    });

    await test.step("the Safe: its five digits pass, then all are filled in and counted", async () => {
      await pushThrough(page, [owls, lions], CODE.map((_digit, index) => digitPrompt(index + 1)));
      for (const [index, digit] of CODE.entries()) {
        await openChip(owls, { no: index + 1, text: digitPrompt(index + 1) });
        await tap(String(digit))(owls);
        await expect(saveLine(owls)).toHaveText("Saved. You can change it until the round ends.");
      }
      await control(page, "next").click();
      await expect(handedAnswers(owls)).toHaveText(CODE.map(String));
      await expect.poll(async () => {
        await control(page, "next").click();
        return roundPoints(page, QUIZ_ID, "r2");
      }, { timeout: 30_000, intervals: [500] }).toEqual({ Owls: 5, Lions: 0 });
    });
  } finally {
    await close();
  }
});
