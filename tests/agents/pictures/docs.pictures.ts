import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, type Locator, type Page, expect, test } from "@playwright/test";
import { putInLibrary } from "../../e2e/support/quiz-db.ts";
import { pubNight, root, stored } from "../../e2e/support/quiz-ux.ts";
import { type Assistant, startSignIn } from "../support/assistant.ts";

// The pictures of docs/how-to/connect-an-assistant.md (`pnpm docs:images:agents`, after `pnpm build`): one real
// connection in English — the app in the browser, the relay in wrangler's local workerd and a test assistant on the
// official MCP client SDK — shot at the twelve moments the guide walks through, light and dark, 1280×800 at device
// scale 2. The test assistant registers as "Claude" with Claude's own callback address (docs/agents/STACK.md [C2]),
// so the pages show what a person who connects Claude reads; nothing is ever requested from claude.ai (the redirect
// to it is read here, not followed). Numbered marks are drawn where the guide's steps point at a control; the page's
// alt text and the list under it name each number. The times on the pictures are those of the run.

const OUT = fileURLToPath(new URL("../../../docs/images/connect-an-assistant/", import.meta.url));
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

/** Who the test assistant says it is: the name and callback of the assistant the guide's first steps are for. */
const IDENTITY = { callback: "https://claude.ai/api/mcp/auth_callback", name: "Claude" } as const;
const HOST = "claude.ai";
/** The connector's address as a reader types it; the run's relay is on localhost. */
const LIVE_ADDRESS = "https://agents.quizmage.com/mcp";

const entry = (page: Page): Locator => root(page).locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const banner = (page: Page): Locator => root(page).locator("[data-agent-banner]");
const row = (page: Page): Locator => sheet(page).locator('[data-agent-door="remote"]');
const question = (page: Page): Locator => page.locator("dialog[data-agent-ask-dialog][open]");
const confirmSheet = (page: Page): Locator => page.locator("dialog.alert[open]");

/**
 * A control to mark: at its top left corner, at its top right one (`end`) where a label stands above its left, or
 * wholly to its left, beside its first line (`before`), where the mark would otherwise cover the words it points at.
 */
type Marked = Locator | { readonly control: Locator; readonly end: true } | { readonly control: Locator; readonly before: true };

/** The space a mark set `before` a control takes: its width and a gap. */
const BEFORE_PX = 36;

/**
 * Draws a numbered mark at a top corner of each control, in the order given (1, 2, 3…). The marks stand in a layer
 * of their own in the browser's top layer (a popover), so they are also seen over an open dialog.
 */
async function mark(page: Page, controls: readonly Marked[]): Promise<void> {
  const spots: { x: number; y: number }[] = [];
  for (const one of controls) {
    const box = await ("control" in one ? one.control : one).first().boundingBox();
    if (box === null) throw new Error("A control to mark is not on the page.");
    if ("before" in one) spots.push({ x: box.x - BEFORE_PX + 14, y: box.y + Math.min(box.height, 32) / 2 });
    else spots.push({ x: "end" in one ? box.x + box.width : box.x, y: box.y });
  }
  await page.evaluate((list) => {
    const layer = document.createElement("div");
    layer.dataset["docsMarks"] = "";
    layer.setAttribute("popover", "manual");
    layer.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none";
    for (const [index, spot] of list.entries()) {
      const badge = document.createElement("div");
      badge.textContent = String(index + 1);
      const left = Math.min(innerWidth - 30, Math.max(2, spot.x - 14));
      badge.style.cssText = `position:fixed;left:${String(left)}px;top:${String(Math.max(2, spot.y - 14))}px;width:28px;height:28px;border-radius:50%;background:#c2410c;color:#fff;font:700 16px/28px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(0,0,0,.45)`;
      layer.append(badge);
    }
    document.body.append(layer);
    layer.showPopover();
  }, spots);
}

