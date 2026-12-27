import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { watchCsp } from "../e2e/support/csp.ts";
import { putInLibrary } from "../e2e/support/quiz-db.ts";
import { PICTURES, pubNight, root, stored, undoToast } from "../e2e/support/quiz-ux.ts";
import { type Assistant, signIn } from "./support/assistant.ts";

// The inbox end to end (docs/agents/SPEC.md §4d): the real app, the real relay in wrangler's local workerd and a test
// assistant with the official MCP client. With the app's tab CLOSED the assistant makes a quiz with `create_quiz`; the
// relay checks it, seals it to the device's key and answers that it waits. When Quizmage is opened again on that device
// the quiz is in the library — its picture fetched by name there — with the line that says so and its "Open" and
// "Remove". Once on a wide screen, once on a phone, where a browser stops the page as soon as the person switches apps.

const entry = (page: Page): Locator => page.locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const row = (page: Page): Locator => sheet(page).locator('[data-agent-door="remote"]');
const body = (page: Page): Locator => row(page).locator("[data-agent-remote]");
const question = (page: Page): Locator => page.locator("dialog[data-agent-ask-dialog][open]");
const arrived = (page: Page): Locator => root(page).locator("[data-agent-arrived]");
const card = (page: Page, name: string): Locator => root(page).locator(".quiz-card").filter({ hasText: name });

const banner = (page: Page): Locator => page.locator("[data-agent-banner]");

/** Where the test assistant is signed in from, as the row lists it: the library's line names it. */
let host = "";
/** The library's line for a quiz of that name. */
const madeLine = (name: string): string => `${host} made a quiz while Quizmage was closed: ${name}`;
const CAPITALS = { name: "Capitals", language: "en", rounds: [{ name: "Asia", questions: [{ q: "Whose flag is this?", a: "Japan", picture: { flag: "jp" } }, { q: "The capital of Japan?", a: "Tokyo" }] }] };

/** What the question about a sign-in says of a closed Quizmage, in each language (S2 of the inbox's review). */
const CLOSED_TOO = {
  en: "With Quizmage closed it can still make a new quiz, which is added by itself when you next open Quizzes here.",
  bg: "И при затворен Quizmage може да направи нов куиз, който се добавя сам, щом отворите Куизове тук.",
  de: "Auch bei geschlossenem Quizmage kann er ein neues Quiz erstellen; es wird von selbst hinzugefügt, wenn du Quizze hier das nächste Mal öffnest.",
} as const;

/** Waits until nothing fades or slides any more: a box and a contrast are measured as a person sees them. */
async function settled(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))));
}

/** FlagCDN as the page sees it in this run: the list of its codes and one picture for every flag. */
async function fakeFlags(context: BrowserContext): Promise<void> {
  const open = { "access-control-allow-origin": "*" };
  await context.route("https://flagcdn.com/en/codes.json", (route) => route.fulfill({ json: { jp: "Japan" }, headers: open }));
  await context.route("https://flagcdn.com/w1280/**", (route) => route.fulfill({ body: readFileSync(PICTURES.landscape), contentType: "image/jpeg", headers: open }));
}

/** The creator with the switch on and "Pub night" in the library, door B connected and the test assistant let in. */
async function connected(page: Page): Promise<Assistant> {
  await page.goto("./#/quiz?agent=on");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [pubNight()]);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await entry(page).click();
  await row(page).getByRole("button", { name: "Connect", exact: true }).click();
  await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
  // What still works with the app closed is said in the row, once, calmly.
  await expect(row(page).locator("[data-agent-remote-closed]")).toHaveText("With Quizmage closed, your assistant can still make a new quiz. It is added the next time you open Quizmage here.");
  const code = (await row(page).locator("[data-agent-code]").textContent()) ?? "";
  const assistant = await signIn(code);
  await question(page).getByRole("button", { name: "Let it in" }).click();
  await expect(row(page).locator("[data-agent-link]")).toHaveCount(1);
  host = (await row(page).locator("[data-agent-link-host]").textContent()) ?? "";
  expect(host).not.toBe("");
  return assistant;
}

/** Closes the app's tab and waits until the relay knows. */
async function closeApp(page: Page, assistant: Assistant): Promise<void> {
  await page.close();
  await expect.poll(async () => (await assistant.call("quizmage_status")).text).toContain("Quizmage is not open on the connected device. Two tools work now: get_guide, and create_quiz for a NEW quiz");
}

