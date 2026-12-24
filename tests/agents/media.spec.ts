import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { TEN_SECONDS, fakeSounds } from "../e2e/support/commons.ts";
import { watchCsp } from "../e2e/support/csp.ts";
import { putInLibrary } from "../e2e/support/quiz-db.ts";
import { pubNight, root, screen, stored } from "../e2e/support/quiz-ux.ts";
import { type Assistant, signIn } from "./support/assistant.ts";

// Audio and video end to end (docs/agents/media PLAN MD-09): the real app, the real relay in wrangler's local workerd and
// a test assistant with the official MCP client. A quiz made while Quizmage is closed arrives with its wanted files, its
// free clips come in by themselves and the library's line says how many files are left for the person. And fence 4: no
// byte of a file leaves the device — a marked clip goes through everything an assistant can do with it, and neither a
// frame of the page's socket, nor a request of the page, nor an answer of a tool holds the mark.
test.use({ serviceWorkers: "block" });

const entry = (page: Page): Locator => root(page).locator("[data-agent-open]");
const row = (page: Page): Locator => root(page).locator('dialog[data-agent-sheet] [data-agent-door="remote"]');
const arrived = (page: Page): Locator => root(page).locator("[data-agent-arrived]");

/** The creator with the switch on and "Pub night" in the library, and an assistant let in through the relay. */
async function connected(page: Page): Promise<Assistant> {
  await page.goto("./#/quiz?agent=on");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [pubNight()]);
  await page.reload();
  await entry(page).click();
  await row(page).getByRole("button", { name: "Connect", exact: true }).click();
  await expect(row(page).locator("[data-agent-code]")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const assistant = await signIn((await row(page).locator("[data-agent-code]").textContent()) ?? "");
  await page.locator("dialog[data-agent-ask-dialog][open]").getByRole("button", { name: "Let it in" }).click();
  await expect(row(page).locator("[data-agent-link]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  return assistant;
}

/** The creator opened again on the same device, in a new tab. */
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

const ask = (q: string, audio: object): object => ({ q, a: "That one", audio });

test("a quiz made while Quizmage was closed arrives with its wanted files: two free clips come in, the line says 3 files to add", async ({ page, context }) => {
  const commons = await fakeSounds(context, ["File:A.ogg", "File:B.ogg"], { isHeld: true });
  const claude = (assistant = await connected(page));
  await page.close();
  await expect.poll(async () => (await claude.call("quizmage_status")).text).toContain("Quizmage is not open on the connected device");
  const made = await claude.call("create_quiz", { quiz: { name: "Sounds", language: "en", rounds: [{ name: "Listen", questions: [
    ask("Which anthem is this?", { want: "The anthem", free: "File:A.ogg", from: 2, to: 5 }),
    ask("Which song is this?", { want: "Bohemian Rhapsody, the opera part", name: "Bohemian Rhapsody", from: 185, to: 215 }),
    ask("Which bird is this?", { want: "A nightingale", free: "File:B.ogg" }),
    { q: "Which film is this?", a: "Casablanca", video: { want: "The airport scene" } },
    ask("Whose voice is this?", { want: "A speech by the mayor" }),
  ] }] } });
  expect(made.isError, made.text).toBe(false);

  const again = await openAgain(context);
  const violations = await watchCsp(again);
  await expect(arrived(again).locator("p")).toContainText("made a quiz while Quizmage was closed: Sounds · 3 files to add");
  const clips = async (): Promise<boolean[] | undefined> => (await stored(again)).find((file) => file.quiz.name === "Sounds")?.quiz.rounds[0]?.questions.map((one) => one.media !== undefined);
  expect(await clips()).toEqual([false, false, false, false, false]);
  commons.release();
  await expect.poll(clips).toEqual([true, false, true, false, false]);
  expect(commons.asked).toEqual(["File:A.ogg", "File:B.ogg"]);
  await expect(arrived(again).locator("p")).toContainText("· 3 files to add");
  await arrived(again).getByRole("button", { name: "Open" }).click();
  await expect(root(again).locator("[data-wanted-text]")).toHaveText("Add the 3 files this quiz is waiting for");
  expect(violations).toEqual([]);
});

const MARK = "QUIZMAGE-FENCE-4-MARK-7f3a9c";

/** The ten seconds with the mark in its title tag, which a cut keeps, and once more after the sound. */
function markedClip(): Buffer {
  const text = Buffer.concat([Buffer.from([0]), Buffer.from(MARK, "latin1")]);
  const size = (value: number): number[] => [(value >> 21) & 0x7f, (value >> 14) & 0x7f, (value >> 7) & 0x7f, value & 0x7f];
  const frame = Buffer.concat([Buffer.from("TIT2"), Buffer.from([0, 0, 0, text.length, 0, 0]), text]);
  const tag = Buffer.concat([Buffer.from("ID3"), Buffer.from([3, 0, 0, ...size(frame.length)]), frame]);
  const old = TEN_SECONDS.subarray(0, 3).toString("latin1") === "ID3" ? 10 + [6, 7, 8, 9].reduce((sum, at) => sum * 128 + (TEN_SECONDS[at] ?? 0), 0) : 0;
  return Buffer.concat([tag, TEN_SECONDS.subarray(old), Buffer.from(MARK, "latin1")]);
}

/** The mark as it would look in a text: itself, in hex, and in base64 wherever it starts. */
const MARKS = [MARK, Buffer.from(MARK).toString("hex"), ...[0, 1, 2].map((shift) => Buffer.concat([Buffer.alloc(shift), Buffer.from(MARK)]).toString("base64").slice(4, -4))];
const holdsMark = (value: string | Buffer | null): boolean => value !== null && MARKS.some((mark) => value.includes(mark));

/** How many files on the device hold the mark: the test's own proof that it is there to be found. */
const markedFiles = (page: Page): Promise<number> =>
  page.evaluate((mark) => new Promise<number>((resolve) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const all = request.result.transaction("media").objectStore("media").getAll();
      all.onsuccess = () => {
        request.result.close();
        const files = all.result as { blob?: Blob; bytes?: ArrayBuffer }[];
        void Promise.all(files.map(async ({ blob, bytes }) => new TextDecoder("latin1").decode(blob ? await blob.arrayBuffer() : bytes))).then((texts) => { resolve(texts.filter((text) => text.includes(mark)).length); });
      };
    };
  }), MARK);

