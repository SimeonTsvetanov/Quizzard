import { type Locator, type Page, expect, test } from "@playwright/test";
import type { PhoneQuestion } from "../../miniapps/quiz/packages/online-core/src/index.ts";
import { type AnswerPhone, answerPhone, ask, lockQuestion, reveal, saveLine } from "../online/support/answer-page.ts";
import { askScreen, lockScreen, screenField, sendResult, writeAnswers } from "../online/support/screen-page.ts";
import { type HostSocket, standInRoom } from "../online/support/host-socket.ts";
import { joinTitle } from "../online/support/join-page.ts";
import { ROOMS } from "../online/support/room-page.ts";
import { shoot } from "./shoot.ts";

// The real answer screens of /join as the mock-ups show them (online PLAN ON-06b, ON-06c; playwright.join-pictures.config.ts,
// never part of a suite run): a Bulgarian room with a stand-in host in Node, one phone per scheme at 360 × 740 — P4c and
// P4f also at 320 × 568, P4c-kb and P4f-kb in the 360 × 407 window the keyboard leaves — every pad (P4a–P4e, a choice
// with several right options as P4a-several, the Golden pyramid's four questions on one screen as P4f), the closed
// question (P5, P5b; the pyramid's as P5-pyramid) and the revealed one (P6a–P6c; the pyramid's, its results arriving one
// by one, as P6-pyramid), in the mock-ups' words and under their file names.

const SCHEMES = ["light", "dark"] as const;
const HEIGHT = 740;
const TEAM = "Последните в класирането, първи на бара!";

/** The mock-ups' questions. */
const Q = {
  choice: { id: "p4a", no: 3, of: 12, text: "Коя е най-близката планета до Слънцето?", type: "choice", options: [{ id: "a", text: "Венера" }, { id: "b", text: "Меркурий" }, { id: "c", text: "Марс" }, { id: "d", text: "Юпитер" }] },
  trueFalse: { id: "p4b", no: 5, of: 12, text: "Великата китайска стена се вижда с просто око от Луната.", type: "trueFalse" },
  open: { id: "p4c", no: 1, of: 12, text: "Кой американски президент обяви „войната срещу тероризма“?", type: "open" },
  number: { id: "p4d", no: 4, of: 12, text: "В коя година е Съединението на България?", type: "number" },
  digit: { id: "p4e", no: 2, of: 4, text: "Колко цвята има българското знаме?", type: "digit" },
  several: { id: "p4a-several", no: 6, of: 12, text: "Кои от тези са планети?", type: "choice", several: true, options: [{ id: "a", text: "Марс" }, { id: "b", text: "Луната" }, { id: "c", text: "Венера" }, { id: "d", text: "Слънцето" }] },
} as const satisfies Readonly<Record<string, PhoneQuestion>>;

/** The mock-up's Golden pyramid: four questions on one screen, question n asking for n answers. */
const PYRAMID = [
  "Кой е най-високият връх на Балканския полуостров?",
  "Назовете 2 държави, през които тече Дунав.",
  "Назовете 3 благородни газа.",
  "Назовете 4 от седемте чудеса на древния свят.",
].map((text, index): PhoneQuestion => ({ id: `p4f-${String(index + 1)}`, no: index + 1, of: 4, text, type: "list", asks: index + 1 }));

/** Joins in Bulgarian: the team's name and hero, „Влез в играта“, the lobby. */
async function joinInBulgarian(page: Page, name: string, hero: string): Promise<void> {
  await page.getByLabel("Име на отбора").fill(name);
  await page.locator(`.join-hero:has([data-hero="${hero}"])`).click();
  await page.getByRole("button", { name: "Влез в играта" }).click();
  await expect(joinTitle(page)).toHaveText("Вие сте в играта");
}

const option = (page: Page, words: string): Locator => page.locator(".join-option").filter({ hasText: words });
const field = (page: Page): Locator => page.getByLabel("Вашият отговор", { exact: true });
const saved = (page: Page): Promise<void> => expect(saveLine(page)).toHaveAttribute("data-state", "saved");

