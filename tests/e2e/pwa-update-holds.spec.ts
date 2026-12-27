import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { newQuizWindow } from "./support/quiz-ux.ts";
import { showTips, tip } from "./support/tips.ts";
import { DOWNLOADING, TOOL_QUIET_MS, deployNext, hasReloaded, heldNote, isNothingWaiting, markPage, oldPageLog, openControlled, recordOldPage, soonNote, waitForWaiting } from "./support/update.ts";
import { fromMenu, isDesk, tool, useSteps } from "./support/quiz-desk.ts";

// What a tool's quiet reload must not cut (code review 2026-12-15 of DECISIONS "A waiting version also goes in inside a
// tool"): a task that held the update ends — its quiet time starts then, not at the last tap; a clip that plays outside a
// game; what lives only in the page (answers typed under another answer type, a name typed in Scores' Add player). While
// a hold keeps the version out, the note says it goes in when the screen is left. And the download note never covers a
// bar the person reaches for on a phone, nor shows in a played quiz.

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

const quizRoot = (page: Page) => page.locator('[data-miniapp="quiz"]');
const library = (page: Page) => quizRoot(page).getByRole("heading", { name: "Your quizzes" });
const notesWith = (page: Page, text: string) => page.locator(".toast").filter({ hasText: text });

const CLIP = fileURLToPath(new URL("./fixtures/quiz-media/clip.mp3", import.meta.url));
const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1,
  media: [{ id: "m-mp3", type: "audio", mime: "audio/mpeg", name: "clip.mp3", bytes: 8482, seconds: 2 }],
  quiz: {
    id: "hold-night", name: "Hold night", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{ id: "r1", kind: "standard", name: "Sounds", manualAdvance: true, defaults: DEFAULTS, questions: [
      { id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
      { id: "q2", kind: "audio", prompt: "Which note is this?", media: { id: "m-mp3" }, answer: { type: "open", text: "A" } },
    ] }],
  },
};

/** An empty quiz: deleted at once, with Undo. */
const SPARE = { format: "quizzard-quiz", version: 1, media: [], quiz: { ...QUIZ.quiz, id: "spare", name: "Spare", rounds: [] } };

/** Opens Quizzes under the service worker with the quiz (and its clip) in the list; the list is on show and untouched. */
async function openLibrary(page: Page): Promise<void> {
  await openControlled(page, "./#/quiz");
  await expect(library(page)).toBeVisible();
  await putInLibrary(page, [QUIZ], [{ quizId: QUIZ.quiz.id, id: "m-mp3", mime: "audio/mpeg", base64: readFileSync(CLIP).toString("base64") }]);
  await page.reload();
  await expect(quizRoot(page).locator(".quiz-card button").first()).toBeVisible();
}

/** Opens the round's page of the quiz (no version waits yet). */
async function openRound(page: Page): Promise<void> {
  await openLibrary(page);
  await quizRoot(page).locator(".quiz-card button").first().click();
  await quizRoot(page).locator('[data-focus="round:r1"]').click();
  await expect(quizRoot(page).locator("#quiz-round-title")).toBeVisible();
}

/** Deploys a new version while the page is in use (a key a moment ago) and waits until it waits. */
async function deployWhileInUse(page: Page): Promise<void> {
  await page.keyboard.press("Shift");
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
}

/** Waits a tool's quiet time and more, and checks the page is still the same. */
async function expectHeldPastQuietTime(page: Page): Promise<void> {
  await page.waitForTimeout(TOOL_QUIET_MS + 2_000);
  expect(await hasReloaded(page)).toBe(false);
}

/** Waits for the reload of a screen left alone and checks it came after its quiet time, counted from `quietFrom`. */
async function expectQuietReload(page: Page, quietFrom: number): Promise<void> {
  await expect.poll(() => hasReloaded(page), { timeout: 40_000 }).toBe(true);
  expect(Date.now() - quietFrom).toBeGreaterThan(TOOL_QUIET_MS - 1_000);
  await expect.poll(() => isNothingWaiting(page)).toBe(true);
}

/** Whether two boxes overlap. */
function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Checks that no visible button of `bar` lies under `note`. */
async function expectClear(note: Locator, bar: Locator): Promise<void> {
  const noteBox = await note.boundingBox();
  expect(noteBox).not.toBeNull();
  const buttons = await bar.locator("button:visible").all();
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    const box = await button.boundingBox();
    if (noteBox && box) expect(overlaps(noteBox, box), `the note covers "${(await button.textContent()) ?? ""}"`).toBe(false);
  }
}

