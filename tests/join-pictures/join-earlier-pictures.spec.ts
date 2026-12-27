import { type Page, expect, test } from "@playwright/test";
import type { PhoneQuestion } from "../../miniapps/quiz/packages/online-core/src/index.ts";
import { type AnswerPhone, answerPhone, saveLine } from "../online/support/answer-page.ts";
import { type HostSocket, standInRoom } from "../online/support/host-socket.ts";
import { joinTitle } from "../online/support/join-page.ts";
import { ROOMS } from "../online/support/room-page.ts";
import { backButton, endRound, missingLine, openChip, sendReceipt, showRound, strip, todoButton } from "../online/support/round-page.ts";
import { shoot } from "./shoot.ts";

// The real screens of the open round's earlier questions as the mock-ups P9a–P9d show them (docs/online/EARLIER-ANSWERS.md;
// playwright.join-pictures.config.ts, never part of a suite run), in Bulgarian, with the states the mock-ups have no
// picture of: a question's time up, the keyboard up, a question too far back, answers the quizmaster lacks, ten questions
// on the smallest phone.

const TEAM = "Последните в класирането, първи на бара!";
const HEIGHT = 740;
const OF = 10;

/** The round's ten questions, one per kind of pad among them. */
const ROUND: readonly PhoneQuestion[] = ([
  { text: "Коя река минава през Будапеща?", type: "open" },
  { text: "Коя е столицата на Австралия?", type: "open" },
  { text: "Коя планета наричаме Червената?", type: "choice", options: [{ id: "a", text: "Венера" }, { id: "b", text: "Марс" }, { id: "c", text: "Юпитер" }] },
  { text: "Коя река минава през Виена?", type: "open" },
  { text: "През коя година потъва „Титаник“?", type: "number" },
  { text: "Сърцето на възрастен човек тежи около 300 грама.", type: "trueFalse" },
  { text: "Кой написа „Под игото“?", type: "open" },
  { text: "Назовете 2 държави, през които тече Дунав.", type: "list", asks: 2 },
  { text: "Кой е най-високият връх в Европа?", type: "open" },
  { text: "Коя е най-дългата река в Африка?", type: "open" },
] satisfies readonly Omit<PhoneQuestion, "id" | "no" | "of">[]).map((question, index) => ({ ...question, id: `r${String(index + 1)}`, no: index + 1, of: OF }));
const MUSIC = { no: 4, of: 6, name: "Музика", kind: "standard", from: 1, to: 8 } as const;
const HISTORY = { no: 3, of: 6, name: "История", kind: "standard", from: 1, to: OF } as const;

const at = (no: number): PhoneQuestion => {
  const question = ROUND[no - 1];
  if (question === undefined) throw new Error(`no question ${String(no)}`);
  return question;
};

async function joinInBulgarian(page: Page, name: string, hero: string): Promise<void> {
  await page.getByLabel("Име на отбора").fill(name);
  await page.locator(`.join-hero:has([data-hero="${hero}"])`).click();
  await page.getByRole("button", { name: "Влез в играта" }).click();
  await expect(joinTitle(page)).toHaveText("Вие сте в играта");
}

const saved = (page: Page): Promise<void> => expect(saveLine(page)).toHaveAttribute("data-state", "saved");

async function write(page: Page, text: string): Promise<void> {
  await page.getByLabel("Вашият отговор", { exact: true }).fill(text);
  await page.getByLabel("Вашият отговор", { exact: true }).press("Enter");
  await saved(page);
}