test("fence 4: a marked clip goes into a slot, is read, cut and taken off through an assistant, and the mark never leaves the device", async ({ page }) => {
  const frames: (string | Buffer)[] = [];
  const bodies: (string | Buffer | null)[] = [];
  page.on("websocket", (socket) => { socket.on("framesent", ({ payload }) => { frames.push(payload); }); });
  page.on("request", (request) => { bodies.push(request.url(), request.postDataBuffer()); });
  const claude = (assistant = await connected(page));
  const answers: string[] = [];
  const call = async (name: string, input: object): Promise<{ readonly text: string; readonly data: Readonly<Record<string, unknown>> | undefined }> => {
    const answer = await claude.call(name, input as Readonly<Record<string, unknown>>);
    expect(answer.isError, `${name}: ${answer.text}`).toBe(false);
    answers.push(JSON.stringify(answer));
    return answer;
  };

  const made = await call("create_quiz", { quiz: { name: "Marked", language: "en", rounds: [{ name: "Listen", questions: [ask("Which song is this?", { want: "Any song" })] }] } });
  const quizId = String(made.data?.["quizId"]);
  const kept = (await stored(page)).find((file) => file.quiz.id === quizId)?.quiz.rounds[0];
  const spot = { quizId, questionId: kept?.questions[0]?.id ?? "" };
  await root(page).locator(".quiz-card").filter({ hasText: "Marked" }).locator(".quiz-card-open").click();
  await expect(screen(page, "quiz")).toBeVisible();
  await root(page).locator("[data-wanted-add]").click();
  const chooser = page.waitForEvent("filechooser");
  await root(page).locator('dialog[data-wanted-sheet] [data-act="pick"]').click();
  await (await chooser).setFiles({ name: "Song.mp3", mimeType: "audio/mpeg", buffer: markedClip() });
  await expect(root(page).locator("dialog[data-wanted-sheet] [data-wanted-file]")).toContainText("Song.mp3");
  await page.keyboard.press("Escape");
  await expect.poll(() => markedFiles(page)).toBe(1);

  expect((await call("get_round", { quizId, roundId: kept?.id })).text).toContain("Song.mp3");
  expect((await call("set_media", { ...spot, from: 2, to: 5 })).text).toContain("The clip is now 0:03 long");
  // The cut keeps the clip's own title, so the new file holds the mark as well.
  await expect.poll(() => markedFiles(page)).toBe(2);
  for (const [name, input] of [["get_round", { quizId, roundId: kept?.id }], ["get_quiz", { quizId }], ["check_quiz", { quizId }], ["list_quizzes", {}], ["open_in_app", spot], ["set_media", { ...spot, remove: true }]] as const) await call(name, input);
  await expect(entry(page).or(root(page).locator("[data-agent-banner]")).first()).toBeAttached();

  expect(frames.length).toBeGreaterThan(answers.length); // the answers went over this socket
  expect(frames.some((frame) => frame.includes("Song.mp3"))).toBe(true); // and this is what is searched
  expect(frames.filter(holdsMark)).toEqual([]);
  expect(answers.filter(holdsMark)).toEqual([]);
  expect(bodies.filter(holdsMark)).toEqual([]);
  expect(holdsMark(markedClip())).toBe(true);
  expect(holdsMark(markedClip().toString("base64"))).toBe(true);
});
