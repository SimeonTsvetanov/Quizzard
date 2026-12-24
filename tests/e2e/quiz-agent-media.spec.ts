import { expect, test, type Locator, type Page } from "@playwright/test";
import { TEN_SECONDS, fakeSounds } from "./support/commons.ts";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe, chooseCards, root, screen, stored, toastWith, undoToast, view } from "./support/quiz-ux.ts";

// Audio and video through an assistant (docs/agents/media SPEC §5–7, PLAN MD-08 and MD-09): `set_media` cuts the clip on
// the screen and Undo restores it; free clips named in a quiz come in one after another by themselves — with the
// assistant's switch off too, for they are the quiz's own — and never over a game. The calls come through the e2e build's
// test door, as in quiz-agent.spec.ts; Wikimedia is answered by the test. The rules are unit tested
// (miniapps/quiz/packages/miniapp/test/agent-media, wanted-queue, wanted-line).
test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "the copy of packets was measured in Chromium only (docs/agents/STACK.md, Media); Safari is open");

const FACTS = "[data-media-facts]";
const line = (page: Page): Locator => root(page).locator("[data-wanted-line]");
const lineText = (page: Page): Locator => line(page).locator("[data-wanted-text]");
const work = (page: Page): Locator => line(page).locator("[data-wanted-work]");

/** One answer of a tool. */
interface Result {
  readonly ok: boolean;
  readonly text: string;
}

/** Calls a tool through the test door, with a session running. */
const run = (page: Page, name: string, input: object): Promise<Result> =>
  page.evaluate(([tool, value]) => {
    const door = (globalThis as unknown as { quizzardE2eAgent: { start(): void; run(name: string, input: unknown): Promise<Result> } }).quizzardE2eAgent;
    door.start();
    return door.run(tool, value);
  }, [name, input] as const);

const sound = (title: string): object => ({ type: "audio", what: `The sound ${title}`, from: 2, to: 5, free: { file: title } });

/** "Sounds": the first question plays the ten seconds of "Song.mp3"; the others wait for what is given. */
const soundsQuiz = (...wanted: readonly object[]): object => ({
  format: "quizzard-quiz", version: 1, media: [{ id: "song", type: "audio", mime: "audio/mpeg", name: "Song.mp3", bytes: TEN_SECONDS.length, seconds: 10 }],
  quiz: {
    id: "sounds", name: "Sounds", createdAt: "2026-12-24T10:00:00.000Z", updatedAt: "2026-12-24T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "Listen", defaults: { seconds: 30, points: { value: 1 }, questionKind: "audio", answerType: "open" },
      questions: [
        { id: "q1", kind: "audio", prompt: "Which song is this?", media: { id: "song" }, answer: { type: "open", text: "Imagine" } },
        ...wanted.map((file, index) => ({ id: `w${String(index + 1)}`, kind: "audio", prompt: `Which sound is number ${String(index + 1)}?`, wanted: file, answer: { type: "open", text: "That one" } })),
      ],
    }],
  },
});

/** The creator with "Sounds" in its library, the assistant's switch on or off. */
async function library(page: Page, isOn: boolean, ...wanted: readonly object[]): Promise<void> {
  await chooseCards(page.context());
  await page.goto(`./#/quiz?agent=${isOn ? "on" : "off"}`);
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [soundsQuiz(...wanted)], [{ quizId: "sounds", id: "song", mime: "audio/mpeg", base64: TEN_SECONDS.toString("base64") }]);
  await page.reload();
  if (isOn) await expect(root(page).locator("[data-agent-open]")).toBeVisible();
}

const openIt = async (page: Page): Promise<void> => {
  await root(page).locator(".quiz-card-open").first().click();
  await expect(screen(page, "quiz")).toBeVisible();
};

test("set_media cuts the clip on the screen, the toast says so and Undo restores it; the list names what was done", async ({ page }) => {
  const violations = await watchCsp(page);
  await library(page, true);
  await openIt(page);
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).locator('[data-focus="question:q1"]').click();
  await expect(root(page).locator(FACTS)).toContainText("0:10");

  const answer = await run(page, "set_media", { quizId: "sounds", questionId: "q1", from: 2, to: 5 });
  expect(answer.text).toMatch(/^The clip is now 0:03 long \(it was 0:10\)/);
  await expect(root(page).locator(FACTS)).toContainText("0:03");
  await expect(toastWith(page, "Your assistant cut this clip to 0:02–0:05")).toBeVisible();
  await undoToast(page).click();
  await expect(root(page).locator(FACTS)).toContainText("0:10");
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]?.questions[0]?.media?.id).toBe("song");

  // Back to the library in the same visit: a reload ends the session, and its list with it.
  // A phone shows the question on a screen of its own, so the library is one more step back there.
  await page.goBack();
  await expect(screen(page, "round")).toBeVisible();
  await page.goBack();
  await expect(screen(page, "quiz").or(screen(page, "library"))).toBeVisible();
  if (!(await screen(page, "library").isVisible())) await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  await root(page).locator("[data-agent-open]").click();
  await expect(root(page).locator("[data-agent-log] > li")).toContainText(["Cut a clip · Sounds"]);
  expect(violations).toEqual([]);
});

