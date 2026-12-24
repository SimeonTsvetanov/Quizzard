import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { chooseCards, root } from "./support/quiz-ux.ts";

// Agents, step 2 (docs/agents/media SPEC §6, PLAN MD-05): a file picked for a place that waits for one is cut to the part
// that was asked for, with no window, and plays. The app has no screen for it before MD-06, so the picks are made on the
// probe page of the e2e build (app/test/probe/filling.html; never in app/dist), which works in the creator's own database;
// the app then opens the quiz. The rules themselves are unit tested (miniapps/quiz/packages/miniapp/test/wanted-fill.test.ts).
//
// Fixtures, made once with ffmpeg 6: ten-seconds.mp3 (44.1 kHz, 64 kb/s) and ten-seconds.m4a (AAC, 22 kHz), 10 s of a
// tone that rises by 100 Hz every second from 300 Hz, so a piece says by itself which second it starts with.
test.use({ serviceWorkers: "block" });

const file = (name: string): string => join(fileURLToPath(new URL("./fixtures/quiz-media/", import.meta.url)), name);

const QUIZ_ID = "waiting-quiz";

/** A quiz of one question that waits for a clip. */
function waitingQuiz(type: "audio" | "video", part: { readonly from: number; readonly to: number }): object {
  const question = { id: "q1", kind: type, prompt: "What is this?", wanted: { type, what: "The clip to guess", ...part }, answer: { type: "open", text: "It" } };
  const round = { id: "r1", kind: "standard", name: "Clips", defaults: { seconds: 30, points: { value: 1 }, questionKind: type, answerType: "open" }, questions: [question] };
  const quiz = { id: QUIZ_ID, name: "Clip night", createdAt: "2026-12-24T10:00:00.000Z", updatedAt: "2026-12-24T10:00:00.000Z", language: "en", settings: { teams: 2 }, rounds: [round] };
  return { format: "quizzard-quiz", version: 1, media: [], quiz };
}

/** Puts the quiz into the library, picks a file for its one place on the probe page and waits for the outcome. */
async function pickFor(page: Page, quiz: object, name: string): Promise<Locator> {
  await chooseCards(page.context());
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz]);
  await page.goto(`./probe/filling.html?quiz=${QUIZ_ID}`);
  const place = page.locator('[data-fill-slot="q1"]');
  await place.getByLabel("The clip to guess").setInputFiles(file(name));
  await expect(place).toHaveAttribute("data-outcome", /./, { timeout: 60_000 });
  return place;
}

/** The quiz's stored question and files. */
function storedQuiz(page: Page): Promise<{ readonly question: Record<string, unknown>; readonly media: readonly Record<string, unknown>[] }> {
  return page.evaluate((id) => new Promise((resolve, reject) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onerror = () => { reject(new Error(String(request.error))); };
    request.onsuccess = () => {
      const get = request.result.transaction("quizzes").objectStore("quizzes").getAll();
      get.onsuccess = () => {
        request.result.close();
        const found = (get.result as { quiz: { id: string; rounds: { questions: Record<string, unknown>[] }[] }; media: Record<string, unknown>[] }[]).find((one) => one.quiz.id === id);
        resolve({ question: found?.quiz.rounds[0]?.questions[0] ?? {}, media: found?.media ?? [] });
      };
    };
  }), QUIZ_ID);
}

/** Opens the quiz in the app, on its one round. */
async function openRound(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator('[data-focus="round:r1"]').click();
}

/** Opens the question's preview in the app and returns its slide. */
async function clipInApp(page: Page): Promise<Locator> {
  await openRound(page);
  await root(page).locator('[data-question="q1"] [data-more]').click();
  await root(page).locator("[data-sheet] [data-preview]").click();
  const slide = root(page).locator("[data-preview-slide]");
  await expect(slide.locator("audio, video")).toHaveCount(1);
  return slide;
}

/** Plays the clip with the slide's own button and expects it to move on. */
async function expectPlays(slide: Locator): Promise<void> {
  await slide.locator("[data-clip-toggle]").click();
  await expect.poll(() => slide.locator("audio, video").evaluate((media) => (media as HTMLMediaElement).currentTime)).toBeGreaterThan(0.2);
}

const lengthOf = (slide: Locator): Promise<number> => slide.locator("audio, video").evaluate((media) => (media as HTMLMediaElement).duration);

/** The pitch of the quiz's one stored clip at a moment, in Hz: its waves counted over a tenth of a second. */
function pitchAt(page: Page, second: number): Promise<number> {
  return page.evaluate(async (at) => {
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const request = indexedDB.open("quizzard-quiz");
      request.onerror = () => { reject(new Error(String(request.error))); };
      request.onsuccess = () => {
        const all = request.result.transaction("media").objectStore("media").getAll();
        all.onsuccess = () => {
          request.result.close();
          const [record] = all.result as { blob?: Blob; bytes?: ArrayBuffer }[];
          resolve(record?.blob?.arrayBuffer() ?? record?.bytes ?? new ArrayBuffer(0));
        };
      };
    });
    const sound = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(bytes);
    const samples = sound.getChannelData(0).subarray(Math.round(at * sound.sampleRate), Math.round((at + 0.1) * sound.sampleRate));
    return samples.reduce((count, sample, index) => count + (sample >= 0 && (samples[index - 1] ?? 0) < 0 ? 1 : 0), 0) * 10;
  }, second);
}