/** Opens Quizmage again on the same device, in a new tab. */
async function openAgain(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto("./#/quiz");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  return page;
}

let assistant: Assistant | null = null;
test.afterEach(async () => {
  await assistant?.close().catch(() => undefined);
  assistant = null;
});

test("with the tab closed create_quiz is kept and the other tools say what they need; the app opened again adds the quiz with its picture, says so in the library, and Open shows it", async ({ page, context }) => {
  await fakeFlags(context);
  const claude = (assistant = await connected(page));
  await closeApp(page, claude);

  await test.step("closed: the guide is served, a quiz is checked and kept, a wrong one gets its problems, and everything else needs the app", async () => {
    const guide = await claude.call("get_guide");
    expect(guide.isError, guide.text).toBe(false);
    expect(guide.text).toContain("create_quiz");
    const wrong = await claude.call("create_quiz", { quiz: { name: "Wrong", rounds: [{ type: "bingo", name: "B", questions: [] }] } });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toContain("call create_quiz again");
    const made = await claude.call("create_quiz", { quiz: CAPITALS });
    expect(made.isError, made.text).toBe(false);
    expect(made.text).toContain("Saved. It is waiting and will be added the next time Quizmage is opened on that device — nothing shows there yet.");
    expect(made.text).toContain("1 rounds and 2 questions");
    const list = await claude.call("list_quizzes");
    expect(list.isError).toBe(true);
    expect(list.text).toContain("cannot be listed while it is closed");
    expect(list.text).toContain("1 new quiz");
    expect(list.text).not.toContain("Capitals");
    for (const [name, input] of [["check_quiz", { quizId: "x" }], ["update_quiz", { quizId: "x", name: "y" }], ["open_in_app", { quizId: "x" }]] as const) {
      const answer = await claude.call(name, input);
      expect(answer.isError, name).toBe(true);
      expect(answer.text, name).toContain("This needs Quizmage open on the connected device");
    }
    expect((await claude.call("quizmage_status")).text).toContain("1 new quiz");
  });

  const again = await openAgain(context);
  const violations = await watchCsp(again);
  await test.step("opened again: the quiz is in the library with its flag, the line says who made it and when, and the relay holds nothing more", async () => {
    await expect(card(again, "Capitals")).toBeVisible();
    await expect(arrived(again)).toHaveCount(1);
    await expect(arrived(again).locator("p")).toHaveText(madeLine("Capitals"));
    await expect(arrived(again).getByRole("button")).toHaveText(["Open", "Remove", ""]);
    const kept = (await stored(again)).find((file) => file.quiz.name === "Capitals");
    expect(kept?.quiz.rounds[0]?.questions.map((one) => one.kind)).toEqual(["picture", "text"]);
    expect(kept?.quiz.rounds[0]?.questions[0]).toHaveProperty("media.id");
    await expect.poll(async () => (await claude.call("quizmage_status")).text).toContain("Quizmage is open on the connected device");
    const list = await claude.call("list_quizzes");
    expect(list.isError, list.text).toBe(false);
    expect(list.text).toContain("Capitals");
    // The list of what the assistant did says that this one was made while the app was closed.
    await entry(again).click();
    await expect(sheet(again).locator("[data-agent-log] > li").filter({ hasText: "while closed" })).toContainText(["Made a quiz (while closed) · Capitals"]);
    await again.keyboard.press("Escape");
  });

  await test.step("a reload adds nothing twice — the relay's copy is gone — and the line is still there: it stays until Open, Remove or its close button", async () => {
    await again.reload();
    await expect(card(again, "Capitals")).toHaveCount(1);
    await expect(root(again).locator(".quiz-card")).toHaveCount(2);
    await expect(arrived(again).locator("p")).toHaveText(madeLine("Capitals"));
    await arrived(again).locator("[data-agent-arrived-close]").click();
    await expect(arrived(again)).toHaveCount(0);
    await again.reload();
    await expect(card(again, "Capitals")).toHaveCount(1);
    await expect(entry(again)).toBeVisible();
    await expect(arrived(again)).toHaveCount(0);
  });

  await test.step("a second quiz made while closed: Open shows it and the line goes", async () => {
    await closeApp(again, claude);
    expect((await claude.call("create_quiz", { quiz: { ...CAPITALS, name: "Flags" } })).isError).toBe(false);
    const third = await openAgain(context);
    await expect(arrived(third)).toHaveCount(1);
    await expect(arrived(third).locator("p")).toHaveText(madeLine("Flags"));
    await arrived(third).getByRole("button", { name: "Open" }).click();
    await expect(root(third).locator('[data-screen="quiz"]')).toBeVisible();
    await expect(root(third)).toContainText("Flags");
    await expect(arrived(third)).toHaveCount(0);
  });
  expect(violations).toEqual([]);
});