/** Shoots the screen at 360 × 740 and, when asked, on the small phone of the mock-ups (320 × 568) too. */
async function shootSizes(page: Page, id: string, scheme: string, isAlsoNarrow = false): Promise<void> {
  await shoot(page, `${id}-phone360-${scheme}`);
  if (!isAlsoNarrow) return;
  await page.setViewportSize({ width: 320, height: 568 });
  await shoot(page, `${id}-phone320-${scheme}`);
  await page.setViewportSize({ width: 360, height: HEIGHT });
}

/** Shoots the 360 × 407 window the keyboard leaves of a 360 × 740 phone (the top 55 %), then goes back. */
async function shootAboveKeyboard(page: Page, name: string): Promise<void> {
  await page.setViewportSize({ width: 360, height: Math.floor(HEIGHT * 0.55) });
  await shoot(page, name);
  await page.setViewportSize({ width: 360, height: HEIGHT });
}

/** P4a–P4e: the tapped pads and the written ones, each with its answer saved (P4d still sending). */
async function onePads(phone: AnswerPhone, host: HostSocket, scheme: string): Promise<void> {
  const { page } = phone;
  await ask(host, page, Q.choice, 18.9);
  await option(page, "Меркурий").click();
  await saved(page);
  await shootSizes(page, "P4a", scheme);
  await ask(host, page, Q.trueFalse, 12.9);
  await option(page, "Невярно").click();
  await saved(page);
  await shootSizes(page, "P4b", scheme);
  await ask(host, page, Q.open, 41.9);
  await field(page).fill("Джордж Буш");
  await field(page).press("Enter");
  await saved(page);
  await field(page).blur();
  await shootSizes(page, "P4c", scheme, true);
  await field(page).focus();
  await shootAboveKeyboard(page, `P4c-kb-phone360-${scheme}`);
  await field(page).blur();
  await ask(host, page, Q.number, 4.9);
  await field(page).fill("1885");
  phone.hold();
  await page.getByRole("button", { name: "Запиши", exact: true }).click();
  await expect(saveLine(page)).toHaveAttribute("data-state", "sending");
  await shootSizes(page, "P4d", scheme);
  await phone.release();
  await saved(page);
  await ask(host, page, Q.digit, 9.9);
  await option(page, "3").click();
  await saved(page);
  await shootSizes(page, "P4e", scheme);
}

/** P4a-several: a choice with two right options, two of its check boxes ticked. */
async function severalPad(page: Page, host: HostSocket, scheme: string): Promise<void> {
  await ask(host, page, Q.several, 21.9);
  await page.getByRole("checkbox", { name: "A Марс" }).click();
  await page.getByRole("checkbox", { name: "C Венера" }).click();
  await saved(page);
  await shootSizes(page, "P4a-several", scheme);
}

/** P4f and P4f-kb: the pyramid's four questions with three answered, then the third one's window being added to. */
async function pyramid(page: Page, host: HostSocket, scheme: string): Promise<void> {
  await askScreen(host, page, PYRAMID, 95.9);
  await writeAnswers(page, 0, ["Мусала"], "Готово");
  await writeAnswers(page, 1, ["Германия", "Австрия"], "Готово");
  await writeAnswers(page, 2, ["Хелий", "Неон"], "Готово");
  await saved(page);
  await shootSizes(page, "P4f", scheme, true);
  await screenField(page, 2).click();
  const window = page.locator("dialog[open]");
  await window.getByLabel("Отговор 3").fill("Арго");
  // A field saves itself when it is left: until then the window's line names the answers the room holds.
  await expect(window.locator(".join-status")).toContainText("Хелий, Неон");
  await window.getByLabel("Отговор 3").focus();
  await shootAboveKeyboard(page, `P4f-kb-phone360-${scheme}`);
  await window.getByRole("button", { name: "Готово" }).click();
  await saved(page);
}

