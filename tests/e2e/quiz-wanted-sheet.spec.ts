import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { cutTexts, openQuizIn, settled, type Lang } from "./support/fit.ts";
import { sideways } from "./support/lines.ts";
import { axe, root, screen, toastWith, undoToast, type SeedFile } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Agents, step 2 (docs/agents/media SPEC §7, PLAN MD-06): a quiz that waits for files says so in one line on its screen;
// "Files to add" takes them all in one pick, puts them where their names say and asks about the rest. How a part is cut
// out: quiz-wanted-fill.spec.ts; the checklist's rules: miniapps/quiz/packages/miniapp/test/wanted-checklist.test.ts.
test.use({ serviceWorkers: "block" });

const bytes = (name: string): Buffer => readFileSync(fileURLToPath(new URL(`./fixtures/quiz-media/${name}`, import.meta.url)));

/** A picked file: a fixture's bytes under another name. */
interface Picked {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}
const sound = (name: string): Picked => ({ name, mimeType: "audio/mpeg", buffer: bytes("ten-seconds.mp3") });
const film = (name: string): Picked => ({ name, mimeType: "video/mp4", buffer: bytes("clip.mp4") });

const LONG_WHAT = "Припевът на „Моя страна, моя България“ в изпълнение на Емил Димитров, от началото на втория куплет до края му";

const asks = (id: string, type: "audio" | "video", wanted: object): object => ({ id, kind: type, prompt: "What is this?", wanted: { type, ...wanted }, answer: { type: "open", text: "It" } });

/** A quiz that waits for six files: five questions' own, and one shown with an answer. */
function waitingQuiz(): SeedFile {
  const defaults = { seconds: 30, points: { value: 1 }, questionKind: "audio", answerType: "open" };
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: {
      id: "waiting-quiz", name: "Clip night", createdAt: "2026-12-24T10:00:00.000Z", updatedAt: "2026-12-24T10:00:00.000Z", language: "en", settings: { teams: 2 },
      rounds: [
        { id: "r1", kind: "standard", name: "Anthems", defaults, questions: [
          asks("q1", "audio", { what: "The first seconds of the Bulgarian anthem", name: "Mila Rodino", from: 0, to: 3 }),
          asks("q2", "audio", { what: "The opera part", name: "Bohemian Rhapsody", from: 2, to: 5 }),
          asks("q3", "audio", { what: LONG_WHAT }),
        ] },
        { id: "r2", kind: "standard", name: "Films", defaults, questions: [
          asks("q4", "video", { what: "The last scene of Casablanca", name: "Casablanca last scene" }),
          asks("q5", "audio", { what: "Something slow", from: 12, to: 20 }),
          { id: "q6", kind: "text", prompt: "Who sang it?", answer: { type: "open", text: "Queen" }, answerWanted: { type: "audio", what: "The song itself", name: "Radio Ga Ga" } },
        ] },
      ],
    },
  };
}

const line = (page: Page): Locator => root(page).locator("[data-wanted-line]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-wanted-sheet]");
const row = (page: Page, id: string, place = "question"): Locator => sheet(page).locator(`[data-wanted-row="${id}:${place}"]`);
const status = (page: Page): Locator => sheet(page).locator("[data-wanted-status]");

async function openSheet(page: Page, lang: Lang = "en"): Promise<void> {
  await openQuizIn(page, lang, waitingQuiz());
  await line(page).locator("[data-wanted-add]").click();
  await expect(sheet(page)).toBeVisible();
}

/** Picks files with one of the sheet's two buttons, through the browser's own file chooser. */
async function pick(page: Page, button: Locator, files: Picked | Picked[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles(files);
}
const pickAll = (page: Page, files: Picked[]): Promise<void> => pick(page, sheet(page).locator("[data-wanted-all]"), files);

/** The questions as they are stored, by id. */
function storedQuestions(page: Page): Promise<Record<string, Record<string, unknown>>> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onerror = () => { reject(new Error(String(request.error))); };
    request.onsuccess = () => {
      const all = request.result.transaction("quizzes").objectStore("quizzes").getAll();
      all.onsuccess = () => {
        request.result.close();
        const [found] = all.result as { quiz: { rounds: { questions: { id: string }[] }[] } }[];
        resolve(Object.fromEntries((found?.quiz.rounds ?? []).flatMap((round) => round.questions).map((question) => [question.id, question as Record<string, unknown>])));
      };
    };
  }));
}

