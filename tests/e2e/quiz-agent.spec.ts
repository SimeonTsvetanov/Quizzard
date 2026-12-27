import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { app } from "../../app.config.ts";
import { precacheUrls } from "../../scripts/precache.ts";
import { precachedAgentFiles } from "../../scripts/precache-agent.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { PICTURES, pubNight, root, screen, stage, stored, toastWith, undoToast } from "./support/quiz-ux.ts";
import { backToLibrary, isDesk, roundCards, tool } from "./support/quiz-desk.ts";

// "Connect an assistant" in the Quiz creator (docs/agents/PLAN.md AG-02, AG-03): behind its beta switch
// (`#/quiz?agent=on`), an assistant's tool calls change the person's quizzes through the app itself. There is no door
// for a real assistant yet (WebMCP: AG-04, the relay: AG-07), so the calls come through the door only the e2e build
// has (`window.quizzardE2eAgent`, agent/agent.ts) — the session API a door will use. Every change must be on the
// screen at once, still there after a reload, and in the sheet's list of what the assistant did; a person typing
// keeps their field; a game is never touched; and with the switch off nothing of this is on the page or fetched.

/** One answer of a tool. */
interface Result {
  readonly ok: boolean;
  readonly text: string;
  readonly data?: unknown;
}

/** Marks only the assistant's code has: its sheet, and a tool of the catalogue. */
const AGENT_CODE = ["data-agent-sheet", "open_in_app"];
/** The relay of the e2e build (app/build/e2e-agents.ts). */
const RELAY = "localhost:8789";

const entry = (page: Page): Locator => page.locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const banner = (page: Page): Locator => page.locator("[data-agent-banner]");
const logLines = (page: Page): Locator => sheet(page).locator("[data-agent-log] > li");
const confirmSheet = (page: Page): Locator => page.locator("dialog.alert[open]");

/** Opens the creator with the switch on, "Pub night" in the library, and waits for the menu's line. */
async function openWithAgent(page: Page, path = "./#/quiz?agent=on"): Promise<void> {
  await page.goto(path);
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  const picture = readFileSync(PICTURES.landscape).toString("base64");
  await putInLibrary(page, [pubNight()], [{ quizId: "ux-quiz", id: "m-land", mime: "image/jpeg", base64: picture }]);
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  await expect(entry(page)).toBeVisible();
}

/** "Disconnect", one press away: the mark in the header opens the window that has it. */
async function disconnect(page: Page): Promise<void> {
  await entry(page).click();
  await sheet(page).locator("[data-agent-disconnect]").click();
  await page.keyboard.press("Escape");
}

/** Starts the session through the test door. */
const start = (page: Page): Promise<void> => page.evaluate(() => { (globalThis as unknown as { quizzardE2eAgent: { start(): void } }).quizzardE2eAgent.start(); });

/** Calls a tool through the test door; the call is on its way when this returns only if it is not awaited. */
const run = (page: Page, name: string, input: object): Promise<Result> =>
  page.evaluate(([tool, value]) => (globalThis as unknown as { quizzardE2eAgent: { run(name: string, input: unknown): Promise<Result> } }).quizzardE2eAgent.run(tool, value), [name, input] as const);

