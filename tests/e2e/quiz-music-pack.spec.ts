import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { putInLibrary, storedMediaSizes } from "./support/quiz-db.ts";
import { control, root, stage, stored, toastWith, undoToast } from "./support/quiz-ux.ts";
import { closeQuestion, closeQuizTool, isDesk, openQuizTool, pressExport, tool } from "./support/quiz-desk.ts";

// Quizmage's own music (DECISIONS 2026-12-02): "Use Quizmage's music" fills every question without music from the
// site's own `music/v1/` — only the songs the quiz needs, with progress — and adds nothing when the connection
// fails half-way; Undo and "Remove the music" take the songs off; the editor shows each song's credit; the exported
// file carries the songs; the stage plays one under a question. The plan and the download checks are unit tested
// (miniapps/quiz/packages/core/test/music-pack.test.ts, miniapps/quiz/packages/miniapp/test/pack.test.ts).

const MP3 = readFileSync(new URL("./fixtures/quiz-media/clip.mp3", import.meta.url));
const open = (id: string, prompt: string, extra: object = {}): object => ({ id, kind: "text", prompt, answer: { type: "open", text: "Yes" }, ...extra });
const defaults = (seconds: number): object => ({ seconds, points: { value: 1 }, questionKind: "text", answerType: "open" });

/** Two rounds: History (three text questions, 30 s, and an audio one) and Thinking (two text questions, 90 s). */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [{ id: "m-mp3", type: "audio", mime: "audio/mpeg", name: "clip.mp3", bytes: MP3.length, seconds: 2 }],
  quiz: {
    id: "pack-quiz", name: "Pack night", createdAt: "2026-12-02T10:00:00.000Z", updatedAt: "2026-12-02T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [
      { id: "r1", kind: "standard", name: "History", defaults: defaults(30), questions: [open("q1", "One?"), open("q2", "Two?"), open("q3", "Three?"), { id: "q4", kind: "audio", prompt: "Which note?", media: { id: "m-mp3" }, answer: { type: "open", text: "A" } }] },
      { id: "r2", kind: "standard", name: "Thinking", defaults: defaults(90), questions: [open("q5", "Five?"), open("q6", "Six?")] },
    ],
  },
};

interface StoredFile {
  readonly media: readonly { readonly id: string; readonly type: string; readonly credit?: string; readonly seconds?: number }[];
  readonly quiz: { readonly settings: { readonly music?: boolean }; readonly rounds: readonly { readonly questions: readonly { readonly id: string; readonly music?: { readonly id: string } }[] }[] };
}

/** The music of every question in play order (`null` = none). */
async function music(page: Page): Promise<(string | null)[]> {
  const [file] = (await stored(page)) as unknown as StoredFile[];
  return (file?.quiz.rounds ?? []).flatMap((round) => round.questions.map((question) => question.music?.id ?? null));
}

/** The credit of every question's song in play order (`null` = no music): which song each question has, whatever its file's id. */
async function credits(page: Page): Promise<(string | null)[]> {
  const [file] = (await stored(page)) as unknown as StoredFile[];
  const byId = new Map((file?.media ?? []).map((entry) => [entry.id, entry.credit ?? ""]));
  return (file?.quiz.rounds ?? []).flatMap((round) => round.questions.map((question) => (question.music ? (byId.get(question.music.id) ?? "") : null)));
}

/** Opens the quiz's music tools: the fold "Quiz file, printing and music", or the window "Music" of the workspace. */
const unfold = (page: Page): Promise<void> => openQuizTool(page, "music");

/** Opens the quiz (as {@link QUIZ}, or changed) and, unless told not to, unfolds its tools. */
async function openTools(page: Page, quiz: object = QUIZ, isUnfolded = true): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz], [{ quizId: "pack-quiz", id: "m-mp3", mime: "audio/mpeg", base64: MP3.toString("base64") }]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
  if (!isUnfolded) return;
  await unfold(page);
  await expect(root(page).locator("[data-music-pack-row]")).toContainText("Free music (CC0)");
}