const FOUR_NAMED = [sound("01 Mila Rodino.mp3"), sound("Queen - Bohemian Rhapsody.mp3"), film("casablanca_last_scene.mp4"), sound("Radio Ga Ga.mp3")];

test("six files: one pick fills four by name, two are assigned with a tap; the line is gone and all is stored", async ({ page }) => {
  await openQuizIn(page, "en", waitingQuiz());
  await expect(line(page)).toContainText("Add the 6 files this quiz is waiting for");
  await line(page).getByRole("button", { name: "Add files" }).click();
  await expect(sheet(page).getByRole("heading", { name: "Files to add" })).toBeFocused();
  await expect(sheet(page).locator("[data-wanted-row]")).toHaveCount(6);
  await expect(row(page, "q1")).toContainText("Sound · Round 1, question 1");
  await expect(row(page, "q1")).toContainText("Keep 0:00–0:03");
  await expect(row(page, "q6", "answer")).toContainText("Sound · Round 2, answer to question 3");
  await expect(status(page)).toHaveText("0 of 6 added");

  await pickAll(page, [...FOUR_NAMED, sound("track07.mp3"), sound("track08.mp3")]);
  const question = sheet(page).locator("[data-wanted-ask]");
  await expect(question.getByRole("heading", { name: "Which question is “track07.mp3” for?" })).toBeFocused();
  await expect(question.locator("[data-assign]")).toHaveCount(2);
  await question.locator('[data-assign="q3:question"]').click();
  await expect(question.getByRole("heading", { name: "Which question is “track08.mp3” for?" })).toBeFocused();
  await question.locator('[data-assign="q5:question"]').click();
  await expect(question).toBeHidden();

  await expect(status(page)).toHaveText("5 of 6 added", { timeout: 60_000 });
  await expect(row(page, "q3")).toContainText("track07.mp3 · 0:10");
  await expect(row(page, "q4")).toContainText("casablanca_last_scene.mp4");
  // 0:12–0:20 of a file of ten seconds: said in the row, and the file is not in.
  await expect(row(page, "q5").getByRole("alert")).toHaveText("The file is shorter than the part that was asked for.");
  expect((await storedQuestions(page))["q5"]?.["media"]).toBeUndefined();
  await pick(page, row(page, "q5").locator('[data-act="pick"]'), { name: "slow.mp3", mimeType: "audio/mpeg", buffer: Buffer.concat([bytes("ten-seconds.mp3"), bytes("ten-seconds.mp3"), bytes("ten-seconds.mp3")]) });
  await expect(status(page)).toHaveText("All files are in place.", { timeout: 60_000 });
  await sheet(page).getByRole("button", { name: "Done" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(line(page)).toHaveCount(0);
  await expect(tool(page).locator('[data-focus="play"]')).toBeFocused();

  await expect.poll(async () => Object.values(await storedQuestions(page)).filter((one) => one["wanted"] !== undefined || one["answerWanted"] !== undefined)).toEqual([]);
  await page.reload();
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
  await expect(line(page)).toHaveCount(0);
  const stored = await storedQuestions(page);
  expect(Object.values(stored).map((one) => (one["media"] ?? one["answerMedia"]) !== undefined)).toEqual([true, true, true, true, true, true]);
});

test("a reload in the middle loses nothing that is in", async ({ page }) => {
  await openSheet(page);
  await pickAll(page, [sound("Mila Rodino.mp3"), sound("Bohemian Rhapsody.mp3")]);
  await expect(status(page)).toHaveText("2 of 6 added", { timeout: 60_000 });
  await expect.poll(async () => (await storedQuestions(page))["q2"]?.["media"]).toBeDefined();
  await page.reload();
  await expect(line(page)).toContainText("Add the 4 files this quiz is waiting for");
  await line(page).locator("[data-wanted-add]").click();
  await expect(sheet(page).locator("[data-wanted-row]")).toHaveCount(4);
  await pickAll(page, [film("Casablanca last scene.mp4")]);
  await expect(status(page)).toHaveText("1 of 4 added", { timeout: 60_000 });
});

test("the sheet closed: the files go on, the line counts down and a toast says when they are in", async ({ page }) => {
  await openSheet(page);
  await pickAll(page, FOUR_NAMED);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(line(page)).toContainText("Add the 2 files this quiz is waiting for", { timeout: 60_000 });
  await expect(line(page).locator("[data-wanted-add]")).toBeFocused();
  await expect.poll(async () => Object.values(await storedQuestions(page)).filter((one) => (one["media"] ?? one["answerMedia"]) !== undefined).length).toBe(4);
});

test("Back with the sheet open: it goes with the screen, and what was picked goes on when the quiz is open again", async ({ page }) => {
  await openSheet(page);
  await pickAll(page, FOUR_NAMED);
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(screen(page, "library")).toBeVisible();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(line(page)).toContainText("Add the 2 files this quiz is waiting for", { timeout: 60_000 });
  await line(page).locator("[data-wanted-add]").click();
  await expect(status(page)).toHaveText("4 of 6 added");
});

test("a filled row: Listen plays it, Take off empties it at once, and Undo puts it back", async ({ page }) => {
  await openSheet(page);
  await pick(page, row(page, "q1").locator('[data-act="pick"]'), sound("anthem.mp3"));
  await expect(row(page, "q1")).toContainText("anthem.mp3 · 0:03 · cut to 0:00–0:03", { timeout: 60_000 });
  await expect(row(page, "q1").locator('[data-act="listen"]')).toBeFocused();
  await row(page, "q1").getByRole("button", { name: "Listen: Sound · Round 1, question 1" }).click();
  await expect(row(page, "q1").getByRole("button", { name: "Stop: Sound · Round 1, question 1" })).toBeFocused();
  // Three seconds later the clip is over by itself.
  await expect(row(page, "q1").getByRole("button", { name: "Listen: Sound · Round 1, question 1" })).toBeFocused({ timeout: 15_000 });

  await row(page, "q1").locator('[data-act="off"]').click();
  await expect(row(page, "q1").locator('[data-act="pick"]')).toBeFocused();
  await expect(status(page)).toHaveText("0 of 6 added");
  await expect.poll(async () => (await storedQuestions(page))["q1"]).toMatchObject({ wanted: { name: "Mila Rodino" } });
  await undoToast(page).click();
  await expect(row(page, "q1")).toContainText("anthem.mp3 · 0:03");
  await expect(status(page)).toHaveText("1 of 6 added");
});

test("Change the cut opens the window around the part, on the picked file; the row shows the new part", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the cut window needs WebCodecs encoders");
  test.slow();
  await openSheet(page);
  await pick(page, row(page, "q2").locator('[data-act="pick"]'), sound("opera.mp3"));
  await row(page, "q2").locator('[data-act="recut"]').click({ timeout: 60_000 });
  const window = root(page).locator("dialog[data-cut]");
  await expect(window.locator('[data-cut-handle="from"]')).toHaveAttribute("aria-valuenow", "2.0");
  await expect(window.locator('[data-cut-handle="to"]')).toHaveAttribute("aria-valuemax", /^10\./);
  await window.locator('[data-cut-handle="to"]').focus();
  await page.keyboard.press("Shift+ArrowRight");
  await window.locator("[data-cut-start]").click();
  await expect(window).toHaveCount(0, { timeout: 60_000 });
  await expect(row(page, "q2")).toContainText("cut to 0:02–0:06");
  await expect(row(page, "q2").locator('[data-act="recut"]')).toBeFocused();
});

/** Opens a question's editor from the quiz's screen, as a person does. */
async function openEditor(page: Page, round: string, question: string): Promise<void> {
  await root(page).locator(`[data-focus="round:${round}"]`).click();
  await root(page).locator(`[data-focus="question:${question}"]`).click();
  await expect(screen(page, "editor").locator("[data-wanted-note]")).toBeVisible();
}

test("the editor says what is wanted; a file picked there is cut to the part and the question stops waiting", async ({ page }) => {
  await openQuizIn(page, "en", waitingQuiz());
  await openEditor(page, "r1", "q2");
  const note = root(page).locator('[data-wanted-note="question"]');
  await expect(note).toHaveText("Wanted: “The opera part” · keep 0:02–0:05");
  await root(page).locator("[data-media-input]").setInputFiles(sound("opera.mp3"));
  await expect(root(page).locator("[data-media-facts]")).toContainText("0:03", { timeout: 60_000 });
  await expect(note).toHaveCount(0);
  await expect.poll(async () => (await storedQuestions(page))["q2"]?.["wanted"]).toBeUndefined();
  await undoToast(page).click();
  await expect(note).toBeVisible();
  await expect(toastWith(page, "Undone")).toBeVisible();
});

test("another kind picked on a question that only waits: the wait is not lost for good — Undo brings the kind and the words back", async ({ page }) => {
  await openQuizIn(page, "en", waitingQuiz());
  await openEditor(page, "r1", "q2");
  const note = root(page).locator('[data-wanted-note="question"]');
  await root(page).locator(".quiz-chip", { hasText: "Text" }).first().click();
  await expect(note).toHaveCount(0);
  await expect(toastWith(page, "The question no longer waits for a file")).toBeVisible();
  await expect.poll(async () => (await storedQuestions(page))["q2"]?.["wanted"]).toBeUndefined();
  await undoToast(page).click();
  await expect(note).toHaveText("Wanted: “The opera part” · keep 0:02–0:05");
  await expect(root(page).locator('input[name="quiz-kind"]:checked')).toHaveValue("audio");
  await expect.poll(async () => (await storedQuestions(page))["q2"]).toMatchObject({ kind: "audio", wanted: { what: "The opera part", from: 2, to: 5 } });
});

/** Puts the sheet into every state a row can stand still in, with the question about a file on top. */
async function everyState(page: Page): Promise<void> {
  await pick(page, row(page, "q5").locator('[data-act="pick"]'), sound("a rather long name of a file from a phone 2026-12-24.mp3"));
  await expect(row(page, "q5").getByRole("alert")).toBeVisible({ timeout: 60_000 });
  await pickAll(page, [...FOUR_NAMED.slice(0, 3), sound("track07.mp3"), { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") }]);
  await expect(row(page, "q4")).toHaveAttribute("data-state", "filled", { timeout: 60_000 });
  await expect(sheet(page).locator("[data-wanted-ask]")).toBeVisible();
  await expect(sheet(page).locator("[data-wanted-unfit]")).toContainText("notes.pdf");
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe finds nothing on the line, the sheet and the editor's words in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openQuizIn(page, "en", waitingQuiz());
    await expect(line(page).locator("[data-wanted-add]")).toBeVisible();
    await axe(page, "the line");
    await line(page).locator("[data-wanted-add]").click();
    await expect(sheet(page)).toBeVisible(); // its code comes with the tap: before that axe would look at a sheet that is still fading in
    await axe(page, "the sheet, empty");
    await everyState(page);
    await axe(page, "the sheet, every state");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await openEditor(page, "r2", "q6");
    await axe(page, "the editor");
  });
}

/** The parts of the sheet that lie over each other, or are too small for a finger. */
function badBoxes(page: Page): Promise<string[]> {
  return sheet(page).evaluate((dialog) => {
    const found: string[] = [];
    const buttons = [...dialog.querySelectorAll<HTMLElement>("button")].filter((button) => button.checkVisibility());
    const name = (element: Element): string => (element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, 40);
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      if (box.height < 44 || box.width < 44) found.push(`small: ${name(button)}`);
    }
    // Text and buttons inside one row, and one row and the next: no box over another.
    const parts = [...dialog.querySelectorAll<HTMLElement>(".quiz-wanted-body p, .quiz-wanted-body button, .quiz-wanted-body h3")].filter((part) => part.checkVisibility() && part.getBoundingClientRect().height > 0);
    parts.forEach((one, index) => {
      const a = one.getBoundingClientRect();
      for (const other of parts.slice(index + 1)) {
        const b = other.getBoundingClientRect();
        const over = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        if (over && !one.contains(other)) found.push(`over each other: ${name(one)} | ${name(other)}`);
      }
    });
    return found;
  });
}

for (const lang of ["en", "bg", "de"] as const) {
  test(`at 360 px in ${lang} nothing is cut, too small or over anything else`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openQuizIn(page, lang, waitingQuiz());
    await expect(line(page).locator("[data-wanted-add]")).toBeVisible();
    await settled(page);
    expect(await cutTexts(page)).toEqual([]);
    expect(await sideways(page)).toBe(0);
    await line(page).locator("[data-wanted-add]").click();
    await everyState(page);
    await settled(page);
    expect(await cutTexts(page)).toEqual([]);
    expect(await badBoxes(page)).toEqual([]);
    expect(await sideways(page)).toBe(0);
    await expect(sheet(page).locator("[data-icon-only]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await openEditor(page, "r1", "q3");
    await settled(page);
    expect(await cutTexts(page)).toEqual([]);
    expect(await sideways(page)).toBe(0);
  });
}