for (const scheme of ["dark", "light"] as const) {
  test(`the open round's questions, ${scheme}`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "bg");
    const phone: AnswerPhone = await answerPhone(browser, baseURL ?? "", { pin: room.pin, name: TEAM, hero: "stichy", colorScheme: scheme, locale: "bg-BG", join: joinInBulgarian });
    const { page } = phone;
    const host: HostSocket = room.host;
    const take = (name: string): Promise<void> => shoot(page, `${name}-${scheme}`);
    const show = async (live: number, seconds: number | null = 30): Promise<void> => {
      showRound(host, { round: "s1", questions: ROUND, live, seconds });
      await expect(page.locator(".join-strip-chip[data-live]:visible, .join-q-meta:only-child")).toBeAttached();
    };
    const size = (width: number, height: number): Promise<void> => page.setViewportSize({ width, height });
    showRound(host, { round: "s1", questions: ROUND, live: 1, seconds: 30 });
    await expect(page.locator(".join-q-text")).toHaveText(at(1).text);
    await write(page, "Дунав");
    await take("01-first-question");
    await show(2);
    await show(3);
    await page.locator(".join-option").filter({ hasText: "Марс" }).click();
    await saved(page);
    await show(4, 21);
    await expect(todoButton(page)).toBeVisible();
    await take("02-live-one-without-answer");
    await openChip(page, at(2));
    await take("03-earlier-empty");
    await write(page, "Канбера");
    await take("04-earlier-saved");
    await size(360, 407);
    await page.getByLabel("Вашият отговор", { exact: true }).focus();
    await take("05-earlier-keyboard");
    await size(360, HEIGHT);
    await page.getByLabel("Вашият отговор", { exact: true }).blur();
    showRound(host, { round: "s1", questions: ROUND, live: 5, seconds: 45 });
    await expect(backButton(page)).toContainText("Сега е въпрос 5");
    await take("06-earlier-host-moved-on");
    await backButton(page).click();
    await size(360, 407);
    await page.getByLabel("Вашият отговор", { exact: true }).focus();
    await take("07-live-keyboard");
    await size(360, HEIGHT);
    await page.getByLabel("Вашият отговор", { exact: true }).blur();
    showRound(host, { round: "s1", questions: ROUND, live: 5, seconds: 0.2 });
    await expect(saveLine(page)).toHaveAttribute("data-state", "time-up");
    await take("08-time-up");
    await write(page, "1912");
    await take("09-time-up-answered");
    await show(6);
    await page.locator(".join-option").filter({ hasText: /^Вярно/ }).click();
    await saved(page);
    await take("10-live-answered");
    for (const live of [7, 8, 9]) await show(live);
    await show(10, 12);
    await expect(todoButton(page)).toBeVisible();
    await take("11-ten-questions");
    await openChip(page, at(8));
    await take("12-list");
    await openChip(page, at(3));
    await take("13-choice");
    await size(320, 568);
    await take("14-ten-questions-320-earlier");
    await backButton(page).click();
    await take("15-ten-questions-320");
    await size(360, HEIGHT);
    const set = await endRound(host, at(10).id, { round: HISTORY, next: MUSIC });
    await expect(joinTitle(page)).toHaveText("Край на рунда");
    await take("16-round-over-waiting");
    sendReceipt(host, phone.seat, set);
    await expect(page.locator(".join-status")).toHaveAttribute("data-state", "saved");
    await take("17-round-over-held");
    sendReceipt(host, phone.seat, set, [at(2).id, at(3).id]);
    await expect(missingLine(page)).toBeVisible();
    await take("18-round-over-missing");
    host.send({ t: "show", show: { at: "answer", q: { id: at(1).id, no: 1, of: OF, text: at(1).text }, right: "Дунав" } });
    await expect(missingLine(page)).toBeVisible();
    await take("19-next-screen-missing");
    const many = Array.from({ length: 27 }, (_, index): PhoneQuestion => ({ id: `m${String(index + 1)}`, no: index + 1, of: 27, text: `Коя е столицата на държава номер ${String(index + 1)}?`, type: "open" }));
    showRound(host, { round: "s2", questions: many, live: 1, seconds: null });
    await expect(page.locator(".join-q-text")).toHaveText(many[0]?.text ?? "");
    await write(page, "Осло");
    for (let live = 2; live <= 27; live += 1) showRound(host, { round: "s2", questions: many, live, seconds: null });
    await expect(strip(page).locator(".join-strip-chip")).toHaveCount(27);
    await strip(page).locator(".join-strip-chip").first().click();
    await take("20-too-far-back");
    await phone.context.close();
    host.close();
  });
}