/** Writes one picture (with its marks), then takes the marks off again. The focus stays where the app put it. */
async function shoot(page: Page, name: string, theme: Theme): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}${name}-${theme}.png`, animations: "disabled", caret: "hide" });
  await page.evaluate(() => { for (const layer of document.querySelectorAll("[data-docs-marks]")) layer.remove(); });
}

/** The local relay's address in the row reads as the site's: a reader types what the picture shows. */
async function sayLiveAddress(page: Page): Promise<void> {
  await row(page).locator("[data-agent-address]").evaluate((element, address) => { element.textContent = address; }, LIVE_ADDRESS);
}

/** Hides the toasts for a picture they are no part of, or shows them again (on the element: the page's policy takes no style tag). */
async function showToasts(page: Page, isShown: boolean): Promise<void> {
  await page.evaluate((display) => { for (const toasts of document.querySelectorAll<HTMLElement>("[data-toasts]")) toasts.style.setProperty("display", display, display === "" ? "" : "important"); }, isShown ? "" : "none");
}

async function newPage(browser: Browser, theme: Theme): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce", locale: "en-GB" });
  return context.newPage();
}

/**
 * The person at the relay's own sign-in page, in a real page: the code is typed and "Connect" pressed. The page's
 * answer — the redirect back to the assistant — is read here and not followed, so nothing is requested from the
 * assistant's address.
 * @returns what the redirect carries
 */
async function typeCodeInPage(page: Page, authorizeUrl: URL, code: string, theme: Theme): Promise<URLSearchParams> {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto(authorizeUrl.href);
  await expect(page.locator(".host")).toHaveText(HOST);
  await page.getByLabel("Connection code").fill(code);
  await mark(page, [{ control: page.locator(".host"), before: true }, { control: page.getByLabel("Connection code"), end: true }, { control: page.getByRole("button", { name: "Connect", exact: true }), end: true }]);
  await shoot(page, "sign-in", theme);
  const seen: { back: URLSearchParams | null } = { back: null };
  await page.route((url) => url.pathname === authorizeUrl.pathname, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const answer = await route.fetch({ maxRedirects: 0 });
    const location = answer.headers()["location"];
    if (answer.status() !== 302 || location === undefined) throw new Error(`POST /authorize → ${String(answer.status())}`);
    seen.back = new URL(location).searchParams;
    return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Back at the assistant</title>" });
  });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect.poll(() => seen.back).not.toBeNull();
  if (seen.back === null) throw new Error("The sign-in page did not send the person back.");
  return seen.back;
}

/** Three questions that wait for a file: two songs of the person's own and a film scene. */
const WAITING_QUIZ = { name: "Songs and films", language: "en", rounds: [{ name: "Listen and watch", questions: [
  { q: "Which song is this?", a: "Bohemian Rhapsody", audio: { want: "Bohemian Rhapsody by Queen, the opera part", name: "Bohemian Rhapsody", from: 2, to: 8 } },
  { q: "Which song is this?", a: "Africa", audio: { want: "Africa by Toto, the chorus", name: "Africa", from: 100, to: 120 } },
  { q: "Which film is this?", a: "Casablanca", video: { want: "The last scene of Casablanca, at the airport", name: "Casablanca" } },
] }] };

/** Ten seconds of MP3 that stand for the person's song. */
const SONG = fileURLToPath(new URL("../../e2e/fixtures/quiz-media/ten-seconds.mp3", import.meta.url));

/** The files a quiz waits for: the line on its page, the sheet with one song in its place, and the way back from a change. */
async function shootFiles(page: Page, claude: Assistant, theme: Theme): Promise<void> {
  const made = await claude.call("create_quiz", { quiz: WAITING_QUIZ });
  expect(made.isError, made.text).toBe(false);
  await root(page).locator(".quiz-card").filter({ hasText: WAITING_QUIZ.name }).locator(".quiz-card-open").click();
  const add = root(page).locator("[data-wanted-add]");
  await expect(root(page).locator("[data-wanted-text]")).toHaveText("Add the 3 files this quiz is waiting for");
  await mark(page, [{ control: add, end: true }]);
  await shoot(page, "waiting", theme);

  await add.click();
  const files = root(page).locator("dialog[data-wanted-sheet]");
  const chooser = page.waitForEvent("filechooser");
  await files.locator("[data-wanted-all]").click();
  await (await chooser).setFiles({ name: "Bohemian Rhapsody.mp3", mimeType: "audio/mpeg", buffer: readFileSync(SONG) });
  const change = files.getByRole("button", { name: "Change the cut" });
  await expect(change).toBeVisible();
  await mark(page, [{ control: files.locator("[data-wanted-all]"), end: true }, { control: files.getByRole("button", { name: "Listen" }), end: true }, { control: files.getByRole("button", { name: "Take off" }), end: true }, { control: change, end: true }, { control: files.locator('[data-act="pick"]'), end: true }]);
  await shoot(page, "files", theme);
  await page.keyboard.press("Escape");
  await expect(files).toHaveCount(0);

  const kept = (await stored(page)).find((file) => file.quiz.name === WAITING_QUIZ.name)?.quiz;
  const spot = { quizId: kept?.id, questionId: kept?.rounds[0]?.questions[0]?.id };
  const cut = await claude.call("set_media", { ...spot, from: 1, to: 5 });
  expect(cut.isError, cut.text).toBe(false);
  await page.goBack();
  await entry(page).click();
  const restore = sheet(page).locator("[data-agent-restore]");
  await expect(restore).toHaveCount(1);
  await showToasts(page, false);
  await restore.scrollIntoViewIfNeeded();
  await mark(page, [{ control: sheet(page).locator("#quiz-agent-undos-title"), before: true }, { control: restore, end: true }]);
  await shoot(page, "restore", theme);
}

for (const theme of THEMES) {
  test(`docs/how-to/connect-an-assistant.md · ${theme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await newPage(browser, theme);
    let assistant: Assistant | null = null;
    try {
      // The switch on, and one quiz in the library.
      await page.goto("./#/quiz?agent=on");
      await expect(root(page).locator("#quiz-library-title")).toBeVisible();
      await putInLibrary(page, [pubNight()]);
      await page.reload();
      await expect(root(page).locator(".quiz-card")).toHaveCount(1);
      await expect(entry(page)).toBeVisible();
      await mark(page, [entry(page)]);
      await shoot(page, "menu", theme);

      // The sheet with its two ways.
      await entry(page).click();
      const connect = row(page).getByRole("button", { name: "Connect", exact: true });
      await expect(connect).toBeVisible();
      await mark(page, [sheet(page).locator('[data-agent-door="browser"]'), row(page), { control: connect, before: true }]);
      await shoot(page, "ways", theme);

      // "Connect": the address, the code, how long it is good for.
      await connect.click();
      const code = row(page).locator("[data-agent-code]");
      await expect(code).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      await sayLiveAddress(page);
      await mark(page, [{ control: row(page).locator("[data-agent-address]"), before: true }, { control: code, before: true }, { control: row(page).locator("[data-agent-code-time]"), before: true }]);
      await shoot(page, "code", theme);

      // The assistant's "Connect" opens the relay's sign-in page: the code is typed there.
      const started = await startSignIn(IDENTITY);
      const signInPage = await page.context().newPage();
      const back = await typeCodeInPage(signInPage, started.authorizeUrl, (await code.textContent()) ?? "", theme);
      await signInPage.close();
      assistant = await started.finish(back);
      const claude = assistant;

      // The app asks.
      await page.bringToFront();
      await expect(question(page)).toBeVisible();
      const allow = question(page).getByRole("button", { name: "Let it in" });
      await expect(allow).toBeEnabled();
      await mark(page, [question(page).locator("[data-agent-ask-host]"), question(page).locator("[data-agent-ask-name]"), question(page).getByRole("button", { name: "Refuse" }), { control: allow, end: true }]);
      await shoot(page, "ask", theme);
      await allow.click();
      await expect(row(page).locator("[data-agent-link]")).toContainText(HOST);

      // The assistant works: a new quiz is on the screen, under the line that says an assistant is connected.
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);
      expect((await claude.call("list_quizzes")).isError).toBe(false);
      const made = await claude.call("create_quiz", { quiz: { name: "Capitals of Europe", rounds: [{ name: "West", questions: [{ q: "What is the capital of France?", a: "Paris" }, { q: "What is the capital of Portugal?", a: "Lisbon" }] }] } });
      expect(made.isError, made.text).toBe(false);
      const card = root(page).locator(".quiz-card").filter({ hasText: "Capitals of Europe" });
      await expect(card).toBeVisible();
      expect((await claude.call("update_question", { quizId: "ux-quiz", questionId: "q2", q: "Who designed the first pyramid?" })).isError).toBe(false);
      await mark(page, [banner(page), { control: banner(page).locator("[data-agent-disconnect]"), end: true }, card]);
      await shoot(page, "working", theme);

      // Deleting a round asks the person.
      const removing = claude.call("remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
      await expect(confirmSheet(page)).toContainText("The assistant wants to delete the round “Music”");
      await shoot(page, "delete", theme);
      await confirmSheet(page).locator("button[value=ok]").click();
      expect((await removing).isError).toBe(false);

      // The sheet afterwards: who is connected, and what it did.
      await entry(page).click();
      const linked = row(page).locator("[data-agent-link]");
      await expect(linked).toHaveCount(1);
      await expect(sheet(page).locator("[data-agent-log] > li")).toHaveCount(5);
      // The toast of the deleted round is not part of this picture.
      await showToasts(page, false);
      // Scrolled just so far that all four controls are in the window: a mark on one scrolled away points at nothing.
      await row(page).getByRole("button", { name: "Add another assistant" }).evaluate((button) => { button.scrollIntoView({ block: "end" }); });
      await expect(sheet(page).locator(".quiz-agent-status [data-agent-disconnect]")).toBeInViewport({ ratio: 1 });
      await mark(page, [linked, { control: linked.getByRole("button"), end: true }, row(page).getByRole("button", { name: "Add another assistant" }), { control: sheet(page).locator(".quiz-agent-status [data-agent-disconnect]"), end: true }]);
      await shoot(page, "connected", theme);
      const log = sheet(page).locator("[data-agent-log]");
      await log.locator("li").last().scrollIntoViewIfNeeded();
      await mark(page, [{ control: sheet(page).locator("#quiz-agent-log-title"), before: true }]);
      await shoot(page, "log", theme);
      await showToasts(page, true);
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);

      await shootFiles(page, claude, theme);

      // The relay forgets the run's device.
      await sheet(page).locator(".quiz-agent-status [data-agent-disconnect]").click();
      await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
    } finally {
      await assistant?.close().catch(() => undefined);
      await page.context().close();
    }
  });
}