test("free clips named in a new quiz are fetched after the call was answered, into a quiz that is not open", async ({ page }) => {
  const commons = await fakeSounds(page, ["File:A.ogg", "File:B.ogg"], { isHeld: true });
  await library(page, true);
  const question = (audio: object): object => ({ q: "Which sound is this?", a: "That one", audio });
  const made = await run(page, "create_quiz", { quiz: { name: "Birds", language: "en", rounds: [{ name: "One", questions: [question({ want: "A bird", free: "File:A.ogg", to: 4 }), question({ want: "Another", free: "File:B.ogg" }), question({ want: "Queen" })] }] } });
  expect(made.ok, made.text).toBe(true);
  expect(made.text).toContain("Free clips being fetched: 2");
  const clips = async (): Promise<boolean[]> => (await stored(page)).find((file) => file.quiz.name === "Birds")?.quiz.rounds[0]?.questions.map((one) => one.media !== undefined) ?? [];
  expect(await clips()).toEqual([false, false, false]);
  commons.release();
  await expect.poll(clips).toEqual([true, true, false]);
  expect(commons.asked).toEqual(["File:A.ogg", "File:B.ogg"]);
});

test.describe("with the assistant's switch off, on a phone", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  test("an opened quiz fetches its free clips itself; the line says so quietly, then asks only for what is the person's", async ({ page }) => {
    const commons = await fakeSounds(page, ["File:A.ogg"], { isHeld: true });
    await library(page, false, sound("File:A.ogg"), sound("File:Gone.ogg"));
    await openIt(page);
    await expect(work(page)).toHaveText("Fetching 2 free clips…");
    await expect(lineText(page)).toBeHidden();
    await expect(line(page).getByRole("button", { name: "Add files" })).toBeVisible(); // nobody has to wait for a clip they have
    await axe(page, "the line while clips are fetched");
    commons.release();
    await expect(lineText(page)).toHaveText("Add the file this quiz is waiting for");
    await expect(work(page)).toBeEmpty();
    await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]?.questions.map((one) => one.media !== undefined)).toEqual([true, true, false]);
  });
});

test("a cut by an assistant can be taken back after its toast is gone, and after a reload: Restore in the assistant's list (review B1)", async ({ page }) => {
  await library(page, true);
  const mediaId = async (): Promise<string | undefined> => (await stored(page))[0]?.quiz.rounds[0]?.questions[0]?.media?.id;
  const answer = await run(page, "set_media", { quizId: "sounds", questionId: "q1", from: 2, to: 5 });
  expect(answer.text).toContain("The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
  await expect.poll(mediaId).not.toBe("song");

  // A reload ends the toast; the quiz's first opening sweeps the files nothing points at — not this one.
  await page.reload();
  await openIt(page);
  await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  await root(page).locator("[data-agent-open]").click();
  const restore = root(page).locator("[data-agent-restore]");
  await expect(restore).toHaveText("Restore");
  await axe(page, "the assistant's sheet with a change to take back");
  await restore.click();
  await expect.poll(mediaId).toBe("song");
  await expect(restore).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openIt(page);
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).locator('[data-focus="question:q1"]').click();
  await expect(root(page).locator(FACTS)).toContainText("0:10");
});

