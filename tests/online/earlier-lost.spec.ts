import { type Page, expect, test } from "@playwright/test";
import { LATE_SEEN_MS } from "../../miniapps/quiz/packages/online/src/phone/late-seen.ts";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { answerField, expectSaved, saveLine } from "./support/answer-page.ts";
import { type PhoneLine, joinAs, joinTitle, openJoinPhone, routePhone, showPage } from "./support/join-page.ts";
import { markRow, toMarking } from "./support/marking.ts";
import { gameQuiz, startGame, toAsked } from "./support/real-game.ts";
import { chip, handedAnswers, handedLine, words } from "./support/round-page.ts";

// Links that are lost around the end of an open round (docs/online/EARLIER-ANSWERS.md §9), with a real host page, the real
// local room and real phones. The host's link: a phone reloaded meanwhile is still told that its answers arrived, and a
// team that joined meanwhile stays in, its phone locked, with its answer. A phone's link: a change typed on a dead one,
// its round closed since, is told once. And the host's Back to an earlier question leaves the one on show open.

const SAVED = "Saved. You can change it until the round ends.";
const HANDED = "The quizmaster has your answers. 2\u00A0of\u00A02 answered.";
const NORWAY = "What is the capital of Norway?";
const ITALY = "What is the capital of Italy?";
const SPAIN = "What is the capital of Spain?";
const CHILE = "What is the capital of Chile?";

/** A quiz of two rounds of two questions, moved on by hand. */
function quizOf(id: string): ReturnType<typeof gameQuiz> {
  const defaults = { seconds: 120, points: { value: 1 }, questionKind: "text", answerType: "open" };
  const round = (no: number, name: string, asked: readonly (readonly [prompt: string, right: string])[]): object => ({
    id: `r${String(no)}`, kind: "standard", name, manualAdvance: true, defaults,
    questions: asked.map(([prompt, text], index) => ({ id: `r${String(no)}q${String(index + 1)}`, kind: "text", prompt, answer: { type: "open", text } })),
  });
  return gameQuiz(id, [round(1, "Capitals", [[NORWAY, "Oslo"], [ITALY, "Rome"]]), round(2, "More capitals", [[SPAIN, "Madrid"], [CHILE, "Santiago"]])]);
}

/** Types an answer on the phone and waits until the room has it. */
async function save(phone: Page, text: string): Promise<void> {
  await answerField(phone).fill(text);
  await answerField(phone).press("Enter");
  await expectSaved(phone, SAVED);
}

/** Runs a seated phone's socket through the test: the page starts again under the route, on the question it was on. */
async function lineOf(phone: Page): Promise<PhoneLine> {
  const line = await routePhone(phone);
  const shown = (await words(phone).textContent()) ?? "";
  await phone.reload();
  await expect(words(phone)).toHaveText(shown);
  return line;
}

test("the host's link is lost: a phone reloaded meanwhile hears that its answers arrived, and a team that joined stays in with its own", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const hostLine = await routePhone(page);
  const { pin, owls, lions, close } = await startGame(page, browser, baseURL ?? "", quizOf("online-earlier-lost-host"));
  const cats = await openJoinPhone(browser, baseURL ?? "", { hash: `#${pin}` });
  try {
    await test.step("both questions answered, the round closed, and the host's link goes", async () => {
      await toAsked(page, owls, NORWAY);
      await save(owls, "Oslo");
      await toAsked(page, owls, ITALY);
      await save(owls, "Rome");
      await control(page, "next").click();
      await expect(joinTitle(owls)).toHaveText("The round is over");
      await expect(handedLine(owls)).toHaveText(HANDED);
      await hostLine.cut();
    });

    await test.step("the phone is reloaded: its answers are listed again, and the quizmaster's word comes with the link", async () => {
      await owls.reload();
      await expect(handedAnswers(owls)).toHaveText(["Oslo", "Rome"]);
      await expect(handedLine(owls)).toHaveText("Handing in your answers…");
      hostLine.restore();
      await expect(handedLine(owls)).toHaveText(HANDED, { timeout: 20_000 });
      await owls.reload();
      await expect(handedAnswers(owls)).toHaveText(["Oslo", "Rome"]);
      await expect(handedLine(owls)).toHaveText(HANDED);
    });

    await test.step("a team joins while the host is away, answers, and its phone is locked: the socket dies quietly", async () => {
      await toAsked(page, lions, SPAIN);
      await hostLine.cut();
      const line = await routePhone(cats.page);
      await cats.page.reload();
      await joinAs(cats.page, "Cats", "wizard", SPAIN);
      await save(cats.page, "Madrid");
      await showPage(cats.page, false);
      await line.silence();
      hostLine.restore();
    });

    await test.step("the host is back: the team is in the game with its answer, and hears so once its phone is unlocked", async () => {
      await toAsked(page, lions, CHILE);
      await control(page, "next").click();
      await expect(joinTitle(lions)).toHaveText("The round is over");
      await showPage(cats.page, true);
      await expect(joinTitle(cats.page)).toHaveText("The round is over", { timeout: 10_000 });
      await expect(handedAnswers(cats.page)).toHaveText(["Madrid", "No answer"]);
      await expect(handedLine(cats.page)).toContainText("The quizmaster has your answers.");
      await toMarking(page, SPAIN);
      await expect(markRow(page, "Madrid")).toHaveCount(1);
    });
  } finally {
    await cats.context.close();
    await close();
  }
});

test("Back and forward leave the question on show open, and a change that never left a dead connection is told late once", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { owls, lions, close } = await startGame(page, browser, baseURL ?? "", quizOf("online-earlier-lost-phone"));
  const late = owls.locator(".join-late");
  try {
    await test.step("the host goes Back to question 1 and forward again: question 2 still takes answers", async () => {
      await toAsked(page, owls, NORWAY);
      await save(owls, "Oslo");
      await toAsked(page, owls, ITALY);
      await save(owls, "Paris");
      await control(page, "back").click();
      await expect(stage(page)).toContainText(NORWAY);
      await control(page, "next").click();
      await expect(words(owls)).toHaveText(ITALY);
      await expect(answerField(owls)).toHaveValue("Paris");
      // The right answer: the round is left later without a mark to give.
      await save(owls, "Rome");
      await expect(chip(owls, 1)).toHaveAccessibleName("Question 1, answered");
    });

    await test.step("a change typed on a connection that died quietly, the round closed and the next one begun meanwhile", async () => {
      const line = await lineOf(owls);
      await line.silence();
      await answerField(owls).fill("Milan");
      await answerField(owls).press("Enter");
      await expect(saveLine(owls)).toContainText("Sending…");
      await toAsked(page, lions, SPAIN);
      // Locked and unlocked: the page finds out that its connection is dead, and opens another.
      await showPage(owls, false);
      await showPage(owls, true);
    });

    await test.step("back in the next round the phone says so, on the next question no more, and the earlier answer counts", async () => {
      await expect(words(owls)).toHaveText(SPAIN, { timeout: 20_000 });
      await expect(late).toHaveText("Your change to question 2 of an earlier round did not arrive in time. The earlier answer counts.");
      // The line counts as seen once it stood on the page this long; it stays on this screen.
      await owls.waitForTimeout(LATE_SEEN_MS + 500);
      await expect(late).toBeVisible();
      await toAsked(page, owls, CHILE);
      await expect(late).toBeEmpty();
    });
  } finally {
    await close();
  }
});