test("Quizmage's music: a connection lost half-way adds nothing and says so", async ({ page }) => {
  await openTools(page);
  let songs = 0;
  await page.route("**/music/v1/*.m4a", async (route) => {
    songs += 1;
    if (songs > 1) await route.abort("internetdisconnected");
    else await route.continue();
  });
  await root(page).locator("[data-music-pack]").click();
  await expect(toastWith(page, "Quizmage's music needs the internet once. Connect and try again — nothing was added.")).toBeVisible();
  expect(songs).toBe(2);
  expect(await music(page)).toEqual([null, null, null, null, null, null]);
  expect(await storedMediaSizes(page)).toHaveLength(1);
  // The progress line is gone and its focus went back to the button, which can be pressed again.
  await expect(root(page).locator("[data-music-pack-status]")).toBeHidden();
  await expect(root(page).locator("[data-music-pack]")).toBeFocused();
  await expect(root(page).locator("[data-music-pack]")).toBeEnabled();
});

for (const scheme of ["light", "dark"] as const) {
  test(`the music tools have no serious accessibility problem, their hints readable on the panel's fill (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openTools(page);
    const result = await new AxeBuilder({ page }).include(isDesk(page) ? "[data-quiz-window]" : "[data-quiz-more]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => `${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}

test("Quizmage's music from the list of questions without music: the tools open with the progress and Cancel; Cancel adds nothing and gives the focus to the button", async ({ page }) => {
  const asking = { ...QUIZ, quiz: { ...QUIZ.quiz, settings: { teams: 2, music: true } } };
  await openTools(page, asking, false);
  // Each song waits long enough for Cancel to be pressed while it downloads.
  await page.route("**/music/v1/*.m4a", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => undefined);
  });
  if (isDesk(page)) await unfold(page); // the count stands beside "Music" in the bar's "⋯"; its window has the list
  await root(page).locator("[data-quiz-no-music]").click();
  await page.locator("[data-music-missing-pack]").click();
  if (!isDesk(page)) await expect(root(page).locator("[data-quiz-more]")).toHaveAttribute("open", "");
  const status = root(page).locator("[data-music-pack-status]");
  await expect(status).toContainText(/Downloading music 1 of 5…/);
  await expect(status).toBeInViewport();
  // A second run cannot start beside it.
  await expect(root(page).locator("[data-music-pack]")).toBeDisabled();
  await status.locator("[data-music-pack-cancel]").focus();
  await page.keyboard.press("Enter");
  await expect(toastWith(page, "Stopped — nothing was added.")).toBeVisible();
  await expect(status).toBeHidden();
  await expect(root(page).locator("[data-music-pack]")).toBeFocused();
  expect(await music(page)).toEqual([null, null, null, null, null, null]);
  expect(await storedMediaSizes(page)).toHaveLength(1);
});