/** Commons answers for "File:Paris.jpg" with a real picture, as in the "Make a quiz with AI" specs. */
async function fakeCommons(page: Page): Promise<void> {
  const open = { "access-control-allow-origin": "*" };
  await page.route("https://commons.wikimedia.org/w/api.php**", (route) => route.fulfill({ headers: open, json: { query: { pages: [{ title: "File:Paris.jpg", imageinfo: [{ mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/x/paris.jpg", extmetadata: { Artist: { value: "Jane Doe" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] }] } } }));
  await page.route("https://thumb.wikimedia.org/**", (route) => route.fulfill({ body: readFileSync(PICTURES.landscape), contentType: "image/jpeg", headers: open }));
}

/** The ids of the files the creator's database holds, of every quiz. */
const storedFiles = (page: Page): Promise<string[]> =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const request = indexedDB.open("quizzard-quiz");
        request.onsuccess = () => {
          const keys = request.result.transaction("media").objectStore("media").getAllKeys();
          keys.onsuccess = () => {
            request.result.close();
            resolve(keys.result.map((key) => JSON.stringify(key)).map((key) => /"([^"]*)"\]$/.exec(key)?.[1] ?? key));
          };
        };
      }),
  );

/** The stored "Pub night". */
async function pub(page: Page): Promise<Awaited<ReturnType<typeof stored>>[number]["quiz"]> {
  const found = (await stored(page)).find((file) => file.quiz.id === "ux-quiz");
  if (!found) throw new Error("Pub night is not stored");
  return found.quiz;
}

test.describe("the switch off", () => {
  test("shows nothing of it and fetches none of its code — in the library, a quiz and a game", async ({ page }) => {
    const found: string[] = [];
    const reads: Promise<void>[] = [];
    // Fence 2 for the relay (AG-07; the e2e build's is http://localhost:8789): no request to it and no socket at all.
    const relay: string[] = [];
    const sockets: string[] = [];
    page.on("request", (request) => { if (request.url().includes(RELAY)) relay.push(request.url()); });
    page.on("websocket", (socket) => { sockets.push(socket.url()); });
    page.on("response", (response) => {
      if (!/\.m?js(\?|$)/.test(response.url())) return;
      if (response.url().includes("miniapp-quiz-agent")) found.push(response.url());
      reads.push(response.text().then((text) => { if (AGENT_CODE.some((mark) => text.includes(mark))) found.push(response.url()); }, () => undefined));
    });
    // On once, then off: the switch is kept on the device, and off must take it away again.
    await openWithAgent(page);
    await page.goto("about:blank");
    found.length = 0;
    await page.goto("./#/quiz?agent=off");
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
    await page.goto("about:blank");
    found.length = 0;
    reads.length = 0;

    await page.goto("./#/quiz");
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
    await root(page).locator(".quiz-card-open").first().click();
    await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
    await tool(page).locator("[data-play-quiz]").click();
    await expect(stage(page)).toBeVisible();
    await expect(entry(page)).toHaveCount(0);
    // And in the library again, where the line would be.
    await page.goto("about:blank");
    await page.goto("./#/quiz");
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
    await expect(entry(page)).toHaveCount(0);
    await expect(banner(page)).toHaveCount(0);
    expect(await page.evaluate(() => "quizzardE2eAgent" in globalThis)).toBe(false);
    expect(await page.evaluate((key) => localStorage.getItem(key), "quizzard-quiz:v1:agent.switch")).toBeNull();
    await Promise.all(reads);
    expect(found).toEqual([]);
    // Nothing went to the relay: not with the switch on and no door open, and not with it off.
    expect(relay).toEqual([]);
    expect(sockets).toEqual([]);
    expect(await page.evaluate((key) => localStorage.getItem(key), "quizzard-quiz:v1:agent.remote")).toBeNull();
  });
});

test("the service worker keeps none of the assistant's code: its chunk and stylesheet are not in the precache list", async ({ request }) => {
  const urls = precacheUrls(await (await request.get("./service-worker.js")).text());
  expect(urls.length).toBeGreaterThan(0);
  const texts = new Map(await Promise.all(urls.filter((url) => /\.(?:js|css)$/.test(url)).map(async (url) => [url, await (await request.get(`./${url}`)).text()] as const)));
  expect(precachedAgentFiles(urls, (url) => texts.get(url) ?? "")).toEqual([]);
  expect(urls.filter((url) => /agent/i.test(url))).toEqual([]);
});

test.describe("the switch on", () => {
  test("without a network a mark in the header says it needs a connection, the creator works, and the assistant's mark comes when the network is back", async ({ page }) => {
    await openWithAgent(page);
    // The chunk is not kept by the service worker: offline, its request fails.
    await page.route("**/assets/miniapp-quiz-agent-*.js", (route) => route.abort("internetdisconnected"));
    await page.reload();
    const offline = page.locator("[data-agent-offline]");
    await expect(offline).toHaveAccessibleName("Connect an assistant (Beta) needs an internet connection.");
    await offline.click();
    await expect(toastWith(page, "Connect an assistant (Beta) needs an internet connection.")).toBeVisible();
    await expect(entry(page)).toHaveCount(0);
    await root(page).locator(".quiz-card-open").first().click();
    await expect(roundCards(page)).toHaveCount(2);
    await page.goBack();
    await expect(page.locator("[data-agent-offline]")).toBeVisible();
    await page.unroute("**/assets/miniapp-quiz-agent-*.js");
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
    await expect(entry(page)).toBeVisible();
    await expect(page.locator("[data-agent-offline]")).toHaveCount(0);
  });

  test("the header has “Connect an assistant” on the creator's screens only; its sheet says what this is, that nothing is connected, and names both ways", async ({ page }) => {
    await openWithAgent(page);
    await expect(entry(page)).toHaveText("Connect an assistant (Beta)");
    // One place, in the header; never in the app's menu or on Home.
    await expect(page.getByRole("banner").locator("[data-agent-open]")).toHaveCount(1);
    await expect(page.locator("[data-agent-open]")).toHaveCount(1);
    await entry(page).click();
    await expect(sheet(page).getByRole("heading", { name: "Connect an assistant" })).toBeFocused();
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
    await expect(sheet(page).locator("[data-agent-door]")).toHaveCount(2);
    await expect(sheet(page).locator('[data-agent-door="browser"]')).toContainText("In this browser (WebMCP)");
    await expect(sheet(page).locator('[data-agent-door="remote"]')).toContainText("Claude, ChatGPT and others (MCP)");
    // Both ways are built (AG-04, AG-07): the browser's says what it can do in this browser, the other one waits for "Connect".
    await expect(sheet(page).locator('[data-agent-door="browser"]')).not.toContainText("Coming in a later version");
    await expect(sheet(page).locator('[data-agent-door="remote"]')).not.toContainText("Coming in a later version");
    await expect(sheet(page).locator('[data-agent-door="remote"] [data-agent-remote]')).toHaveAttribute("data-agent-remote", "off");
    await expect(sheet(page).locator('[data-agent-door="remote"]')).toContainText("An assistant outside this browser, such as Claude or ChatGPT");
    await expect(sheet(page).locator('[data-agent-door="remote"]').getByRole("button")).toHaveText(["Connect"]);
    await expect(sheet(page).locator("[data-agent-disconnect]")).toBeHidden();
    await expect(sheet(page).locator("[data-agent-log-empty]")).toBeVisible();
    await expect(banner(page)).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    // Kept on this device: the address needs the flag only once.
    await page.goto("about:blank");
    await page.goto("./#/quiz");
    await expect(entry(page)).toBeVisible();
  });

  test("a session: the mark in the header says that an assistant is connected, on every screen; Disconnect in its window ends it and its calls", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toContainText("An assistant is connected");
    await entry(page).click();
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("An assistant is connected.");
    await sheet(page).locator("[data-agent-disconnect]").click();
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
    await expect(sheet(page).getByRole("heading", { name: "Connect an assistant" })).toBeFocused();
    await expect(banner(page)).toBeHidden();
    await page.keyboard.press("Escape");

    // The same from another screen; a call that was on its way changes nothing.
    await start(page);
    await root(page).locator(".quiz-card-open").first().click();
    await expect(banner(page)).toBeVisible();
    await disconnect(page);
    await expect(banner(page)).toBeHidden();
    await expect(toastWith(page, "The assistant is disconnected")).toBeVisible();
  });

  test("create_quiz, add_round, update_question with a picture, open_in_app: on the screen at once, kept after a reload, and in the list", async ({ page }) => {
    await fakeCommons(page);
    await openWithAgent(page);
    await start(page);

    const made = await run(page, "create_quiz", { quiz: { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }, { q: "The capital of Italy?", a: "Rome" }] }] } });
    expect(made.ok, made.text).toBe(true);
    const { quizId } = made.data as { quizId: string };
    await expect(root(page).locator(".quiz-card")).toHaveCount(2);
    await expect(root(page).locator(".quiz-card").filter({ hasText: "Capitals" })).toBeVisible();

    const opened = await run(page, "open_in_app", { quizId });
    expect(opened.ok, opened.text).toBe(true);
    await expect(roundCards(page)).toHaveCount(1);

    const added = await run(page, "add_round", { quizId, round: { name: "Asia", questions: [{ q: "The capital of Japan?", a: "Tokyo" }] } });
    expect(added.ok, added.text).toBe(true);
    await expect(roundCards(page)).toHaveCount(2);
    await expect(roundCards(page).nth(1)).toContainText("Asia");

    const outline = await run(page, "get_round", { quizId, roundId: (await stored(page)).find((file) => file.quiz.id === quizId)?.quiz.rounds[0]?.id });
    expect(outline.ok, outline.text).toBe(true);
    const questionId = (await stored(page)).find((file) => file.quiz.id === quizId)?.quiz.rounds[0]?.questions[0]?.id ?? "";
    const changed = await run(page, "update_question", { quizId, questionId, q: "Which city is this?", picture: "File:Paris.jpg" });
    expect(changed.ok, changed.text).toBe(true);
    const shown = await run(page, "open_in_app", { quizId, questionId });
    expect(shown.ok, shown.text).toBe(true);
    await expect(screen(page, "editor").locator("[data-prompt]")).toHaveValue("Which city is this?");
    await expect(screen(page, "editor").locator("img").first()).toBeVisible();

    // The list of what the assistant did, newest first; nothing of the quiz but its name.
    await backToLibrary(page);
    await expect(entry(page)).toBeVisible();
    await entry(page).click();
    await expect(logLines(page)).toHaveCount(6);
    await expect(logLines(page).first()).toContainText("Showed something on your screen");
    await expect(logLines(page).first()).toContainText("Capitals");
    await expect(logLines(page).last()).toContainText("Made a quiz");
    await expect(sheet(page)).not.toContainText("Paris");
    await page.keyboard.press("Escape");

    await page.reload();
    await expect(root(page).locator(".quiz-card")).toHaveCount(2);
    const kept = (await stored(page)).find((file) => file.quiz.id === quizId)?.quiz;
    expect(kept?.rounds.map((round) => round.name)).toEqual(["Europe", "Asia"]);
    expect(kept?.rounds[0]?.questions[0]).toMatchObject({ prompt: "Which city is this?", kind: "picture" });
    expect(kept?.rounds[0]?.questions[0]?.media?.id).toBeTruthy();
  });

  test("remove_item for a round: the app asks for the assistant; No keeps the round and is not asked about again, Yes deletes another and offers Undo", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    await root(page).locator(".quiz-card-open").first().click();
    await expect(roundCards(page)).toHaveCount(2);

    const refused = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    await expect(confirmSheet(page)).toContainText("The assistant wants to delete the round “Music”");
    await confirmSheet(page).locator("button[value=cancel]").click();
    expect((await refused).ok).toBe(false);
    await expect(roundCards(page)).toHaveCount(2);
    expect((await pub(page)).rounds).toHaveLength(2);

    // The person said no: the same round is not asked about a second time while this assistant is connected (SPEC R1).
    const again = await run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    expect(again.ok).toBe(false);
    expect(again.text).toContain("the person said no");
    await expect(confirmSheet(page)).toHaveCount(0);
    expect((await pub(page)).rounds).toHaveLength(2);

    const agreed = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r1" });
    await expect(confirmSheet(page)).toContainText("The assistant wants to delete the round “History”");
    await confirmSheet(page).locator("button[value=ok]").click();
    const result = await agreed;
    expect(result.ok, result.text).toBe(true);
    await expect(roundCards(page)).toHaveCount(1);
    await expect(undoToast(page)).toBeVisible();
    await expect.poll(async () => (await pub(page)).rounds.map((round) => round.id)).toEqual(["r2"]);

    await page.reload();
    await expect(roundCards(page)).toHaveCount(1);
    await page.goBack();
    await entry(page).click();
    await expect(sheet(page).locator("[data-agent-log-empty]")).toBeVisible(); // a reload ends the session and its list
  });

  test("the question about a delete has a third, quiet way out: Disconnect the assistant — nothing is deleted and the session ends", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    const asked = run(page, "remove_item", { quizId: "ux-quiz", what: "quiz" });
    const waiting = run(page, "update_quiz", { quizId: "ux-quiz", name: "Changed after the end" });
    const other = confirmSheet(page).locator("button[value=other]");
    await expect(other).toHaveText("Disconnect the assistant");
    // The question fades in: its contrast is measured once it stands, as a person reads it. Measured mid-fade the grey
    // text over the white sheet read as 4.35:1 (#78787d, the half-shown colour) — only when the machine was busy
    // enough for the check to land inside the fade, which is why the test failed with the whole file and passed alone.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))));
    expect((await new AxeBuilder({ page }).include("dialog.alert[open]").analyze()).violations).toEqual([]);
    await other.click();
    await expect(confirmSheet(page)).toHaveCount(0);
    for (const answer of [await asked, await waiting]) {
      expect(answer.ok).toBe(false);
      expect(answer.text).toContain("disconnected the assistant");
    }
    await expect(banner(page)).toBeHidden();
    await expect(toastWith(page, "The assistant is disconnected")).toBeVisible();
    expect((await pub(page)).name).toBe("Pub night");
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  });

  test("the session ending closes the question it had open, and the waiting call is answered", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    const asked = run(page, "remove_item", { quizId: "ux-quiz", what: "quiz" });
    await expect(confirmSheet(page)).toBeVisible();
    await page.evaluate(() => { (globalThis as unknown as { quizzardE2eAgent: { stop(): void } }).quizzardE2eAgent.stop(); });
    await expect(confirmSheet(page)).toHaveCount(0);
    const answer = await asked;
    expect(answer.ok).toBe(false);
    expect(answer.text).toContain("disconnected the assistant");
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  });

  test("a question removed from a quiz that is not open offers the Undo a tap would; Undo puts it back", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    const removed = await run(page, "remove_item", { quizId: "ux-quiz", what: "question", id: "q2" });
    expect(removed.ok, removed.text).toBe(true);
    await expect.poll(async () => (await pub(page)).rounds[0]?.questions.map((question) => question.id)).toEqual(["q1", "q3"]);
    await expect(root(page).locator("#quiz-library-title")).toBeVisible();
    await undoToast(page).click();
    await expect.poll(async () => (await pub(page)).rounds[0]?.questions.map((question) => question.id)).toEqual(["q1", "q2", "q3"]);
  });

  test("the list says how each call ended: done, not allowed by the person", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    const refused = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    await confirmSheet(page).locator("button[value=cancel]").click();
    await refused;
    await run(page, "update_round", { quizId: "ux-quiz", roundId: "r2", name: "Songs" });
    await entry(page).click();
    await expect(logLines(page)).toHaveCount(2);
    await expect(logLines(page).nth(0)).toHaveAttribute("data-agent-log-line", "done");
    await expect(logLines(page).nth(1)).toHaveAttribute("data-agent-log-line", "declined");
    await expect(logLines(page).nth(1)).toContainText("Pub night");
  });

  test("a person typing in a field keeps the field, the cursor and the text while a tool changes the same quiz", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    expect((await run(page, "open_in_app", { quizId: "ux-quiz", questionId: "q1" })).ok).toBe(true);
    const prompt = screen(page, "editor").locator("[data-prompt]");
    await prompt.click();
    await prompt.press("End");
    await page.keyboard.type(" Half a wor");
    await page.evaluate(() => { document.querySelector("[data-prompt]")?.setAttribute("data-same-field", ""); });

    const renamed = await run(page, "update_question", { quizId: "ux-quiz", questionId: "q2", q: "Who designed the first pyramid?" });
    expect(renamed.ok, renamed.text).toBe(true);
    // The same element, still focused, the text as typed; the header says the screen waits.
    await expect(screen(page, "editor").locator("[data-prompt][data-same-field]")).toBeFocused();
    // The phone's steps draw the whole screen, so they wait and say so; the workspace shows the other question's change at once.
    if (isDesk(page)) await expect(root(page).locator('[data-focus="question:q2"]')).toContainText("Who designed the first pyramid?");
    else await expect(banner(page).locator("[data-agent-waiting]")).toBeVisible();
    await page.keyboard.type("d");
    await expect(prompt).toHaveValue("Which river flows through Paris? Half a word");
    // The assistant may not take the person to another screen while they type.
    expect((await run(page, "open_in_app", { quizId: "ux-quiz", questionId: "q2" })).ok).toBe(false);
    await expect(prompt).toBeFocused();
    // A change to the very question being typed in is refused: nothing typed is lost.
    await page.keyboard.type("!");
    const clash = await run(page, "update_question", { quizId: "ux-quiz", questionId: "q1", q: "The tool's words" });
    expect(clash.ok).toBe(false);
    // And when the person types between the tool's reading of the quiz and its writing: the tool has read the quiz
    // and waits for its picture (the answer of Commons is held here), a key is pressed, then the picture comes.
    let letPictureCome: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { letPictureCome = resolve; });
    let isAsked: () => void = () => undefined;
    const asked = new Promise<void>((resolve) => { isAsked = resolve; });
    const open = { "access-control-allow-origin": "*" };
    await page.route("https://commons.wikimedia.org/w/api.php**", async (route) => {
      isAsked();
      await held;
      await route.fulfill({ headers: open, json: { query: { pages: [{ title: "File:Paris.jpg", imageinfo: [{ mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/paris.jpg", thumbwidth: 640, thumbheight: 360, size: 15624, extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" } } }] }] } } });
    });
    await page.route("https://thumb.wikimedia.org/**", (route) => route.fulfill({ body: readFileSync(PICTURES.landscape), contentType: "image/jpeg", headers: open }));
    const between = run(page, "update_question", { quizId: "ux-quiz", questionId: "q1", q: "The tool's words", picture: "File:Paris.jpg" });
    await asked;
    await page.keyboard.type("!");
    letPictureCome();
    const late = await between;
    expect(late.ok, late.text).toBe(false);
    await expect(prompt).toBeFocused();
    await expect(prompt).toHaveValue("Which river flows through Paris? Half a word!!");

    // Both are stored: what the person typed and what the tool changed; the refused picture is not kept.
    await prompt.blur();
    await expect(banner(page).locator("[data-agent-waiting]")).toBeHidden();
    await expect.poll(async () => (await pub(page)).rounds[0]?.questions.map((question) => question.prompt).slice(0, 2)).toEqual(["Which river flows through Paris? Half a word!!", "Who designed the first pyramid?"]);
    expect(await storedFiles(page)).toEqual(["m-land"]);
    await page.reload();
    await expect(screen(page, "editor").locator("[data-prompt]")).toHaveValue("Which river flows through Paris? Half a word!!");
  });

  test("a game is never touched: a change to the quiz being played is refused, nothing is asked, and the stage stays", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    await root(page).locator(".quiz-card-open").first().click();
    await tool(page).locator("[data-play-quiz]").click();
    await expect(stage(page)).toBeVisible();
    await page.evaluate(() => { document.querySelector('.qp-stage[data-stage="live"]')?.setAttribute("data-same-stage", ""); });

    const changed = await run(page, "update_quiz", { quizId: "ux-quiz", name: "Changed during the game" });
    expect(changed.ok).toBe(false);
    expect((await run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" })).ok).toBe(false);
    expect((await run(page, "open_in_app", { quizId: "ux-quiz", roundId: "r1" })).ok).toBe(false);
    await expect(confirmSheet(page)).toHaveCount(0);
    await expect(page.locator('.qp-stage[data-stage="live"][data-same-stage]')).toBeVisible();
    expect((await pub(page)).name).toBe("Pub night");
    expect((await pub(page)).rounds).toHaveLength(2);
    // Reading is allowed while a game is on.
    expect((await run(page, "get_quiz", { quizId: "ux-quiz" })).ok).toBe(true);
  });
});

