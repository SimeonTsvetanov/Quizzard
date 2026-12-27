import { expect, test } from "@playwright/test";
import { control } from "../e2e/support/quiz-ux.ts";
import { answerField, expectSaved, saveLine } from "./support/answer-page.ts";
import { joinTitle } from "./support/join-page.ts";
import { markRow, toMarking } from "./support/marking.ts";
import { gameQuiz, roundPoints, startGame, toAsked } from "./support/real-game.ts";
import { backButton, chip, handedLine, openChip, words } from "./support/round-page.ts";

// The edges of an open round (docs/online/EARLIER-ANSWERS.md E3, E4), with a real host page, the real local room and two
// real phones: a question whose own time ran out still takes an answer; a phone reloaded on an earlier question comes back
// with its answers; the last answer typed as the host ends the round either counts on both sides or on neither.

const QUIZ_ID = "online-earlier-edges";
const SAVED = "Saved. You can change it until the round ends.";
const NORWAY = "What is the capital of Norway?";
const ITALY = "What is the capital of Italy?";
const QUIZ = gameQuiz(QUIZ_ID, [{
  // Moved on by hand: the host starts the timer, and the time running out leaves the question on the big screen.
  id: "r1", kind: "standard", name: "Capitals", manualAdvance: true, defaults: { seconds: 5, points: { value: 1 }, questionKind: "text", answerType: "open" },
  questions: [
    { id: "q1", kind: "text", prompt: NORWAY, answer: { type: "open", text: "Oslo" } },
    { id: "q2", kind: "text", prompt: ITALY, answer: { type: "open", text: "Rome" }, seconds: 120 },
  ],
}]);

test("a question answered after its time, a phone reloaded on an earlier one, and the last words typed as the round ends", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { owls, lions, close } = await startGame(page, browser, baseURL ?? "", QUIZ);
  try {
    await test.step("the time of question 1 runs out: the phones say so, and an answer is still saved", async () => {
      await toAsked(page, owls, NORWAY);
      await control(page, "timer").click();
      for (const phone of [owls, lions]) await expect(saveLine(phone)).toHaveText("Time is up for this question. You can still answer until the round ends.", { timeout: 15_000 });
      await answerField(owls).fill("Oslo");
      await answerField(owls).press("Enter");
      await expectSaved(owls, SAVED);
    });

    await test.step("the other phone answers it from question 2, and is reloaded there: the answer is kept, the big screen's question is shown", async () => {
      await toAsked(page, lions, ITALY);
      await openChip(lions, { no: 1, text: NORWAY });
      await answerField(lions).fill("Oslo");
      await answerField(lions).press("Enter");
      await expectSaved(lions, SAVED);
      await lions.reload();
      await expect(words(lions)).toHaveText(ITALY);
      await expect(chip(lions, 1)).toHaveAccessibleName("Question 1, answered");
      await openChip(lions, { no: 1, text: NORWAY });
      await expect(answerField(lions)).toHaveValue("Oslo");
      await backButton(lions).click();
    });

    const last = owls.locator(".join-round-list > li").nth(1);
    let isIn = false;
    await test.step("words typed and not saved as the host ends the round: they count, or the phone says that they came too late", async () => {
      await answerField(owls).fill("Rome");
      await control(page, "next").click();
      await expect(joinTitle(owls)).toHaveText("The round is over");
      await expect(handedLine(owls)).toContainText("The quizmaster has your answers.");
      await expect(last).toHaveText(/^2(Rome|No answerDid not arrive in time: Rome)$/);
      isIn = !(await last.textContent())?.includes("No answer");
    });

    await test.step("the marking has what the phone's list has; so have the points", async () => {
      await toMarking(page, NORWAY);
      await expect(markRow(page, "Oslo")).toHaveCount(2);
      if (isIn) {
        await toMarking(page, ITALY);
        await expect(markRow(page, "Rome")).toHaveCount(1);
      }
      await expect.poll(async () => {
        await control(page, "next").click();
        return roundPoints(page, QUIZ_ID, "r1");
      }, { timeout: 20_000, intervals: [500] }).toEqual({ Owls: isIn ? 2 : 1, Lions: 1 });
    });
  } finally {
    await close();
  }
});