test("a held task longer than a tool's quiet time ends (a file picker open for long): no reload at its end, only a quiet time later", async ({ page }) => {
  test.setTimeout(120_000);
  await openLibrary(page);
  await deployWhileInUse(page);
  await expect(soonNote(page)).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await quizRoot(page).locator("[data-open-file]").click();
  const picker = await chooser;
  await expect(heldNote(page)).toBeVisible(); // held: it goes in once the screen is left
  await expectHeldPastQuietTime(page); // the person looks for the file
  await picker.setFiles({ name: "notes.html", mimeType: "text/html", buffer: Buffer.from("<!doctype html><title>x</title>") });
  const endedAt = Date.now();
  await expect(page.getByText("“notes.html” is not a Quizmage quiz file.")).toBeVisible();
  await expect(soonNote(page)).toBeVisible();
  await page.waitForTimeout(TOOL_QUIET_MS - 4_000);
  expect(await hasReloaded(page)).toBe(false); // not at its end: what it made is being read
  await expectQuietReload(page, endedAt);
  expect(new URL(page.url()).hash).toBe("#/quiz");
});

test("a clip playing in the Preview past a tool's quiet time holds it; once it ends, a quiet time later it goes in", async ({ page }) => {
  test.setTimeout(120_000);
  await openRound(page);
  await fromMenu(quizRoot(page).locator('[data-question="q2"]'), "data-preview");
  const slide = quizRoot(page).locator("[data-preview-slide]");
  await expect(slide.locator("audio")).toHaveCount(1);
  await deployWhileInUse(page);
  await expect(soonNote(page)).toBeVisible();
  await slide.locator("[data-clip-toggle]").click();
  // The fixture lasts 2 s: played at a tenth of its speed it lasts 20 s, longer than a tool's quiet time.
  await slide.locator("audio").evaluate((audio: HTMLMediaElement) => { audio.playbackRate = 0.1; });
  await expect(slide.locator(".quiz-slide-clip")).toHaveAttribute("data-status", "playing");
  await expect(heldNote(page)).toBeVisible();
  await expectHeldPastQuietTime(page);
  await expect(slide.locator(".quiz-slide-clip")).toHaveAttribute("data-status", "ended", { timeout: 20_000 });
  const endedAt = Date.now();
  await expect(soonNote(page)).toBeVisible();
  await expectQuietReload(page, endedAt);
  await expect(quizRoot(page).locator("[data-preview-slide]")).toBeVisible(); // the same screen, in the new version
});

test("a clip paused from outside the page (a headset or lock-screen control) lets it go: a quiet time later it goes in", async ({ page }) => {
  test.setTimeout(120_000);
  await openRound(page);
  await fromMenu(quizRoot(page).locator('[data-question="q2"]'), "data-preview");
  const slide = quizRoot(page).locator("[data-preview-slide]");
  await expect(slide.locator("audio")).toHaveCount(1);
  await deployWhileInUse(page);
  await slide.locator("[data-clip-toggle]").click();
  await slide.locator("audio").evaluate((audio: HTMLMediaElement) => { audio.playbackRate = 0.1; });
  await expect(slide.locator(".quiz-slide-clip")).toHaveAttribute("data-status", "playing");
  await expect(heldNote(page)).toBeVisible();
  // Not the slide's own button: the element paused as the system's media controls pause it.
  await slide.locator("audio").evaluate((audio: HTMLMediaElement) => { audio.pause(); });
  const pausedAt = Date.now();
  await expect(slide.locator(".quiz-slide-clip")).toHaveAttribute("data-status", "paused");
  await expect(soonNote(page)).toBeVisible();
  await expectQuietReload(page, pausedAt);
  await expect(quizRoot(page).locator("[data-preview-slide]")).toBeVisible();
});

test("answers kept under another answer type hold it in the editor, and the note says when; leaving the editor lets it go", async ({ page }) => {
  test.setTimeout(120_000);
  await openRound(page);
  await quizRoot(page).locator('[data-focus="question:q1"]').click();
  const editor = quizRoot(page).locator('.quiz-editor, .quiz-desk-form[aria-labelledby="quiz-editor-title"]');
  await editor.locator('input[name="quiz-answer-type"][value="number"]').check({ force: true });
  await expect(editor.locator('input[name="quiz-answer-type"][value="number"]')).toBeChecked(); // a chip holds no typing
  await deployWhileInUse(page);
  await expect(heldNote(page)).toBeVisible();
  await expectHeldPastQuietTime(page);
  // Back to the round: the kept answers go. (Back, not the editor's own back link: on a phone the pinned note stands
  // over the top of the screen, where that link is.) In the workspace the round is selected beside the question.
  if (isDesk(page)) await quizRoot(page).locator('[data-focus="round:r1"]').click();
  else await page.goBack();
  const leftAt = Date.now();
  await expect(quizRoot(page).locator("#quiz-round-title")).toBeVisible();
  await expect(soonNote(page)).toBeVisible();
  await expectQuietReload(page, leftAt);
});

