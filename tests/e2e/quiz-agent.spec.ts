import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { app } from "../../app.config.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { PICTURES, pubNight, root, screen, stage, stored, toastWith, undoToast } from "./support/quiz-ux.ts";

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

const entry = (page: Page): Locator => root(page).locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const banner = (page: Page): Locator => root(page).locator("[data-agent-banner]");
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
    await expect(root(page).locator("[data-play-quiz]")).toBeVisible();
    await root(page).locator("[data-play-quiz]").click();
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
  });
});

test.describe("the switch on", () => {
  test("the creator's own menu has the line; its sheet says what this is, that nothing is connected and that both ways come later", async ({ page }) => {
    await openWithAgent(page);
    await expect(entry(page)).toHaveText("Connect an assistant (Beta)");
    // Never in the app's menu or on Home.
    await expect(page.locator("[data-agent-open]")).toHaveCount(1);
    await entry(page).click();
    await expect(sheet(page).getByRole("heading", { name: "Connect an assistant" })).toBeFocused();
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
    await expect(sheet(page).locator("[data-agent-door]")).toHaveCount(2);
    await expect(sheet(page).locator('[data-agent-door="browser"]')).toContainText("In this browser (WebMCP)");
    await expect(sheet(page).locator('[data-agent-door="remote"]')).toContainText("Claude, ChatGPT and others (MCP)");
    for (const door of await sheet(page).locator("[data-agent-door]").all()) await expect(door).toContainText("Coming in a later version");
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

  test("a session: the banner says an assistant is connected; Disconnect ends it and its calls", async ({ page }) => {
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

    // The banner's own Disconnect, on another screen; a call that was on its way changes nothing.
    await start(page);
    await root(page).locator(".quiz-card-open").first().click();
    await expect(banner(page)).toBeVisible();
    await banner(page).locator("[data-agent-disconnect]").click();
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
    await expect(root(page).locator(".quiz-round-card")).toHaveCount(1);

    const added = await run(page, "add_round", { quizId, round: { name: "Asia", questions: [{ q: "The capital of Japan?", a: "Tokyo" }] } });
    expect(added.ok, added.text).toBe(true);
    await expect(root(page).locator(".quiz-round-card")).toHaveCount(2);
    await expect(root(page).locator(".quiz-round-card").nth(1)).toContainText("Asia");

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
    await page.goBack();
    await page.goBack();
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

  test("remove_item for a round: the app asks for the assistant; No keeps the round, Yes deletes it and offers Undo", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    await root(page).locator(".quiz-card-open").first().click();
    await expect(root(page).locator(".quiz-round-card")).toHaveCount(2);

    const refused = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    await expect(confirmSheet(page)).toContainText("The assistant wants to delete the round “Music”");
    await confirmSheet(page).locator("button[value=cancel]").click();
    expect((await refused).ok).toBe(false);
    await expect(root(page).locator(".quiz-round-card")).toHaveCount(2);
    expect((await pub(page)).rounds).toHaveLength(2);

    const agreed = run(page, "remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    await expect(confirmSheet(page)).toContainText("The assistant wants to delete the round “Music”");
    await confirmSheet(page).locator("button[value=ok]").click();
    const result = await agreed;
    expect(result.ok, result.text).toBe(true);
    await expect(root(page).locator(".quiz-round-card")).toHaveCount(1);
    await expect(undoToast(page)).toBeVisible();
    await expect.poll(async () => (await pub(page)).rounds.length).toBe(1);

    await page.reload();
    await expect(root(page).locator(".quiz-round-card")).toHaveCount(1);
    await page.goBack();
    await entry(page).click();
    await expect(sheet(page).locator("[data-agent-log-empty]")).toBeVisible(); // a reload ends the session and its list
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
    // The same element, still focused, the text as typed; the banner says the screen waits.
    await expect(screen(page, "editor").locator("[data-prompt][data-same-field]")).toBeFocused();
    await expect(banner(page).locator("[data-agent-waiting]")).toBeVisible();
    await page.keyboard.type("d");
    await expect(prompt).toHaveValue("Which river flows through Paris? Half a word");
    // The assistant may not take the person to another screen while they type.
    expect((await run(page, "open_in_app", { quizId: "ux-quiz", questionId: "q2" })).ok).toBe(false);
    await expect(prompt).toBeFocused();
    // A change to the very question being typed in is refused: nothing typed is lost.
    await page.keyboard.type("!");
    const clash = run(page, "update_question", { quizId: "ux-quiz", questionId: "q1", q: "The tool's words" });
    await page.keyboard.type("!");
    await clash;
    await expect(prompt).toHaveValue(/^Which river flows through Paris\? Half a word!!$|^The tool's words$/);

    // Both are stored: what the person typed and what the tool changed.
    await prompt.blur();
    await expect(banner(page).locator("[data-agent-waiting]")).toBeHidden();
    await expect.poll(async () => (await pub(page)).rounds[0]?.questions.map((question) => question.prompt).slice(0, 2)).toEqual([await prompt.inputValue(), "Who designed the first pyramid?"]);
    await page.reload();
    await expect(screen(page, "editor").locator("[data-prompt]")).toHaveValue(/Half a word|The tool's words/);
  });

  test("a game is never touched: a change to the quiz being played is refused, nothing is asked, and the stage stays", async ({ page }) => {
    await openWithAgent(page);
    await start(page);
    await root(page).locator(".quiz-card-open").first().click();
    await root(page).locator("[data-play-quiz]").click();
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

test.describe("the sheet and the banner", () => {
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
        const result = await new AxeBuilder({ page }).include('[data-miniapp="quiz"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => `${name}: ${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
      };
      await check(`library with the banner, ${theme}`);
      await entry(page).click();
      await expect(logLines(page)).toHaveCount(2);
      await check(`the sheet with a session, ${theme}`);
      // Every target is at least 44 px.
      for (const target of await root(page).locator("[data-agent-banner] button, dialog[data-agent-sheet] button:visible").all()) {
        const box = await target.boundingBox();
        expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      }
    });
  }
});
