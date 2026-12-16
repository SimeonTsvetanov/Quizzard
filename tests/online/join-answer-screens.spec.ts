import { expect, test } from "@playwright/test";
import { type AnswerPhone, answerPhone, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinTitle } from "./support/join-page.ts";
import { ROOMS } from "./support/room-page.ts";
import { PYRAMID, SEVERAL, askScreen, lockScreen, screenField, sendResult, writeAnswers } from "./support/screen-page.ts";

// A screen of several questions and a choice with several right options, end to end (online PLAN ON-06c; SPEC O3–O6, B4,
// §4b; mock-ups P4f, P5, P6): a real phone page, the real local room and a stand-in host in Node. The pyramid's four
// questions on one screen — the phone answers all four and changes one, the lock makes all four final and the host gets
// each one's answer, the results arrive one by one; a reload and a lost connection in the middle bring every answer back;
// and a choice with two right options answered with two picks reaches the host as `picked` of two. One room for the file.

test.describe.configure({ mode: "serial" });

const SAVED = "Saved. You can change them while the time runs.";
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

const list = (...items: string[]) => ({ type: "list", items }) as const;

test("the pyramid's four questions: all answered, one changed, locked together, results one by one", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { page, seat } = await seated(browser, baseURL, "Owls", "duck");
  await askScreen(room.host, page, PYRAMID);
  await expect(joinTitle(page)).toHaveText("Golden pyramid");
  await expect(page.locator(".join-pyramid-n")).toHaveText(["1", "2", "3", "4"]);

  await test.step("every field saves its own question; the one save line waits for all", async () => {
    await writeAnswers(page, 0, ["Musala"]);
    await expect(saveLine(page)).toHaveText(SAVED);
    await writeAnswers(page, 1, ["Germany", "Austria"]);
    await writeAnswers(page, 2, ["Helium", "Neon"]);
    await writeAnswers(page, 3, ["Pyramid of Giza", "Colossus of Rhodes", "Lighthouse of Alexandria", "Hanging Gardens"]);
    await expect(saveLine(page)).toHaveText(SAVED);
    await writeAnswers(page, 2, ["Helium", "Neon", "Argon"]);
    await expect(screenField(page, 2)).toHaveText("Helium, Neon, Argon");
    await expect(saveLine(page)).toHaveText(SAVED);
  });

  await test.step("one lock: all four final, the host gets each question's answer", async () => {
    const frozen = await lockScreen(room.host, PYRAMID[0]);
    expect([...frozen].map(([q, by]) => [q, by[seat]])).toEqual([
      [PYRAMID[0].id, list("Musala")],
      [PYRAMID[1].id, list("Germany", "Austria")],
      [PYRAMID[2].id, list("Helium", "Neon", "Argon")],
      [PYRAMID[3].id, list("Pyramid of Giza", "Colossus of Rhodes", "Lighthouse of Alexandria", "Hanging Gardens")],
    ]);
    await expect(joinTitle(page)).toHaveText("The questions are closed");
    await expect(page.locator(".join-answers dd")).toHaveText(["Musala", "Germany, Austria", "Helium, Neon, Argon", "Pyramid of Giza, Colossus of Rhodes, Lighthouse of Alexandria, Hanging Gardens"]);
  });

  await test.step("the results arrive one by one: each card in place, the others wait", async () => {
    const cards = page.locator(".join-result");
    room.host.send({ t: "show", show: { at: "wait" } });
    sendResult(room.host, seat, { q: PYRAMID[0].id, right: "Musala", own: list("Musala"), mark: "right", points: 1 });
    await expect(joinTitle(page)).toHaveText("Golden pyramid");
    await expect(cards.nth(0)).toHaveText("RightRight answerMusalaYour answerMusalaPoints for the question+1");
    await expect(cards.nth(1)).toHaveText("Waiting for the checkYour answerGermany, AustriaPoints come after the check");
    sendResult(room.host, seat, { q: PYRAMID[2].id, right: "Helium · Neon · Argon · …", own: list("Helium", "Neon", "Argon"), mark: "wait", points: null });
    await expect(cards.nth(2)).toHaveText("Waiting for the checkRight answerHelium · Neon · Argon · …Your answerHelium, Neon, ArgonPoints come after the check");
    sendResult(room.host, seat, { q: PYRAMID[1].id, right: "Germany · Austria · …", own: list("Germany", "Austria"), mark: "right", points: 2 });
    sendResult(room.host, seat, { q: PYRAMID[3].id, right: "Pyramid of Giza · …", own: list("Pyramid of Giza"), mark: "wrong", points: 0 });
    sendResult(room.host, seat, { q: PYRAMID[2].id, right: "Helium · Neon · Argon · …", own: list("Helium", "Neon", "Argon"), mark: "right", points: 3 });
    await expect(cards.nth(3)).toHaveAttribute("data-verdict", "wrong");
    for (const [index, verdict] of ["right", "right", "right", "wrong"].entries()) await expect(cards.nth(index)).toHaveAttribute("data-verdict", verdict);
    await expect(page.locator(".join-points strong")).toHaveText(["+1", "+2", "+3", "0"]);
  });
});