test.describe("the sheet and the mark in the header", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`have no serious accessibility problem (${theme})`, async ({ page }) => {
      await page.addInitScript(({ key, value }) => { localStorage.setItem(key, JSON.stringify(value)); }, { key: `${app.id}:v1:theme`, value: theme });
      await openWithAgent(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await start(page);
      await run(page, "update_round", { quizId: "ux-quiz", roundId: "r2", name: "Songs" });
      const refused = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
      await confirmSheet(page).locator("button[value=cancel]").click();
      await refused;
      const check = async (name: string): Promise<void> => {
        await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
        const result = await new AxeBuilder({ page }).include('[data-miniapp="quiz"]').include("[data-agent-mark]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => `${name}: ${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
      };
      await check(`library with the mark, ${theme}`);
      await entry(page).click();
      await expect(logLines(page)).toHaveCount(2);
      await check(`the sheet with a session, ${theme}`);
      // Every target is at least 44 px.
      for (const target of await page.locator("[data-agent-mark] button:visible, dialog[data-agent-sheet] button:visible").all()) {
        const box = await target.boundingBox();
        expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      }
    });
  }
});

// Door A (docs/agents/PLAN.md AG-04): the browser's own assistant gets the tools through WebMCP. The runner's Chromium
// has no `document.modelContext`, so a stand-in of today's shape is put on the page before the app starts: it keeps
// what the app registers, drops a tool when its signal is aborted, and lets the test call a tool as an assistant would.
test.describe("the browser's own assistant (WebMCP)", () => {
  /** What the stand-in for the browser tells the test. */
  interface FakeBrowser {
    names(): string[];
    annotations(name: string): unknown;
    call(name: string, input: unknown): Promise<unknown>;
  }

  const door = (page: Page): Locator => sheet(page).locator('[data-agent-door="browser"]');
  const toggle = (page: Page): Locator => door(page).locator("[data-agent-browser-toggle]");
  const registered = (page: Page): Promise<string[]> => page.evaluate(() => (globalThis as unknown as { fakeWebMcp: FakeBrowser }).fakeWebMcp.names());
  const call = (page: Page, name: string, input: object): Promise<unknown> =>
    page.evaluate(([tool, value]) => (globalThis as unknown as { fakeWebMcp: FakeBrowser }).fakeWebMcp.call(tool, value), [name, input] as const);

  /** Puts `document.modelContext` on every page this test opens, as Chrome has it: `registerTool(tool, { signal })` answers with a Promise. */
  async function withBrowserApi(page: Page): Promise<void> {
    await page.addInitScript(() => {
      interface Given { readonly name: string; readonly annotations: unknown; execute(input: unknown, options: { signal: AbortSignal }): Promise<unknown> }
      const tools = new Map<string, Given>();
      Object.defineProperty(document, "modelContext", {
        configurable: true,
        value: {
          registerTool: (tool: Given, options: { signal: AbortSignal }): Promise<void> => new Promise((resolve, reject) => {
            if (options.signal.aborted || tools.has(tool.name)) {
              reject(new DOMException("not registered", "InvalidStateError"));
              return;
            }
            tools.set(tool.name, tool);
            options.signal.addEventListener("abort", () => { tools.delete(tool.name); }, { once: true });
            resolve();
          }),
        },
      });
      const fake: FakeBrowser = {
        names: () => [...tools.keys()],
        annotations: (name) => tools.get(name)?.annotations,
        call: (name, input) => tools.get(name)?.execute(input, { signal: new AbortController().signal }) ?? Promise.reject(new Error(`no tool ${name}`)),
      };
      Object.defineProperty(globalThis, "fakeWebMcp", { configurable: true, value: fake });
    });
  }

  test("turned on in the sheet, the browser holds every tool; create_quiz through it makes a quiz; Stop takes the tools back", async ({ page }) => {
    await withBrowserApi(page);
    await openWithAgent(page);
    expect(await registered(page)).toEqual([]);
    await entry(page).click();
    await expect(door(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "off");
    await expect(toggle(page)).toHaveText("Let the assistant in");
    await expect(door(page)).not.toContainText("Coming in a later version");

    await toggle(page).click();
    await expect(door(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "on");
    await expect(toggle(page)).toHaveText("Stop");
    await expect(toggle(page)).toBeFocused();
    // The page knows that the browser took the tools, not whether its assistant is there: it does not say "connected".
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("This browser's assistant can use Quizmage's tools.");
    await expect(banner(page).locator("strong")).toHaveText("This browser's assistant can use Quizmage's tools");
    const names = await registered(page);
    expect(names).toHaveLength(16);
    expect(names).toEqual(expect.arrayContaining(["get_guide", "create_quiz", "remove_item", "open_in_app"]));
    expect(await page.evaluate(() => (globalThis as unknown as { fakeWebMcp: FakeBrowser }).fakeWebMcp.annotations("remove_item"))).toEqual({ readOnlyHint: false, consequentialHint: true, untrustedContentHint: false });
    expect(await page.evaluate(() => (globalThis as unknown as { fakeWebMcp: FakeBrowser }).fakeWebMcp.annotations("get_round"))).toEqual({ readOnlyHint: true, consequentialHint: false, untrustedContentHint: true });
    // Every target of the row is at least 44 px, and the sheet has no serious accessibility problem with the door on.
    const box = await toggle(page).boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    const axe = await new AxeBuilder({ page }).include('[data-miniapp="quiz"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => violation.id)).toEqual([]);
    await page.keyboard.press("Escape");

    // The assistant's call: the answer is text it can read, and the quiz is in the library at once.
    const answer = await call(page, "create_quiz", { quiz: { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }] }] } });
    expect(typeof answer).toBe("string");
    expect(answer).toMatch(/^The quiz was made.*\n\{.*"quizId"/s);
    await expect(root(page).locator(".quiz-card")).toHaveCount(2);
    await expect(root(page).locator(".quiz-card").filter({ hasText: "Capitals" })).toBeVisible();
    expect((await stored(page)).map((file) => file.quiz.name).sort()).toEqual(["Capitals", "Pub night"]);
    // A tool that cannot do its work answers with why; it does not throw.
    expect(await call(page, "update_quiz", { quizId: "no such quiz", name: "X" })).toMatch(/no such quiz/);

    await entry(page).click();
    await expect(logLines(page)).toHaveCount(2);
    await expect(logLines(page).last()).toContainText("Made a quiz");
    await toggle(page).click();
    await expect(door(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "off");
    await expect(toggle(page)).toHaveText("Let the assistant in");
    await expect(toggle(page)).toBeFocused();
    expect(await registered(page)).toEqual([]);
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
    await expect(banner(page)).toBeHidden();
    expect(await page.evaluate((key) => localStorage.getItem(key), "quizzard-quiz:v1:agent.browser")).toBeNull();
  });

  test("the device remembers the door: a reload registers the tools again without a tap; Disconnect forgets it", async ({ page }) => {
    await withBrowserApi(page);
    await openWithAgent(page);
    await entry(page).click();
    await toggle(page).click();
    await expect(toggle(page)).toHaveText("Stop");
    expect(await page.evaluate((key) => localStorage.getItem(key), "quizzard-quiz:v1:agent.browser")).toBe("true");

    await page.reload();
    await expect(banner(page)).toBeVisible();
    await expect.poll(async () => (await registered(page)).length).toBe(16);
    await entry(page).click();
    await expect(door(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "on");
    await page.keyboard.press("Escape");

    // "Disconnect" ends this door too, and the next visit starts with nothing connected.
    await disconnect(page);
    await expect(banner(page)).toBeHidden();
    expect(await registered(page)).toEqual([]);
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await entry(page).click();
    await expect(door(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "off");
    expect(await registered(page)).toEqual([]);
    await expect(banner(page)).toBeHidden();
  });

  test("with the beta switch off nothing is registered, even on a device that remembered the door", async ({ page }) => {
    await withBrowserApi(page);
    await openWithAgent(page);
    await entry(page).click();
    await toggle(page).click();
    await expect(toggle(page)).toHaveText("Stop");
    await page.goto("about:blank");
    await page.goto("./#/quiz?agent=off");
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
    await expect(entry(page)).toHaveCount(0);
    expect(await registered(page)).toEqual([]);
    expect(await page.evaluate((key) => localStorage.getItem(key), "quizzard-quiz:v1:agent.browser")).toBeNull();
    // On again: the door is off until the person turns it on.
    await page.goto("about:blank");
    await page.goto("./#/quiz?agent=on");
    await expect(entry(page)).toBeVisible();
    await expect(banner(page)).toBeHidden();
    expect(await registered(page)).toEqual([]);
  });

  test("a browser without the API gets one honest line and no button", async ({ page }) => {
    await openWithAgent(page);
    expect(await page.evaluate(() => "modelContext" in document)).toBe(false);
    await entry(page).click();
    await expect(door(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "absent");
    await expect(door(page)).toContainText("This browser cannot give tools to its assistant yet. Opera can today; Chrome and Edge are still testing it.");
    await expect(door(page).locator("button")).toHaveCount(0);
    await expect(banner(page)).toBeHidden();
  });
});

test.describe("the list of what the assistant did", () => {
  test("a call that was not done reads as what was asked, never as something that happened", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    const refused = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    await confirmSheet(page).locator("button[value=cancel]").click();
    await refused;
    await run(page, "update_quiz", { quizId: "no such quiz", name: "X" });
    await run(page, "update_round", { quizId: "ux-quiz", roundId: "r2", name: "Songs" });
    await entry(page).click();
    await expect(logLines(page)).toHaveCount(3);
    await expect(logLines(page).nth(0)).toContainText("Changed a round");
    await expect(logLines(page).nth(0)).toContainText("Done");
    await expect(logLines(page).nth(1)).toContainText("Change a quiz's settings");
    await expect(logLines(page).nth(1)).toContainText("Not done");
    await expect(logLines(page).nth(2)).toContainText("Remove an item");
    await expect(logLines(page).nth(2)).toContainText("Not done: you said no");
    await expect(sheet(page)).not.toContainText("Removed something");
    await expect(sheet(page)).not.toContainText("Changed a quiz's settings");
  });
});