/** Takes the browser's encoders away: what a browser without WebCodecs encoders is to the app. */
async function withoutEncoders(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const name of ["AudioEncoder", "VideoEncoder"]) Reflect.deleteProperty(globalThis, name);
  });
}

for (const [name, mime] of [["ten-seconds.mp3", "audio/mpeg"], ["ten-seconds.m4a", "audio/mp4"]] as const) {
  test(`${name}, wanted from 0:02 to 0:05: a clip of 3 s is on the question and plays — also in a browser without encoders`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "the copy of packets was measured in Chromium only (docs/agents/STACK.md, Media); Safari is open");
    await withoutEncoders(page);
    const place = await pickFor(page, waitingQuiz("audio", { from: 2, to: 5 }), name);
    await expect(place).toHaveAttribute("data-outcome", "as-asked");
    const { question, media } = await storedQuiz(page);
    expect(question["wanted"]).toBeUndefined();
    expect(media).toEqual([expect.objectContaining({ id: (question["media"] as { id: string }).id, name, mime, source: { name, seconds: expect.closeTo(10, 0), from: 2, to: 5 } })]);

    const slide = await clipInApp(page);
    const length = await lengthOf(slide);
    expect(length).toBeGreaterThan(2.9);
    expect(length).toBeLessThan(3.4);
    // The third second of the file sings at 500 Hz, the fifth at 700: the piece starts and ends where it was asked to (± 0.3 s).
    expect(Math.abs(await pitchAt(page, 0.5) - 500)).toBeLessThan(30);
    expect(Math.abs(await pitchAt(page, length - 0.4) - 700)).toBeLessThan(30);
    await expectPlays(slide);
  });
}

test("Undo empties the place again and the quiz waits as before", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the copy of packets was measured in Chromium only (docs/agents/STACK.md, Media); Safari is open");
  const place = await pickFor(page, waitingQuiz("audio", { from: 2, to: 5 }), "ten-seconds.mp3");
  await expect(place).toHaveAttribute("data-outcome", "as-asked");
  await expect(page.locator("[data-toast]")).toContainText("Audio added");
  await page.locator("[data-toast]").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await storedQuiz(page)).question).toMatchObject({ kind: "audio", wanted: { from: 2, to: 5 } });
  expect((await storedQuiz(page)).question["media"]).toBeUndefined();
});

test("a file that ends before the wanted part is not taken, and the row says why", async ({ page }) => {
  const place = await pickFor(page, waitingQuiz("audio", { from: 12, to: 20 }), "ten-seconds.mp3");
  await expect(place).toHaveAttribute("data-outcome", "too-short");
  await expect(place).toContainText("The file is shorter than the part that was asked for.");
  const { question, media } = await storedQuiz(page);
  expect(question["wanted"]).toMatchObject({ from: 12, to: 20 });
  expect(media).toEqual([]);
});

test("a browser without encoders takes a fitting video whole and says so", async ({ page }) => {
  await withoutEncoders(page);
  const place = await pickFor(page, waitingQuiz("video", { from: 0.5, to: 1.5 }), "clip.mp4");
  await expect(place).toHaveAttribute("data-outcome", "whole");
  await expect(place).toContainText("This browser cannot cut clips. The file plays whole.");
  const slide = await clipInApp(page);
  expect(await lengthOf(slide)).toBeCloseTo(2, 0);
  await expectPlays(slide);
});

test("a video is cut and turned into MP4 where the browser can encode; the cut window's own cut says what the clip is a part of", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the cut needs WebCodecs encoders");
  test.slow();
  const place = await pickFor(page, waitingQuiz("video", { from: 1, to: 4 }), "clip.webm");
  await expect(place).toHaveAttribute("data-outcome", "as-asked");
  expect((await storedQuiz(page)).media).toEqual([expect.objectContaining({ name: "clip.mp4", mime: "video/mp4", source: { name: "clip.webm", seconds: 6, from: 1, to: 4 } })]);
  const slide = await clipInApp(page);
  expect(Math.abs(await lengthOf(slide) - 3)).toBeLessThan(0.2);
  await expectPlays(slide);

  // Cut once more, in the editor's window: a second off its end, told by the file it all came from.
  await page.goto(`./probe/filling.html?quiz=${QUIZ_ID}`); // away from the app, so that it starts on the library again
  await openRound(page);
  await root(page).locator('[data-focus="question:q1"]').click();
  await root(page).locator("[data-media-cut]").click();
  const window = root(page).locator("dialog[data-cut]");
  await expect(window.locator('[data-cut-handle="to"]')).toHaveAttribute("aria-valuemax", /^3\.\d$/);
  await window.locator('[data-cut-handle="to"]').focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await window.locator("[data-cut-start]").click();
  await expect(window).toHaveCount(0, { timeout: 60_000 });
  await expect(root(page).locator("[data-media-facts]")).toContainText(/0:0[12]/);
  await expect.poll(async () => (await storedQuiz(page)).media.at(-1)).toMatchObject({ source: { name: "clip.webm", seconds: 6, from: 1, to: expect.closeTo(3, 0) } });
});