test("the changes kept for Restore go with their quiz when it is deleted — with the assistant's switch off again too — and come back with Undo (legal review of 0.80.0)", async ({ page }) => {
  await library(page, true);
  await run(page, "set_media", { quizId: "sounds", questionId: "q1", from: 2, to: 5 });
  /** How many changes the assistant's own database keeps; it is not opened when it is not there (that would make it). */
  const kept = (): Promise<number> => page.evaluate(async () => {
    if (!(await indexedDB.databases()).some((one) => one.name === "quizzard-quiz-agent")) return 0;
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("quizzard-quiz-agent");
      request.addEventListener("success", () => { resolve(request.result); });
      request.addEventListener("error", () => { reject(new Error("the database did not open")); });
    });
    try {
      const record = await new Promise<{ undos?: unknown[] } | undefined>((resolve, reject) => {
        const request = database.transaction("inbox").objectStore("inbox").get("undos") as IDBRequest<{ undos?: unknown[] } | undefined>;
        request.addEventListener("success", () => { resolve(request.result); });
        request.addEventListener("error", () => { reject(new Error("the record was not read")); });
      });
      return record?.undos?.length ?? 0;
    } finally {
      database.close();
    }
  });
  const mark = (): Promise<string | null> => page.evaluate(() => localStorage.getItem("quizzard-quiz:v1:agent.undos"));
  await expect.poll(kept).toBe(1);
  expect(await mark()).toBe("true");

  // The beta is turned off: the change stays for the person, and so does the note that there is one.
  await page.goto("./#/quiz?agent=off");
  await page.reload();
  await expect(screen(page, "library")).toBeVisible();
  await expect(root(page).locator("[data-agent-open]")).toHaveCount(0);
  expect(await kept()).toBe(1);
  await root(page).getByRole("button", { name: "Delete Sounds" }).click();
  await page.getByRole("button", { name: "Delete quiz" }).click();
  await expect(undoToast(page)).toBeVisible();
  await expect.poll(kept).toBe(0);
  expect(await mark()).toBeNull();
  await undoToast(page).click();
  await expect(root(page).locator(".quiz-card-open")).toHaveCount(1);
  await expect.poll(kept).toBe(1);
  expect(await mark()).toBe("true");
});

test("a quiz that came from a file downloads nothing until the person says so on its line (review B3)", async ({ page, browser }, testInfo) => {
  await fakeSounds(page, [], { isHeld: true });
  await library(page, false, sound("File:A.ogg"));
  await openIt(page);
  const download = page.waitForEvent("download");
  await root(page).locator("[data-quiz-more] summary").click();
  await root(page).locator("[data-save-file]").click();
  const path = testInfo.outputPath("Sounds.quizzard");
  await (await download).saveAs(path);

  // Another browser, with the assistant's switch off: nobody on this device asked for the clip.
  const context = await browser.newContext();
  await chooseCards(context);
  const commons = await fakeSounds(context, ["File:A.ogg"]);
  const other = await context.newPage();
  await other.goto("./#/quiz?agent=off");
  await root(other).locator("[data-open-file-input]").setInputFiles(path);
  await expect(root(other).locator("[data-quiz-name]")).toHaveValue("Sounds");
  const fetch = line(other).locator("[data-wanted-fetch]");
  await expect(work(other)).toHaveText("This quiz names 1 free clip on Wikimedia Commons. Nothing is downloaded until you say so.");
  await expect(fetch).toHaveText("Fetch the free clip");
  await axe(other, "the line that asks before it downloads");
  // …also after a reload.
  await other.reload();
  await expect(fetch).toBeVisible();
  expect(commons.asked).toEqual([]);
  await fetch.click();
  await expect.poll(async () => (await stored(other))[0]?.quiz.rounds[0]?.questions.map((one) => one.media !== undefined)).toEqual([true, true]);
  expect(commons.asked).toEqual(["File:A.ogg"]);
  await expect(fetch).toBeHidden();
  await context.close();
});

test("nothing is fetched and nothing changes while the quiz is played; after the game the clip comes in", async ({ page }) => {
  const commons = await fakeSounds(page, ["File:A.ogg"], { isHeld: true });
  await library(page, false, sound("File:A.ogg"), sound("File:B.ogg"));
  await openIt(page);
  await expect.poll(() => commons.asked).toEqual(["File:A.ogg"]);
  // The first clip is on its way when the game starts: it lands after the game, and the second is not asked for before.
  await root(page).locator("[data-play-quiz]").click();
  await page.locator("[data-unfinished-go]").click(); // "play it as it is": two sounds are missing
  await expect(view(page, "title")).toBeVisible();
  const answered = page.waitForResponse((response) => response.url().endsWith(".mp3"));
  commons.release();
  await answered;
  expect(commons.asked).toEqual(["File:A.ogg"]);
  expect((await stored(page))[0]?.quiz.rounds[0]?.questions[1]).not.toHaveProperty("media");
  await page.goBack();
  await expect(screen(page, "quiz")).toBeVisible();
  await expect.poll(async () => (await stored(page))[0]?.quiz.rounds[0]?.questions[1]?.media !== undefined).toBe(true);
});
