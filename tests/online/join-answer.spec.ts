import { type Page, expect, test } from "@playwright/test";
import type { Given } from "../../miniapps/quiz/packages/online-core/src/index.ts";
import { type AnswerPhone, QUESTIONS, answerField, answerPhone, ask, expectSaved, lockQuestion, optionButton, reveal, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinTitle } from "./support/join-page.ts";
import { ROOMS } from "./support/room-page.ts";

// The phone's answer pads end to end (online PLAN ON-06b; SPEC O3–O6, B4, §4b): a real phone page in a phone's context,
// the real local room, and a stand-in host in Node that shows each question, locks it — the room's frozen answers are
// read back, so what the phone said was saved is what the room holds — and sends the result. Every answer type
// (answer → saved → lock → final → result → revealed), a change before the lock, a late change refused (P5b), the
// connection lost with an answer on its way (P7), and a reload in the middle of a question. One room for the file (the
// tests run in order), a phone of its own per test.

test.describe.configure({ mode: "serial" });

let room: { readonly pin: string; readonly host: HostSocket };
const phones: AnswerPhone[] = [];

test.beforeAll(async ({ baseURL }) => {
  room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
});

test.afterAll(async () => {
  for (const phone of phones.splice(0)) await phone.context.close();
  room.host.close();
});

/** A phone seated as a new team; the room is back in its lobby first, where a team joins. */
async function seated(browser: Parameters<typeof answerPhone>[0], baseURL: string | undefined, name: string, hero: string): Promise<AnswerPhone> {
  room.host.send({ t: "show", show: { at: "lobby" } });
  const phone = await answerPhone(browser, baseURL ?? "", { pin: room.pin, name, hero });
  phones.push(phone);
  return phone;
}

/** Locks the question, checks the final screen and the room's frozen answer, reveals it and checks P6. */
async function lockAndReveal(page: Page, seat: number, question: (typeof QUESTIONS)[keyof typeof QUESTIONS], expected: { readonly given: Given; readonly words: string; readonly right: string }): Promise<void> {
  const frozen = await lockQuestion(room.host, question);
  expect(frozen[seat]).toEqual(expected.given);
  await expect(joinTitle(page)).toHaveText("The question is closed");
  await expect(page.locator(".join-answers")).toHaveText(`Your answer${expected.words}`);
  reveal(room.host, seat, { q: question.id, right: expected.right, own: expected.given, mark: "right", points: 1 });
  await expect(page.locator(".join-result")).toHaveText(`RightRight answer${expected.right}Your answer${expected.words}Points for the question+1`);
  await expect(joinTitle(page)).toHaveText(question.text);
}

test("every answer type: answer, saved, locked, final, revealed — and a change before the lock", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { page, seat } = await seated(browser, baseURL, "Owls", "duck");

  await test.step("a choice (P4a)", async () => {
    await ask(room.host, page, QUESTIONS.choice);
    await optionButton(page, "Mercury").click();
    await expectSaved(page);
    await expect(optionButton(page, "Mercury")).toHaveAttribute("aria-pressed", "true");
    await lockAndReveal(page, seat, QUESTIONS.choice, { given: { type: "choice", picked: ["b"] }, words: "Mercury", right: "Mercury" });
  });

  await test.step("true / false (P4b)", async () => {
    await ask(room.host, page, QUESTIONS.trueFalse);
    await optionButton(page, "False").click();
    await expectSaved(page);
    await lockAndReveal(page, seat, QUESTIONS.trueFalse, { given: { type: "trueFalse", value: false }, words: "False", right: "False" });
  });

  await test.step("an open answer, changed and saved again before the lock (P4c)", async () => {
    await ask(room.host, page, QUESTIONS.open);
    await answerField(page).fill("Bush");
    await expect(saveLine(page)).toHaveText("Not saved yet. Press “Save” to send it.");
    await answerField(page).press("Enter");
    await expectSaved(page);
    await answerField(page).fill("George Bush");
    await expect(saveLine(page)).toHaveText("Not saved yet. Press “Save” to send it. The saved answer counts: Bush");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expectSaved(page);
    await lockAndReveal(page, seat, QUESTIONS.open, { given: { type: "open", text: "George Bush" }, words: "George Bush", right: "George W. Bush" });
  });

  await test.step("a number with its unit and a decimal comma (P4d)", async () => {
    await ask(room.host, page, QUESTIONS.number);
    await expect(page.locator(".join-unit")).toHaveText("km");
    await answerField(page).fill("2 850,5");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expectSaved(page);
    await lockAndReveal(page, seat, QUESTIONS.number, { given: { type: "number", text: "2 850,5" }, words: "2 850,5 km", right: "2,850 km" });
  });

  await test.step("a digit of the Safe (P4e)", async () => {
    await ask(room.host, page, QUESTIONS.digit);
    await optionButton(page, "3").click();
    await expectSaved(page);
    await lockAndReveal(page, seat, QUESTIONS.digit, { given: { type: "digit", digit: 3 }, words: "3", right: "3" });
  });

  await test.step("the Golden pyramid with four fields, saved as they are left and with „Done“ (P4f, P4f-kb)", async () => {
    await ask(room.host, page, QUESTIONS.list);
    await page.getByRole("button", { name: "Write 4 answers" }).click();
    const window = page.getByRole("dialog", { name: "Question 12" });
    await expect(window).toBeVisible();
    for (const [index, words] of ["Pyramid of Giza", "Colossus of Rhodes", "Lighthouse of Alexandria", "Hanging Gardens"].entries()) {
      await window.getByLabel(`Answer ${String(index + 1)}`).fill(words);
      if (index < 3) await window.getByLabel(`Answer ${String(index + 1)}`).press("Enter");
    }
    await expect(window.locator(".join-status")).toHaveText("Saved: Pyramid of Giza, Colossus of Rhodes, Lighthouse of Alexandria");
    await window.getByRole("button", { name: "Done" }).click();
    await expect(window).toBeHidden();
    const items = ["Pyramid of Giza", "Colossus of Rhodes", "Lighthouse of Alexandria", "Hanging Gardens"];
    await expectSaved(page, "Saved. You can change them while the time runs.");
    await lockAndReveal(page, seat, QUESTIONS.list, { given: { type: "list", items }, words: items.join(", "), right: "Pyramid of Giza · Hanging Gardens · …" });
  });
});