test("Scores: a name typed in Add player and not added holds it; cleared, a quiet time later it goes in", async ({ page }) => {
  test.setTimeout(120_000);
  await openControlled(page, "./#/scores");
  const scores = page.locator('[data-miniapp="scores"]');
  const field = scores.getByRole("textbox", { name: "Player name", exact: true });
  await field.fill("Maria");
  await field.blur(); // the field let go: a reload would lose the name
  await expect(field).not.toBeFocused();
  await deployWhileInUse(page);
  await expect(heldNote(page)).toBeVisible();
  await expectHeldPastQuietTime(page);
  await expect(field).toHaveValue("Maria");
  await field.fill("");
  await field.blur();
  const clearedAt = Date.now();
  await expect(soonNote(page)).toBeVisible();
  await expectQuietReload(page, clearedAt);
  expect(new URL(page.url()).hash).toBe("#/scores");
});

test.describe("the guided start (the tips on, as in the production build)", () => {
  // The simple form and the hand-over are the phone's steps'; in the workspace the first question has the whole form.
  test.beforeEach(async ({ context, page }) => {
    await useSteps(page);
    await showTips(context);
  });

  test("the first question's simple form holds it, then the 'ready to play' tip on the quiz's page; the tip closed, a quiet time later it goes in", async ({ page }) => {
    test.setTimeout(150_000);
    await openControlled(page, "./#/quiz");
    await expect(library(page)).toBeVisible();
    await quizRoot(page).locator("[data-new-quiz]").first().click();
    await newQuizWindow(page).locator("[data-new-quiz-create]").click();
    await newQuizWindow(page).locator("[data-new-quiz-step=kind] .quiz-sheet-item").first().click();
    const editor = quizRoot(page).locator('[data-screen="editor"]');
    await expect(editor.locator("[data-guide-heading]")).toBeVisible();
    await editor.getByLabel("Question", { exact: true }).fill("Which river flows through Paris?");
    await editor.locator("[data-open-answer]").fill("The Seine");
    await editor.locator("[data-open-answer]").blur();
    await deployWhileInUse(page);
    await expect(heldNote(page)).toBeVisible(); // a reload would show the full editor: the simple form holds it
    await expectHeldPastQuietTime(page);
    await editor.locator("[data-done]").click();
    await expect(tip(page, "ready")).toBeVisible();
    await expect(heldNote(page)).toBeVisible(); // said once: a reload would drop it unread
    await expectHeldPastQuietTime(page);
    await tip(page, "ready").getByRole("button", { name: "Close the tip" }).click();
    const closedAt = Date.now();
    await expect(soonNote(page)).toBeVisible();
    await expectQuietReload(page, closedAt);
    await expect(tool(page).locator("[data-play-quiz]")).toBeEnabled();
  });
});

test.describe("the download note on a 390 × 844 phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("in the editor it never covers the bar at the bottom", async ({ page }) => {
    test.setTimeout(60_000);
    await openRound(page);
    await quizRoot(page).locator('[data-focus="question:q1"]').click();
    const bar = quizRoot(page).locator(".quiz-editor-bar");
    await expect(bar).toBeVisible();
    await page.keyboard.press("Shift");
    await deployNext(page, { "e2e-slow-install": "4000" });
    const note = notesWith(page, DOWNLOADING);
    await expect(note).toBeVisible();
    await expectClear(note, bar);
  });

  // Changed after the second code review of 2026-12-15: the old form started the game before the deploy and passed with
  // the fix removed. The reported bug: the note waits behind an Undo, the game starts while the Undo still shows, and
  // the note comes up over the stage once the Undo ends.
  test("in a played quiz it does not show at all, also when it waited behind an Undo: the stage and its bar stay clear", async ({ page }) => {
    test.setTimeout(60_000);
    await openLibrary(page);
    await putInLibrary(page, [SPARE]);
    await page.reload();
    const undo = page.locator(".toast").filter({ hasText: "“Spare” deleted" }).getByRole("button", { name: "Undo" });
    // Only the keyboard from here on: a tap anywhere would send the Undo away before the game starts.
    await quizRoot(page).getByRole("button", { name: "More for Spare" }).press("Enter");
    await quizRoot(page).locator("[data-sheet]").getByRole("button", { name: "Delete" }).press("Enter");
    await expect(undo).toBeVisible();
    await recordOldPage(page);
    // Downloading for longer than the Undo shows (5 s): the note is still true when the Undo ends.
    await deployNext(page, { "e2e-slow-install": "10000" });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.installing != null)).toBe(true);
    await page.waitForTimeout(800); // the other tabs are asked (300 ms): the note then waits behind the Undo
    await quizRoot(page).locator(`[data-focus="quiz:${QUIZ.quiz.id}"]`).press("Enter");
    await tool(page).locator("[data-play-quiz]").press("Enter");
    await expect(page.locator('.qp-stage[data-stage="live"] .qp-view')).toHaveAttribute("data-view", "title");
    await expect(undo).toBeVisible(); // the game started while the Undo still showed
    await expect(undo).toBeHidden({ timeout: 10_000 }); // its time is over: the note that waited would come now
    await page.waitForTimeout(1_000);
    expect(await oldPageLog(page)).not.toContain(DOWNLOADING);
    await waitForWaiting(page);
    await expect(page.locator(".toast")).toHaveCount(0);
    await expect(page.locator(".qp-bar-button:visible").first()).toBeVisible();
  });
});