test("a reload and a lost connection in the middle of the pyramid bring every answer back", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const phone = await seated(browser, baseURL, "Lions", "unicorn");
  const { page } = phone;
  await askScreen(room.host, page, PYRAMID);
  await writeAnswers(page, 1, ["Serbia", "Romania"]);
  await writeAnswers(page, 3, ["Colossus of Rhodes"]);
  await expect(saveLine(page)).toHaveText(SAVED);

  await test.step("a reload: the same screen with both answers", async () => {
    await page.reload();
    await expect(joinTitle(page)).toHaveText("Golden pyramid");
    await expect(page.locator(".join-pyramid-field")).toHaveText(["Write 1 answer", "Serbia, Romania", "Write 3 answers", "Colossus of Rhodes"]);
    await expect(saveLine(page)).toHaveText(SAVED);
  });

  await test.step("an answer on its way when the connection drops is sent again and saved", async () => {
    phone.hold();
    await writeAnswers(page, 0, ["Musala"]);
    await expect(saveLine(page)).toHaveText("Sending… We keep the answer on this phone until it reaches the room.");
    await phone.cut();
    await expect(page.locator(".join-banner")).toBeVisible();
    phone.restore();
    await expect(page.locator(".join-banner")).toBeHidden({ timeout: 20_000 });
    await expect(saveLine(page)).toHaveText(SAVED);
  });

  const frozen = await lockScreen(room.host, PYRAMID[0]);
  expect([PYRAMID[0], PYRAMID[1], PYRAMID[2], PYRAMID[3]].map((question) => frozen.get(question.id)?.[phone.seat] ?? null)).toEqual([list("Musala"), list("Serbia", "Romania"), null, list("Colossus of Rhodes", "", "", "")]);
});

test("a choice with several right options: two picks reach the host as `picked` of two (P4a-several)", async ({ browser, baseURL }) => {
  const { page, seat } = await seated(browser, baseURL, "Bears", "alien");
  room.host.send({ t: "show", show: { at: "question", q: SEVERAL, clock: { run: true, leftMs: 120_000 } } });
  await expect(joinTitle(page)).toHaveText(SEVERAL.text);
  await expect(page.getByText("There may be more than one right answer.")).toBeVisible();
  const box = (name: string) => page.getByRole("checkbox", { name });
  await box("A Mars").click();
  await expect(saveLine(page)).toHaveText("Saved. You can change it while the time runs.");
  await box("C Venus").click();
  await box("B The Moon").click();
  // Two taps, not a double tap (a second tap within the double-tap time counts once: phone/pads/options.ts).
  await page.waitForTimeout(500);
  await box("B The Moon").click();
  await expect(saveLine(page)).toHaveText("Saved. You can change it while the time runs.");
  for (const [name, checked] of [["A Mars", true], ["B The Moon", false], ["C Venus", true], ["D The Sun", false]] as const) await expect(box(name)).toHaveAttribute("aria-checked", String(checked));
  room.host.send({ t: "lock", q: SEVERAL.id });
  expect((await room.host.next("answers")).by[seat]).toEqual({ type: "choice", picked: ["a", "c"] });
  await expect(page.locator(".join-answers")).toHaveText("Your answerMars, Venus");
});
