import { type Page, expect, test } from "@playwright/test";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { openRoom, toQuestion } from "./support/host.ts";
import { heroButton, joinTitle, openJoinPhone } from "./support/join-page.ts";
import { markQuiz, markRow, toMarking } from "./support/marking.ts";
import { openTeamsScreen, playOnline, shown } from "./support/room-page.ts";

// The stage's screens on a real phone page (docs/online/PLAN.md ON-08d; Moni 2026-12-16: a team may play away from the
// big screen and must know what happens): the host's page and one /join phone, a Bulgarian quiz, the real local room.
// The round's opening, a question that saves the typed answer by itself, the pause, the next question, "The round is over",
// each answer with the team's result with it (a perfect match waits for no mark), the round's points with ✓ for each answer and what comes
// next, the black screen, the leaderboard and the end with the team's place.

const QUIZ_ID = "online-stage-bg";
const PROMPT_Q1 = "Кой американски президент обяви „войната срещу тероризма“?";
const BUSH = "Джордж Буш-младши";

/** The phone's save line under the pad. */
const saveLine = (phone: Page) => phone.locator(".join-status:not(dialog .join-status)").first();

/**
 * Presses Next on the host's page until the phone's title says `title`, waiting for the phone first each time (a close
 * may move the stage on by itself): never a press past the screen.
 */
async function nextUntil(page: Page, phone: Page, title: string): Promise<void> {
  for (let presses = 0; presses < 4; presses += 1) {
    try {
      await expect(joinTitle(phone)).toHaveText(title, { timeout: 3_000 });
      return;
    } catch {
      await control(page, "next").click();
    }
  }
  await expect(joinTitle(phone)).toHaveText(title);
}

test("a team away from the big screen follows every screen of the stage on its phone", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  // A step that cannot find its control fails in seconds, not at the test's end.
  page.setDefaultTimeout(15_000);
  await openTeamsScreen(page, markQuiz(QUIZ_ID));
  const pin = await openRoom(page, QUIZ_ID);
  const { context, page: phone } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${pin}` });
  phone.setDefaultTimeout(15_000);
  try {
    await test.step("the team joins in the room's language; the host starts: the round's opening on the phone", async () => {
      await expect(joinTitle(phone)).toHaveText("Вашият отбор");
      await phone.getByLabel("Име на отбора").fill("Сови");
      await heroButton(phone, "duck").click();
      await phone.getByRole("button", { name: "Влез в играта" }).click();
      await expect(joinTitle(phone)).toHaveText("Вие сте в играта");
      await expect(stage(page).locator(".qp-team")).toHaveCount(1);
      await control(page, "next").click();
      await expect(joinTitle(phone)).toHaveText("История");
      await expect(phone.locator(".join-kicker")).toHaveText("Рунд 1 от 2");
    });

    await test.step("the question: the typed answer saves itself; the pause shows on the phone and goes with it", async () => {
      await toQuestion(page);
      await expect(joinTitle(phone)).toHaveText(PROMPT_Q1);
      await phone.getByLabel("Вашият отговор", { exact: true }).fill(BUSH);
      await expect(saveLine(phone)).toHaveText("Записано. Можете да го смените до края на рунда.");
      // The writing is over: with its field in use the phone would stay with this question (EARLIER-ANSWERS §4.0).
      await phone.keyboard.press("Enter");
      const paused = phone.locator(".join-paused");
      // The timer may not run yet: a press starts it, the next one pauses it.
      await expect(async () => {
        await control(page, "timer").click();
        await expect(paused).toBeVisible({ timeout: 1_500 });
      }).toPass({ timeout: 10_000 });
      await control(page, "timer").click();
      await expect(paused).toBeHidden();
    });

    await test.step("the tapped question (Next closes the first one, and may go on to it at once), then „The round is over“", async () => {
      await nextUntil(page, phone, "Коя планета наричаме Червената?");
      await phone.locator(".join-option").filter({ hasText: "Марс" }).click();
      await expect(saveLine(phone)).toContainText("Записано.");
      await control(page, "next").click();
      await nextUntil(page, phone, "Край на рунда");
      await expect(phone.locator(".join-next")).toHaveText("След отговорите: Златна пирамида (4 въпроса)");
      await expect(stage(page).locator(".qp-sub")).toHaveText(["Рундът свърши — ето кое беше вярно", "След отговорите: Златна пирамида (4 въпроса)"]);
    });

    await test.step("each answer: the right one at once, the team's result with it (a perfect match waits for no mark)", async () => {
      await toMarking(page, PROMPT_Q1);
      await expect(joinTitle(phone)).toHaveText(PROMPT_Q1);
      const card = phone.locator(".join-result");
      // The answer is the right one to the letter: the app ticks it, the phone has its point with the reveal.
      await expect(card).toContainText(`Верен отговор${BUSH}`);
      await expect(markRow(page, BUSH)).toHaveAttribute("data-match", "");
      await expect(card).toHaveAttribute("data-verdict", "right");
      await expect(card.locator(".join-points strong")).toHaveText("+1");
    });

    await test.step("the round's points: ✓ for each answer, the points, and what comes next; the black screen", async () => {
      await nextUntil(page, phone, "Рунд 1: вашите точки");
      await expect(phone.locator(".join-line")).toHaveCount(2);
      await expect(phone.locator(".join-line[data-verdict=right]")).toHaveCount(2);
      await expect(phone.locator(".join-tally")).toContainText("+3");
      await expect(phone.locator(".join-next")).toHaveText("Следва: Златна пирамида (4 въпроса)");
      await control(page, "black").click();
      await expect(joinTitle(phone)).toHaveText("Вниманието към водещия");
      await control(page, "black").click();
      await expect(joinTitle(phone)).toHaveText("Рунд 1: вашите точки");
    });

    await test.step("the leaderboard with the team's own row, then the end with its place", async () => {
      await nextUntil(page, phone, "Класиране");
      await expect(phone.locator(".join-board-row[data-mine]")).toContainText("Сови");
      await control(page, "menu").click();
      await page.locator('[data-dialog="menu"] [data-jump="end"]').click();
      await expect(joinTitle(phone)).toHaveText("Играта свърши", { timeout: 20_000 });
      await expect(phone.locator(".join-place")).toHaveText("Вашият отбор: 1 място от 1, 3 точки");
    });

    await test.step("„Play again“ → „New game“ on the podium: the old room goes, „Play online“ opens a new one", async () => {
      await control(page, "next").click();
      const dialog = page.getByRole("alertdialog", { name: "Да започне ли играта отначало?" });
      await dialog.getByRole("button", { name: "Нова игра" }).click();
      await expect(shown(page)).toHaveAttribute("data-view", "title");
      await page.keyboard.press("Space");
      await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
      await expect(stage(page).locator(".qp-team")).toHaveCount(1);
      await expect(playOnline(page)).toBeVisible();
      const again = await openRoom(page, QUIZ_ID);
      expect(again).not.toBe(pin);
    });
  } catch (error) {
    // What the phone showed when a step failed: its screen goes with the report.
    await test.info().attach("phone", { body: await phone.screenshot(), contentType: "image/png" });
    await test.info().attach("phone.html", { body: await phone.content(), contentType: "text/html" });
    throw error;
  } finally {
    await context.close();
  }
});