test("a change that reaches the room after its time is refused; the saved answer counts (P5b)", async ({ browser, baseURL }) => {
  const phone = await seated(browser, baseURL, "Lions", "unicorn");
  await ask(room.host, phone.page, QUESTIONS.open, 4);
  await answerField(phone.page).fill("Bush");
  await answerField(phone.page).press("Enter");
  await expectSaved(phone.page);
  phone.hold();
  await answerField(phone.page).fill("George Bush");
  await answerField(phone.page).press("Enter");
  await expect(saveLine(phone.page)).toHaveText("Sending… We keep the answer on this phone until it reaches the room.");
  // The room's clock ends at 4 s; the change reaches it after that.
  await phone.release(4_500);
  await expect(joinTitle(phone.page)).toHaveText("The answer was late");
  await expect(phone.page.locator(".join-answers")).toHaveText("Saved answerBushDid not arrive in timeGeorge Bush");
  expect((await lockQuestion(room.host, QUESTIONS.open))[phone.seat]).toEqual({ type: "open", text: "Bush" });
});

test("the connection drops with an answer on its way: it comes back, sends it again, and the room saves it (P7)", async ({ browser, baseURL }) => {
  const phone = await seated(browser, baseURL, "Bears", "alien");
  await ask(room.host, phone.page, QUESTIONS.choice, null);
  await optionButton(phone.page, "Venus").click();
  await expectSaved(phone.page);
  phone.hold();
  await optionButton(phone.page, "Mars").click();
  await phone.cut();
  await expect(phone.page.locator(".join-banner")).toBeVisible();
  await expect(phone.page.locator(".join-body")).toHaveAttribute("inert", "");
  phone.restore();
  await expect(phone.page.locator(".join-banner")).toBeHidden({ timeout: 20_000 });
  await expectSaved(phone.page);
  await expect(optionButton(phone.page, "Mars")).toHaveAttribute("aria-pressed", "true");
  expect((await lockQuestion(room.host, QUESTIONS.choice))[phone.seat]).toEqual({ type: "choice", picked: ["c"] });
});

test("a reload in the middle of a question lands on the same pad with the saved answer", async ({ browser, baseURL }) => {
  const phone = await seated(browser, baseURL, "Wolves", "wizard");
  await ask(room.host, phone.page, QUESTIONS.open);
  await answerField(phone.page).fill("Bush");
  await answerField(phone.page).press("Enter");
  await expectSaved(phone.page);
  await phone.page.reload();
  await expect(joinTitle(phone.page)).toHaveText(QUESTIONS.open.text);
  await expect(answerField(phone.page)).toHaveValue("Bush");
  await expectSaved(phone.page);
  expect((await lockQuestion(room.host, QUESTIONS.open))[phone.seat]).toEqual({ type: "open", text: "Bush" });
});
