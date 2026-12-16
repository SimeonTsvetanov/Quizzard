import { expect, test } from "@playwright/test";
import { type AnswerPhone, QUESTIONS, answerField, answerPhone, ask, expectSaved, lockQuestion, optionButton, reveal, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinTitle } from "./support/join-page.ts";
import { HEIGHT, checkEveryPhone, expectAbove } from "./support/look.ts";
import { ROOMS } from "./support/room-page.ts";

// The answer screens' look on phones (online PLAN ON-06b; SPEC O10, design: phone-first, a11y): every pad (P4a–P4f and
// the pyramid's window), the closed question (P5, P5b) and the revealed one (P6a–P6c) at 320, 360, 390 and 430 px, light
// and dark — no sideways scrolling, no serious axe finding (at 360 px) — and with the keyboard up (O10) the question, the
// field and the save line in the top 55 % of a 360 × 740 phone: 360 × 407, the window the page gets when the keyboard
// takes the rest (`interactive-widget=resizes-content`; elsewhere the page follows `visualViewport`). One room, one phone.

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

/** Checks the field's screen with the keyboard up: the window is 360 × 407 while the field has the focus. */
async function withKeyboardUp(selectors: readonly string[], focused: string): Promise<void> {
  const { page } = phone;
  await page.locator(focused).focus();
  await page.setViewportSize({ width: 360, height: ABOVE });
  await expect(page.locator(focused)).toBeFocused();
  await expect(page.locator(focused)).toBeInViewport();
  await expectAbove(page, selectors, ABOVE);
  await page.setViewportSize({ width: 360, height: HEIGHT });
}

test("the tapped pads (P4a, P4b, P4e) fit every phone and pass axe", async () => {
  test.setTimeout(120_000);
  const { page } = phone;
  await ask(room.host, page, QUESTIONS.choice);
  await optionButton(page, "Mercury").click();
  await expectSaved(page);
  await checkEveryPhone(page, "P4a");
  await ask(room.host, page, QUESTIONS.trueFalse);
  await optionButton(page, "True").click();
  await expectSaved(page);
  await checkEveryPhone(page, "P4b");
  await ask(room.host, page, QUESTIONS.digit);
  await optionButton(page, "7").click();
  await expectSaved(page);
  await checkEveryPhone(page, "P4e");
});

/** A colour token as the browser paints it on this page. */
async function painted(token: string): Promise<string> {
  return phone.page.locator(".join-page").evaluate((page, name) => {
    const probe = document.createElement("i");
    probe.style.backgroundColor = `var(${name})`;
    page.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, token);
}

test("a picked option looks picked, not right; „Save“ is green once saved (Moni 2026-12-16)", async () => {
  const { page } = phone;
  await ask(room.host, page, QUESTIONS.choice);
  await optionButton(page, "Mercury").click();
  await expectSaved(page);
  const picked = optionButton(page, "Mercury");
  await expect(picked.locator("svg")).toHaveCount(0);
  // The mark is seen: a gold letter and a ring the others do not have; the fill is not the green of a right answer.
  await expect(picked.locator(".join-option-letter")).toHaveCSS("background-color", await painted("--qp-gold"));
  await expect(picked).not.toHaveCSS("background-color", await painted("--qp-right"));
  await expect(picked).not.toHaveCSS("background-color", await painted("--qp-fill"));
  await expect(picked).toHaveCSS("box-shadow", /inset/);
  await expect(optionButton(page, "Venus")).not.toHaveCSS("box-shadow", /inset/);
  await ask(room.host, page, QUESTIONS.open);
  const save = page.getByRole("button", { name: "Save", exact: true });
  const green = await painted("--qp-right");
  await expect(save).not.toHaveCSS("background-color", green);
  await answerField(page).fill("Bush");
  await save.click();
  await expectSaved(page);
  await expect(save).toHaveCSS("background-color", green);
  await answerField(page).fill("George Bush");
  await expect(save).not.toHaveCSS("background-color", green);
  await expect(save).toHaveCSS("background-color", green);
});

test("the written pads (P4c, P4d) fit every phone, pass axe, and keep question, field and save line above the keyboard", async () => {
  test.setTimeout(120_000);
  const { page } = phone;
  await ask(room.host, page, QUESTIONS.open);
  await answerField(page).fill("George Bush");
  await answerField(page).press("Enter");
  await expectSaved(page);
  await checkEveryPhone(page, "P4c");
  await answerField(page).fill("George W. Bush");
  await expect(saveLine(page)).toHaveAttribute("data-state", "draft");
  await withKeyboardUp([".join-q-text", "#join-answer", ".join-field button", ".join-page > main .join-status"], "#join-answer");
  await ask(room.host, page, QUESTIONS.number);
  await answerField(page).fill("2 850");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expectSaved(page);
  await checkEveryPhone(page, "P4d");
  await withKeyboardUp([".join-q-text", "#join-answer", ".join-unit", ".join-page > main .join-status"], "#join-answer");
});

test("the Golden pyramid (P4f) and its window fit every phone, pass axe, and the window keeps its head, field and save line above the keyboard", async () => {
  test.setTimeout(120_000);
  const { page } = phone;
  await ask(room.host, page, QUESTIONS.list);
  await page.getByRole("button", { name: "Write 4 answers" }).click();
  const window = page.getByRole("dialog");
  for (const [index, words] of ["Pyramid of Giza", "Colossus of Rhodes", "Lighthouse of Alexandria"].entries()) {
    await window.getByLabel(`Answer ${String(index + 1)}`).fill(words);
    await window.getByLabel(`Answer ${String(index + 1)}`).press("Enter");
  }
  await expect(window.locator(".join-status")).toHaveAttribute("data-state", "saved");
  await withKeyboardUp([".join-dialog h2", ".join-entry-done", ".join-entry-row:last-child .join-entry-input", ".join-dialog .join-status"], ".join-entry-row:last-child .join-entry-input");
  await checkEveryPhone(page, "P4f-kb");
  await window.getByRole("button", { name: "Done" }).click();
  await expect(window).toBeHidden();
  await checkEveryPhone(page, "P4f");
});

test("the closed and the revealed question (P5, P6a–P6c) fit every phone and pass axe", async () => {
  test.setTimeout(120_000);
  const { page } = phone;
  await ask(room.host, page, QUESTIONS.choice);
  await optionButton(page, "Venus").click();
  await expectSaved(page);
  await lockQuestion(room.host, QUESTIONS.choice);
  await expect(joinTitle(page)).toHaveText("The question is closed");
  await checkEveryPhone(page, "P5");
  const own = { type: "choice", picked: ["a"] } as const;
  reveal(room.host, phone.seat, { q: QUESTIONS.choice.id, right: "Venus", own, mark: "right", points: 1 });
  await expect(page.locator(".join-result")).toHaveAttribute("data-verdict", "right");
  await checkEveryPhone(page, "P6a");
  reveal(room.host, phone.seat, { q: QUESTIONS.choice.id, right: "Mercury", own, mark: "wrong", points: 0 });
  await expect(page.locator(".join-result")).toHaveAttribute("data-verdict", "wrong");
  await checkEveryPhone(page, "P6b");
  reveal(room.host, phone.seat, { q: QUESTIONS.choice.id, right: "Mercury", own, mark: "right", points: null });
  await expect(page.locator(".join-points")).toHaveText("Points come with the round's score");
  reveal(room.host, phone.seat, { q: QUESTIONS.choice.id, right: "Mercury", own, mark: "wait", points: null });
  await expect(page.locator(".join-result")).toHaveAttribute("data-verdict", "waiting");
  await checkEveryPhone(page, "P6c");
});
