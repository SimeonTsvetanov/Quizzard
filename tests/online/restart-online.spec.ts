import { type Page, expect, test } from "@playwright/test";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { openRoom, toQuestion } from "./support/host.ts";
import { heroButton, joinTitle, openJoinPhone } from "./support/join-page.ts";
import { markQuiz } from "./support/marking.ts";
import { openTeamsScreen, playOnline, shown } from "./support/room-page.ts";

// "Start the game again" in a game played online (Moni 2026-12-16): the host chooses between the same teams in the same
// room (the phones stay and get the game again) and a new game (the room closes at once, the phones are told, and the
// teams screen offers "Play online" again). A Bulgarian quiz, the host's page and one real /join phone, the local room.

const QUIZ_ID = "online-restart-bg";
const PROMPT_Q1 = "Кой американски президент обяви „войната срещу тероризма“?";

/** Opens "Start the game again" from the menu and answers its question with `choice`. */
async function restartWith(page: Page, choice: string): Promise<void> {
  await control(page, "menu").click();
  await page.locator('[data-dialog="menu"] [data-restart]').click();
  const dialog = page.getByRole("alertdialog", { name: "Да започне ли играта отначало?" });
  await expect(dialog).toContainText("Играете онлайн");
  await dialog.getByRole("button", { name: choice }).click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
}

test("'Start the game again' online: the same teams keep the room and the phone, a new game closes it", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  await openTeamsScreen(page, markQuiz(QUIZ_ID));
  const pin = await openRoom(page, QUIZ_ID);
  const { context, page: phone } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${pin}` });
  phone.setDefaultTimeout(15_000);
  try {
    await phone.getByLabel("Име на отбора").fill("Сови");
    await heroButton(phone, "duck").click();
    await phone.getByRole("button", { name: "Влез в играта" }).click();
    await expect(joinTitle(phone)).toHaveText("Вие сте в играта");
    await control(page, "next").click();
    await toQuestion(page);
    await expect(joinTitle(phone)).toHaveText(PROMPT_Q1);

    await test.step("„Same teams“: back to the start in the same room; the phone stays and gets the game again", async () => {
      await restartWith(page, "Същите отбори");
      await expect(joinTitle(phone)).not.toHaveText(PROMPT_Q1);
      await toQuestion(page);
      await expect(joinTitle(phone)).toHaveText(PROMPT_Q1);
    });

    await test.step("„New game“: the room closes at once, the phone says so, the teams screen offers „Play online“ again", async () => {
      await restartWith(page, "Нова игра");
      await expect(joinTitle(phone)).toHaveText("Водещият затвори стаята");
      await expect(phone.locator(".join-text")).toContainText("поискайте новия PIN");
      await page.keyboard.press("Space");
      await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
      await expect(stage(page).locator(".qp-team")).toHaveCount(1);
      await expect(playOnline(page)).toBeVisible();
      expect(await openRoom(page, QUIZ_ID)).not.toBe(pin);
    });
  } finally {
    await context.close();
  }
});
