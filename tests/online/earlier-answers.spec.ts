import { expect, test } from "@playwright/test";
import { control } from "../e2e/support/quiz-ux.ts";
import { answerField, expectSaved } from "./support/answer-page.ts";
import { joinPhone } from "./support/host.ts";
import { joinTitle } from "./support/join-page.ts";
import { markRow, marking, open, toMarking } from "./support/marking.ts";
import { gameQuiz, roundPoints, startGame, toAsked } from "./support/real-game.ts";
import { backButton, chip, handedAnswers, handedLine, openChip, strip, words } from "./support/round-page.ts";

// The walk of docs/online/EARLIER-ANSWERS.md §6 (Moni, 2026-12-25: during a round, go back to its earlier questions, change
// an answer and return): a real host page, the real local room and two real phones. The host goes fast through a round;
// one phone changes an earlier answer and is not moved away while it types, the other is reloaded and finds its answers;
// the round ends, both phones hear that the quizmaster has their answers, and the marking and the points have the changed
// one; an answer sent after the round's lock is refused.

const QUIZ_ID = "online-earlier-walk";
const SAVED = "Saved. You can change it until the round ends.";
const CAPITALS = [["Norway", "Oslo"], ["Australia", "Canberra"], ["Italy", "Rome"], ["Austria", "Vienna"], ["Spain", "Madrid"]] as const;
const prompt = (no: number): string => `What is the capital of ${CAPITALS[no - 1]?.[0] ?? ""}?`;
const QUIZ = gameQuiz(QUIZ_ID, [{
  id: "r1", kind: "standard", name: "Capitals", defaults: { seconds: 120, points: { value: 1 }, questionKind: "text", answerType: "open" },
  questions: CAPITALS.map(([, city], index) => ({ id: `q${String(index + 1)}`, kind: "text", prompt: prompt(index + 1), answer: { type: "open", text: city } })),
}]);

test("a team goes back in the open round, changes an answer while the host moves on, returns, and the change counts", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { pin, owls, lions, close } = await startGame(page, browser, baseURL ?? "", QUIZ);
  try {
    await test.step("the host goes fast through questions 1 to 4", async () => {
      await toAsked(page, owls, prompt(1));
      // One question: nothing to go back to, no strip.
      await expect(strip(owls)).toBeHidden();
      await expect(words(lions)).toHaveText(prompt(1));
      await answerField(lions).fill("Oslo");
      await answerField(lions).press("Enter");
      await expectSaved(lions, SAVED);
      await toAsked(page, owls, prompt(2));
      await answerField(owls).fill("Sydney");
      await answerField(owls).press("Enter");
      await expectSaved(owls, SAVED);
      await toAsked(page, owls, prompt(3));
      await toAsked(page, owls, prompt(4));
      await expect(strip(owls).getByRole("button")).toHaveCount(4);
      await expect(owls.getByRole("button", { name: "2 questions without an answer" })).toBeVisible();
    });

    await test.step("one phone opens question 2 and types; the host goes on to question 5: the phone stays, and returns when asked", async () => {
      await openChip(owls, { no: 2, text: prompt(2) });
      await expect(answerField(owls)).toHaveValue("Sydney");
      await expect(backButton(owls)).toContainText("Back to question 4");
      await answerField(owls).fill("Canb");
      await toAsked(page, lions, prompt(5));
      await expect(backButton(owls)).toContainText("Question 5 is on now");
      await expect(words(owls)).toHaveText(prompt(2));
      await expect(answerField(owls)).toBeFocused();
      await expect(answerField(owls)).toHaveValue("Canb");
      await owls.keyboard.type("erra");
      // Straight back, without „Save“: what is typed goes out first.
      await backButton(owls).click();
      await expect(words(owls)).toHaveText(prompt(5));
      await expect(chip(owls, 2)).toHaveAccessibleName("Question 2, answered");
      await expect(chip(owls, 5)).toHaveAccessibleName("Question 5, no answer yet, on the big screen now");
      await expect(backButton(owls)).toBeHidden();
    });

    await test.step("the other phone is reloaded: the question on the big screen, and its earlier answer", async () => {
      await lions.reload();
      await expect(words(lions)).toHaveText(prompt(5));
      await openChip(lions, { no: 1, text: prompt(1) });
      await expect(answerField(lions)).toHaveValue("Oslo");
    });

    const late = await joinPhone(new URL(baseURL ?? "").origin, pin, { name: "Latecomers", hero: "rat" });
    await test.step("the round ends: both phones list their answers and the quizmaster has them", async () => {
      await control(page, "next").click();
      for (const phone of [owls, lions]) await expect(joinTitle(phone)).toHaveText("The round is over");
      await expect(handedAnswers(owls)).toHaveText(["No answer", "Canberra", "No answer", "No answer", "No answer"]);
      await expect(handedAnswers(lions)).toHaveText(["Oslo", "No answer", "No answer", "No answer", "No answer"]);
      for (const phone of [owls, lions]) await expect(handedLine(phone)).toHaveText("The quizmaster has your answers. 1\u00A0of\u00A05 answered.");
    });

    await test.step("an answer sent after the round's lock is refused", async () => {
      late.phone.send({ t: "answer", q: "q1", n: late.n, given: open("Oslo") });
      expect(await late.phone.next("refused")).toMatchObject({ q: "q1", why: "late" });
    });

    await test.step("the marking has the changed answer and not the first one; the points count it", async () => {
      await toMarking(page, prompt(1));
      await expect(marking(page).locator(".qp-mark-answer").filter({ hasText: "Oslo" })).toHaveCount(1);
      await toMarking(page, prompt(2));
      await expect(markRow(page, "Canberra")).toHaveCount(1);
      await expect(markRow(page, "Sydney")).toHaveCount(0);
      await expect.poll(async () => {
        await control(page, "next").click();
        return roundPoints(page, QUIZ_ID, "r1");
      }, { timeout: 20_000, intervals: [500] }).toMatchObject({ Owls: 1, Lions: 1 });
    });
  } finally {
    await close();
  }
});