/** P5-pyramid and P6-pyramid: the four answers locked together, then two results in and two still waiting. */
async function pyramidClosed(phone: AnswerPhone, host: HostSocket, scheme: string): Promise<void> {
  const { page, seat } = phone;
  const [first] = PYRAMID;
  if (first === undefined) throw new Error("no pyramid");
  await lockScreen(host, first);
  await expect(joinTitle(page)).toHaveText("Въпросите са затворени");
  await shootSizes(page, "P5-pyramid", scheme);
  host.send({ t: "show", show: { at: "wait" } });
  const list = (...items: string[]) => ({ type: "list", items }) as const;
  sendResult(host, seat, { q: "p4f-1", right: "Мусала", own: list("Мусала"), mark: "right", points: 1 });
  sendResult(host, seat, { q: "p4f-2", right: "Германия · Австрия · Словакия · Унгария · …", own: list("Германия", "Австрия"), mark: "right", points: 2 });
  sendResult(host, seat, { q: "p4f-3", right: "Хелий · Неон · Аргон · Криптон · Ксенон · Радон", own: list("Хелий", "Неон", "Арго"), mark: "wait", points: null });
  await expect(page.locator(".join-result").nth(2)).toContainText("Хелий · Неон");
  await shootSizes(page, "P6-pyramid", scheme);
}

/** P5, P6a, P5b, P6c, P6b: the time runs out, the late change, and three results. */
async function closedAndRevealed(phone: AnswerPhone, host: HostSocket, scheme: string): Promise<void> {
  const { page, seat } = phone;
  await ask(host, page, Q.choice, 2);
  await option(page, "Меркурий").click();
  await saved(page);
  await expect(saveLine(page)).toHaveAttribute("data-state", "time-up");
  await lockQuestion(host, Q.choice);
  await expect(joinTitle(page)).toHaveText("Времето изтече");
  await shootSizes(page, "P5", scheme);
  reveal(host, seat, { q: Q.choice.id, right: "Меркурий", own: { type: "choice", picked: ["b"] }, mark: "right", points: 1 });
  await expect(page.locator(".join-result")).toHaveAttribute("data-verdict", "right");
  await shootSizes(page, "P6a", scheme);

  await ask(host, page, Q.open, 4);
  await field(page).fill("Буш");
  await field(page).press("Enter");
  await saved(page);
  phone.hold();
  await field(page).fill("Джордж Буш");
  await field(page).press("Enter");
  await phone.release(4_500);
  await expect(joinTitle(page)).toHaveText("Отговорът закъсня");
  await shootSizes(page, "P5b", scheme);
  await lockQuestion(host, Q.open);
  reveal(host, seat, { q: Q.open.id, right: "Джордж Буш-младши", own: { type: "open", text: "Буш" }, mark: "wait", points: null });
  await expect(page.locator(".join-result")).toHaveAttribute("data-verdict", "waiting");
  await shootSizes(page, "P6c", scheme);

  await ask(host, page, Q.number, 30);
  await field(page).fill("1878");
  await field(page).press("Enter");
  await saved(page);
  await lockQuestion(host, Q.number);
  reveal(host, seat, { q: Q.number.id, right: "1885", own: { type: "number", text: "1878" }, mark: "wrong", points: 0 });
  await expect(page.locator(".join-result")).toHaveAttribute("data-verdict", "wrong");
  await shootSizes(page, "P6b", scheme);
}

for (const colorScheme of SCHEMES) {
  test(`the answer screens of /join, ${colorScheme}`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "bg");
    const phone = await answerPhone(browser, baseURL ?? "", { pin: room.pin, name: TEAM, hero: "stichy", colorScheme, locale: "bg-BG", height: HEIGHT, join: joinInBulgarian });
    try {
      await onePads(phone, room.host, colorScheme);
      await severalPad(phone.page, room.host, colorScheme);
      await pyramid(phone.page, room.host, colorScheme);
      await pyramidClosed(phone, room.host, colorScheme);
      await closedAndRevealed(phone, room.host, colorScheme);
    } finally {
      await phone.context.close();
      room.host.close();
    }
  });
}
