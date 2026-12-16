import { expect, test } from "@playwright/test";
import { type AnswerPhone, answerPhone, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinTitle } from "./support/join-page.ts";
import { HEIGHT, checkEveryPhone, expectAbove } from "./support/look.ts";
import { ROOMS } from "./support/room-page.ts";
import { PYRAMID, SEVERAL, askScreen, lockScreen, screenField, sendResult, writeAnswers } from "./support/screen-page.ts";

// The look of a screen of several questions and of a choice with several right options on phones (online PLAN ON-06c;
// SPEC O10, design: phone-first, a11y): the pyramid's four questions (P4f) and the window of its largest question with
// the keyboard up (P4f-kb: its head, „Done“, the last field and its save line in the top 55 % of a 360 × 740 phone), the
// four final answers (P5) and the results arriving one by one (P6), and the check boxes (P4a-several) — at 320, 360,
// 390 and 430 px, light and dark, without sideways scrolling and with no serious axe finding. One room, one phone.

test.describe.configure({ mode: "serial" });

const ABOVE = Math.floor(HEIGHT * 0.55);
let room: { readonly pin: string; readonly host: HostSocket };
let phone: AnswerPhone;

test.beforeAll(async ({ browser, baseURL }) => {
  room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
  phone = await answerPhone(browser, baseURL ?? "", { pin: room.pin, name: "Night owls with a long team name", hero: "wizard" });
});

test.afterAll(async () => {
  await phone.context.close();
  room.host.close();
});

test("the pyramid's four questions (P4f) and a window with the keyboard up (P4f-kb) fit every phone and pass axe", async () => {
  test.setTimeout(120_000);
  const { page } = phone;
  await askScreen(room.host, page, PYRAMID);
  await writeAnswers(page, 0, ["Musala"]);
  await writeAnswers(page, 2, ["Helium", "Neon"]);
  await expect(saveLine(page)).toHaveAttribute("data-state", "saved");
  await checkEveryPhone(page, "P4f");

  await screenField(page, 3).click();
  const window = page.locator("dialog[open]");
  for (const [index, words] of ["Pyramid of Giza", "Colossus of Rhodes", "Lighthouse of Alexandria"].entries()) {
    await window.locator(".join-entry-input").nth(index).fill(words);
    await window.locator(".join-entry-input").nth(index).press("Enter");
  }
  await expect(window.locator(".join-status")).toHaveAttribute("data-state", "saved");
  const last = "dialog[open] .join-entry-row:last-child .join-entry-input";
  await page.locator(last).focus();
  await page.setViewportSize({ width: 360, height: ABOVE });
  await expect(page.locator(last)).toBeFocused();
  await expect(page.locator(last)).toBeInViewport();
  await expectAbove(page, ["dialog[open] h2", "dialog[open] .join-entry-done", last, "dialog[open] .join-status"], ABOVE);
  await page.setViewportSize({ width: 360, height: HEIGHT });
  await checkEveryPhone(page, "P4f-kb");
  await window.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(screenField(page, 3)).toBeFocused();
});

test("the four final answers (P5) and the results arriving one by one (P6) fit every phone and pass axe", async () => {
  test.setTimeout(120_000);
  const { page, seat } = phone;
  await lockScreen(room.host, PYRAMID[0]);
  await expect(joinTitle(page)).toHaveText("The questions are closed");
  await checkEveryPhone(page, "P5 (pyramid)");
  room.host.send({ t: "show", show: { at: "wait" } });
  sendResult(room.host, seat, { q: PYRAMID[0].id, right: "Musala", own: { type: "list", items: ["Musala"] }, mark: "right", points: 1 });
  sendResult(room.host, seat, { q: PYRAMID[2].id, right: "Helium · Neon · Argon · Krypton · Xenon · Radon", own: { type: "list", items: ["Helium", "Neon", ""] }, mark: "wrong", points: 0 });
  await expect(page.locator(".join-result").nth(2)).toHaveAttribute("data-verdict", "wrong");
  await checkEveryPhone(page, "P6 (pyramid)");
});

test("a choice with several right options (P4a-several) fits every phone and passes axe", async () => {
  test.setTimeout(120_000);
  const { page } = phone;
  room.host.send({ t: "show", show: { at: "question", q: SEVERAL, clock: { run: true, leftMs: 120_000 } } });
  await expect(joinTitle(page)).toHaveText(SEVERAL.text);
  await page.getByRole("checkbox", { name: "A Mars" }).click();
  await page.getByRole("checkbox", { name: "C Venus" }).click();
  await expect(saveLine(page)).toHaveAttribute("data-state", "saved");
  await checkEveryPhone(page, "P4a-several");
});