test("Disconnect next to one assistant deletes the quiz it left waiting: the other assistant's quiz is added, that one never is", async ({ page, context }) => {
  // Both quizzes are handed over when the app opens, one after the other in the order they were made. The first one's
  // flag is held back here, so it is still waiting for its picture — and the second one behind it — when the person
  // disconnects the first assistant.
  const open = { "access-control-allow-origin": "*" };
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let asked = 0;
  await context.route("https://flagcdn.com/en/codes.json", (route) => route.fulfill({ json: { jp: "Japan" }, headers: open }));
  await context.route("https://flagcdn.com/w1280/**", async (route) => {
    asked += 1;
    await held;
    await route.fulfill({ body: readFileSync(PICTURES.landscape), contentType: "image/jpeg", headers: open });
  });
  const first = (assistant = await connected(page));
  const SECOND_HOST = "localhost:53683";
  await row(page).getByRole("button", { name: "Add another assistant" }).click();
  await expect(row(page).locator("[data-agent-code]")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const second = await signIn((await row(page).locator("[data-agent-code]").textContent()) ?? "", { callback: `http://${SECOND_HOST}/callback`, name: "Second e2e assistant" });
  try {
    await question(page).getByRole("button", { name: "Let it in" }).click();
    await expect(row(page).locator("[data-agent-link]")).toHaveCount(2);
    await closeApp(page, first);

    // Closed: each assistant makes one quiz; the first one's names a picture.
    const byFirst = await first.call("create_quiz", { quiz: { ...CAPITALS, name: "By the first" } });
    expect(byFirst.isError, byFirst.text).toBe(false);
    const bySecond = await second.call("create_quiz", { quiz: { name: "By the second", language: "en", rounds: [{ name: "One", questions: [{ q: "2 + 2?", a: "4" }] }] } });
    expect(bySecond.isError, bySecond.text).toBe(false);
    expect((await second.call("quizmage_status")).text).toContain("2 new quizzes");

    const again = await openAgain(context);
    await expect.poll(() => asked).toBeGreaterThan(0); // the first quiz is at its picture; nothing is added yet
    expect((await stored(again)).map((file) => file.quiz.name)).toEqual(["Pub night"]);
    await entry(again).click();
    await expect(row(again).locator("[data-agent-link]")).toHaveCount(2);
    await row(again).locator("[data-agent-link]").filter({ hasText: host }).getByRole("button", { name: `Disconnect ${host}` }).click();
    await expect(row(again).locator("[data-agent-link]")).toHaveCount(1);
    await expect(row(again).locator("[data-agent-link]")).toContainText(SECOND_HOST);
    await expect.poll(() => first.status()).toBe(401);
    await again.keyboard.press("Escape");
    release();

    await test.step("only the second assistant's quiz is added, and the line names that assistant", async () => {
      await expect(card(again, "By the second")).toBeVisible();
      await expect(arrived(again)).toHaveCount(1);
      await expect(arrived(again).locator("p")).toHaveText(`${SECOND_HOST} made a quiz while Quizmage was closed: By the second`);
      expect((await stored(again)).map((file) => file.quiz.name).sort()).toEqual(["By the second", "Pub night"]);
    });

    await test.step("the relay deleted the first one's copy: a new visit is handed nothing, and nothing waits", async () => {
      await again.reload();
      await expect(card(again, "By the second")).toHaveCount(1);
      await expect(entry(again)).toBeVisible();
      await expect.poll(async () => (await second.call("quizmage_status")).text).toContain("Quizmage is open on the connected device");
      expect((await second.call("quizmage_status")).text).not.toMatch(/new quiz/);
      expect((await stored(again)).map((file) => file.quiz.name).sort()).toEqual(["By the second", "Pub night"]);
      await expect(card(again, "By the first")).toHaveCount(0);
    });
  } finally {
    release();
    await second.close().catch(() => undefined);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  test("a quiz made while the page was gone is added when Quizmage is opened; Remove deletes it and Undo brings it back", async ({ page, context }) => {
    const claude = (assistant = await connected(page));
    await closeApp(page, claude);
    const made = await claude.call("create_quiz", { quiz: { name: "Rivers", language: "en", rounds: [{ name: "Europe", questions: [{ q: "Which river flows through Vienna?", a: "The Danube" }] }] } });
    expect(made.isError, made.text).toBe(false);

    const again = await openAgain(context);
    await expect(card(again, "Rivers")).toBeVisible();
    await expect(arrived(again).locator("p")).toHaveText(madeLine("Rivers"));
    // The line fits the phone: nothing of it is wider than the screen.
    const box = await arrived(again).boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 360).toBe(true);

    await arrived(again).getByRole("button", { name: "Remove" }).click();
    await expect(card(again, "Rivers")).toHaveCount(0);
    await expect(arrived(again)).toHaveCount(0);
    await undoToast(again).click();
    await expect(card(again, "Rivers")).toBeVisible();
    expect((await stored(again)).map((file) => file.quiz.name).sort()).toEqual(["Pub night", "Rivers"]);
  });
});

// The inbox's review of 2026-12-23 (S2) and the line that hid its own words in Bulgarian.
test.describe("on a phone, in each language", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  for (const [lang, folder] of [["en", ""], ["bg", "bg/"], ["de", "de/"]] as const) {
    test(`${lang}: the mark in the header and the line about a waiting sign-in fit the screen, and the question about a sign-in fits the screen and passes axe`, async ({ page }) => {
      await page.goto(`./${folder}#/quiz?agent=on`);
      await expect(entry(page)).toBeVisible();
      await entry(page).click();
      await row(page).locator('[data-agent-remote-button="toggle"]').click();
      await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
      const code = (await row(page).locator("[data-agent-code]").textContent()) ?? "";
      const claude = (assistant = await signIn(code));
      await expect(question(page)).toBeVisible();
      await settled(page);
      // What a yes gives is said before the yes, also for a closed Quizmage (S2), and the whole question is on the screen.
      await expect(question(page)).toContainText(CLOSED_TOO[lang]);
      const asked = await question(page).boundingBox();
      expect(asked && asked.x >= 0 && asked.y >= 0 && asked.x + asked.width <= 360 && asked.y + asked.height <= 640, JSON.stringify(asked)).toBe(true);
      for (const button of await question(page).getByRole("button").all()) await expect(button).toBeInViewport({ ratio: 1 });
      expect((await new AxeBuilder({ page }).include("dialog[data-agent-ask-dialog][open]").analyze()).violations).toEqual([]);
      await question(page).screenshot({ path: test.info().outputPath(`ask-${lang}-360x640.png`) });
      // Closed without an answer: right under the header a line says that a sign-in waits, with the button that asks again.
      await page.keyboard.press("Escape");
      await expect(question(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toBeHidden();
      await settled(page);
      const answer = banner(page).locator("[data-agent-answer]");
      const [said, reply] = [await banner(page).getByRole("status").boundingBox(), await answer.boundingBox()];
      if (!said || !reply) throw new Error("the line has no box");
      expect(said.x >= 0 && said.x + said.width <= reply.x && reply.x + reply.width <= 360 && reply.height >= 44, JSON.stringify({ said, reply })).toBe(true);
      expect(await banner(page).getByRole("status").evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`asking-${lang}-360x640.png`) });
      await answer.click();
      await expect(question(page)).toBeVisible();
      await question(page).locator('[data-agent-ask="allow"]').click();
      await expect(banner(page)).toHaveAttribute("data-agent-banner", "connected");
      await settled(page);
      // The mark alone: inside the screen, a target of 44 px, its words its name; the header scrolls nowhere.
      const mark = await entry(page).boundingBox();
      if (!mark) throw new Error("the mark has no box");
      expect(mark.x >= 0 && mark.x + mark.width <= 360 && Math.min(mark.width, mark.height) >= 44, JSON.stringify(mark)).toBe(true);
      await expect(entry(page)).toHaveAccessibleName({ en: "Assistant connected", bg: "Свързан асистент", de: "Assistent verbunden" }[lang]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // The toast about the new assistant lies over the page for a few seconds: the picture is taken without it.
      await expect(page.locator("[data-toasts] > *")).toHaveCount(0, { timeout: 15_000 });
      await page.screenshot({ path: test.info().outputPath(`mark-${lang}-360x640.png`) });
      expect((await claude.call("quizmage_status")).isError).toBe(false);
    });
  }
});
