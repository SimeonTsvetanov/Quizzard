import { type Page, expect, test } from "@playwright/test";
import type { PhoneQuestion } from "../../miniapps/quiz/packages/online-core/src/index.ts";
import { type AnswerPhone, answerField, answerPhone, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinTitle, overflowsSideways } from "./support/join-page.ts";
import { HEIGHT, SCHEMES, axeFindings, checkEveryPhone, expectAbove } from "./support/look.ts";
import { ROOMS } from "./support/room-page.ts";
import { backButton, chip, endRound, missingLine, openChip, sendReceipt, showRound, strip, words } from "./support/round-page.ts";

// The open round's screens on phones (docs/online/EARLIER-ANSWERS.md §4; mock-ups P9a–P9d): the strip wraps and never
// scrolls sideways, its chips are at least 44 px and stay where they are between questions; with the keyboard up an earlier
// question has its words, its field, its save line and the way back over it at 360 px and its field at 320 px; the round's list with missing
// answers; every screen at 320–430 px, light and dark, axe clean. One room with a stand-in host, one phone.

test.describe.configure({ mode: "serial" });

const OF = 10;
const FIRST: PhoneQuestion = { id: "l1", no: 1, of: OF, text: "Which river runs through four capitals of Europe?", type: "open" };
const ROUND: readonly PhoneQuestion[] = [FIRST, ...Array.from({ length: OF - 1 }, (_, index): PhoneQuestion => {
  const no = index + 2;
  return { id: `l${String(no)}`, no, of: OF, text: `Which city is number ${String(no)} on the list?`, type: no === 2 ? "trueFalse" : "open" };
})];
const THIS = { no: 1, of: 2, name: "Geography", kind: "standard", from: 1, to: OF } as const;
const NEXT = { no: 2, of: 2, name: "Music", kind: "standard", from: 1, to: 8 } as const;
/** The part of a 740 px phone the keyboard leaves. */
const ABOVE = Math.floor(HEIGHT * 0.55);
/** The smallest finger target. */
const TARGET = 44;

let room: { readonly pin: string; readonly host: HostSocket };
let phone: AnswerPhone;

test.beforeAll(async ({ browser, baseURL }) => {
  room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
  phone = await answerPhone(browser, baseURL ?? "", { pin: room.pin, name: "Night owls with a long team name", hero: "wizard" });
  showRound(room.host, { round: "s1", questions: ROUND, live: 1, seconds: 100 });
  await expect(words(phone.page)).toHaveText(FIRST.text);
  await answerField(phone.page).fill("The Danube");
  await answerField(phone.page).press("Enter");
  await expect(saveLine(phone.page)).toHaveAttribute("data-state", "saved");
  for (let live = 2; live <= OF; live += 1) showRound(room.host, { round: "s1", questions: ROUND, live, seconds: 100 });
  await expect(strip(phone.page).getByRole("button")).toHaveCount(OF);
});

test.afterAll(async () => {
  await phone.context.close();
  room.host.close();
});

/** The boxes of the strip's chips, in their order. */
const boxes = (page: Page): Promise<readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[]> =>
  page.locator(".join-strip-chip").evaluateAll((all) => all.map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return { x, y, width, height }; }));

test("ten questions wrap to a second row at every width, big enough for a finger, and stay in place when another opens", async () => {
  const { page } = phone;
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: HEIGHT });
    const live = await boxes(page);
    expect(new Set(live.map(({ y }) => y)).size, `rows at ${String(width)} px`).toBe(2);
    for (const box of live) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(TARGET);
    await openChip(page, FIRST);
    expect(await boxes(page), `the chips at ${String(width)} px`).toEqual(live);
    await backButton(page).click();
    await expect(words(page)).toHaveText(ROUND[OF - 1]?.text ?? "");
  }
});

test("the live question and an earlier one (P9a, P9b) fit every phone and pass axe", async () => {
  test.setTimeout(90_000);
  const { page } = phone;
  await page.setViewportSize({ width: 360, height: HEIGHT });
  await expect(chip(page, OF)).toHaveAttribute("aria-current", "true");
  await checkEveryPhone(page, "P9a");
  await openChip(page, FIRST);
  await expect(chip(page, 1)).toHaveAttribute("aria-current", "true");
  await checkEveryPhone(page, "P9b");
});

test("with the keyboard up an earlier question keeps its words, field, save line and way back over it", async () => {
  const { page } = phone;
  await openChip(page, FIRST);
  await answerField(page).focus();
  await page.setViewportSize({ width: 360, height: ABOVE });
  await expect(answerField(page)).toBeFocused();
  await expect(strip(page)).toBeHidden();
  await expectAbove(page, [".join-page h1", ".join-field", ".join-status", ".join-back"], ABOVE);
  // The smallest phone: the field and the way back are there, the back button covers neither.
  await page.setViewportSize({ width: 320, height: Math.floor(568 * 0.55) });
  await expect.poll(async () => {
    const field = await page.locator(".join-input-box").boundingBox();
    const back = await page.locator(".join-back").boundingBox();
    return field !== null && back !== null && field.y >= 0 && field.y + field.height <= back.y;
  }).toBe(true);
  expect(await overflowsSideways(page)).toBe(false);
  await page.setViewportSize({ width: 360, height: HEIGHT });
  await expect(strip(page)).toBeVisible();
  await backButton(page).click();
});

test("an iPhone's keyboard covers the page instead of shrinking it: the way back stands over it", async () => {
  const { page } = phone;
  await openChip(page, FIRST);
  await page.evaluate((height) => {
    const viewport = window.visualViewport;
    if (viewport === null) throw new Error("no visual viewport");
    Object.defineProperty(viewport, "height", { configurable: true, get: () => height });
    viewport.dispatchEvent(new Event("resize"));
  }, ABOVE);
  await expectAbove(page, [".join-field", ".join-back"], ABOVE);
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (viewport === null) throw new Error("no visual viewport");
    Reflect.deleteProperty(viewport, "height");
    viewport.dispatchEvent(new Event("resize"));
  });
  await expectAbove(page, [".join-back"], HEIGHT);
  await backButton(page).click();
});

test("the round over (P9d), its answers held, then two of them missing: every phone, axe clean", async () => {
  test.setTimeout(90_000);
  const { page } = phone;
  await page.locator(".join-body").getByLabel("Your answer", { exact: true }).fill("Lisbon");
  await page.keyboard.press("Enter");
  await expect(saveLine(page)).toHaveAttribute("data-state", "saved");
  const set = await endRound(room.host, `l${String(OF)}`, { round: THIS, next: NEXT });
  await expect(joinTitle(page)).toHaveText("The round is over");
  sendReceipt(room.host, phone.seat, set);
  await expect(page.getByText("The quizmaster has your answers.")).toBeVisible();
  await expect(page.locator(".join-round-list > li")).toHaveCount(OF);
  await checkEveryPhone(page, "P9d");
  sendReceipt(room.host, phone.seat, set, ["l1", "l10"]);
  await expect(missingLine(page)).toHaveText("2 of your answers did not reach the quizmaster. Tell the quizmaster now.");
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: HEIGHT });
    expect(await overflowsSideways(page)).toBe(false);
    expect(await axeFindings(page), `missing, ${colorScheme}`).toEqual([]);
  }
});