test("Quizmage's music fills every question without music with its own song, cut to the question's time, with Undo, credits, export, stage and Remove", async ({ page }, testInfo) => {
  test.slow();
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await openTools(page);
  const asked: string[] = [];
  // Each song waits a moment, so the progress line can be seen.
  await page.route("**/music/v1/**", async (route) => {
    asked.push(new URL(route.request().url()).pathname);
    if (route.request().url().endsWith(".m4a")) await new Promise((resolve) => setTimeout(resolve, 150));
    await route.continue();
  });
  await root(page).locator("[data-music-pack]").click();
  await expect(root(page).locator("[data-music-pack-status]")).toContainText(/Downloading music \d of 5…/);
  await expect(undoToast(page)).toBeVisible({ timeout: 20_000 });
  await expect(toastWith(page, "5 questions got music, from 5 songs.")).toBeVisible();
  // Drawn again: the focus is back on the button, which now says there is nothing left to fill; "Remove the music" comes last.
  const button = root(page).locator("[data-music-pack]");
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(root(page).locator("[data-music-pack-hint]")).toHaveText("Every question already has music.");
  await expect(root(page).locator("[data-music-row] button:not([tabindex='-1'])").last()).toHaveAttribute("data-music-remove", "");
  // Only the manifest and the five songs the quiz needs were downloaded.
  expect(asked.filter((path) => path.endsWith(".m4a"))).toHaveLength(5);
  expect(asked.filter((path) => path.endsWith("manifest.json"))).toHaveLength(1);
  // Saved a moment after the change.
  await expect.poll(async () => (await music(page)).map((id) => id !== null)).toEqual([true, true, true, false, true, true]);
  const given = await music(page);
  expect(new Set(given.filter((id) => id !== null)).size).toBe(5);
  const [file] = (await stored(page)) as unknown as StoredFile[];
  const songs = (file?.media ?? []).filter((entry) => entry.type === "audio" && entry.id !== "m-mp3");
  expect(songs.every((entry) => (entry.credit ?? "").endsWith(" · CC0 · Free Music Archive"))).toBe(true);
  // A 30 s question keeps 30 s of its song (cut without a second encoding), a 90 s one the whole song.
  const lengths = songs.map((entry) => Math.round(entry.seconds ?? 0));
  expect(lengths.filter((seconds) => seconds === 30)).toHaveLength(3);
  expect(lengths.filter((seconds) => seconds > 30)).toHaveLength(2);
  expect(file?.quiz.settings.music).toBe(true);

  // Undo takes the songs off again; the next press brings the same songs back, to the same questions.
  const first = await credits(page);
  expect(first.filter((credit) => credit !== null)).toHaveLength(5);
  await undoToast(page).click();
  await expect.poll(() => music(page)).toEqual([null, null, null, null, null, null]);
  await unfold(page);
  await root(page).locator("[data-music-pack]").click();
  await expect.poll(async () => (await music(page)).filter((id) => id !== null).length, { timeout: 20_000 }).toBe(5);
  expect(await credits(page)).toEqual(first);

  // The question's editor names the song's maker and licence.
  await closeQuizTool(page);
  if (!isDesk(page)) await root(page).locator(".quiz-round-open").first().click().catch(() => undefined);
  await root(page).locator('[data-focus^="question:"]').first().click();
  await expect(root(page).locator("[data-music-credit]")).toHaveText(/ · CC0 · Free Music Archive$/);
  await closeQuestion(page);

  // The exported file carries the songs.
  if (!(await tool(page).locator("[data-play-quiz]").isVisible())) await root(page).locator("[data-up]:visible").first().click();
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath("pack.html");
  await (await download).saveAs(path);
  const html = readFileSync(path, "utf8");
  const ids = (await music(page)).filter((id): id is string => id !== null);
  expect(ids.every((id) => html.includes(id))).toBe(true);
  expect(html).toContain("Free Music Archive");

  await closeQuizTool(page);

  // The stage plays the first question's song with its timer, once (another song follows it, never a loop).
  await page.evaluate(() => {
    const played: string[] = [];
    Object.assign(window, { quizMusicPlayed: played });
    const play = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "play")?.value as (this: HTMLMediaElement) => Promise<void>;
    HTMLMediaElement.prototype.play = function patched(this: HTMLMediaElement): Promise<void> {
      if (!this.isConnected) played.push(this.loop ? "loop" : "once");
      return play.call(this);
    };
  });
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
  for (const screen of ["teams", "rules"]) {
    await page.keyboard.press("Space");
    await expect(stage(page).locator(`[data-view="${screen}"], [data-view="${screen}-view"]`)).toBeVisible();
  }
  await page.keyboard.press("Space");
  await expect(stage(page).locator(".quiz-slide-prompt")).toHaveText("One?");
  await expect.poll(() => page.evaluate(() => (window as unknown as { quizMusicPlayed: string[] }).quizMusicPlayed)).toEqual(["once"]);
  await control(page, "exit").click();
  await page.locator('[data-dialog="confirm"] [data-confirm="ok"]').click(); // in the middle of a game ✕ asks first (D-10)

  // "Remove the music" takes the pack's songs off too.
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
  await unfold(page);
  await root(page).locator("[data-music-row] [data-music-remove]").click();
  await expect.poll(() => music(page)).toEqual([null, null, null, null, null, null]);
  expect(errors).toEqual([]);
});
