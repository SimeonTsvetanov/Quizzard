import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { root, stage } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// The song order (Moni 2026-12-02, DECISIONS): when a question's time is longer than its song, the quiz's next
// different song starts at once, and the next, until the time is up — never the same song twice in a row, never a
// loop. Three 2-second songs under a 12-second question. The order's rules are unit tested
// (miniapps/quiz/packages/player/test/music-order.test.ts, music.test.ts).

const MP3 = readFileSync(new URL("./fixtures/quiz-media/clip.mp3", import.meta.url));
const SONGS = ["song-a", "song-b", "song-c"] as const;
const open = (id: string, prompt: string, song: string): object => ({ id, kind: "text", prompt, answer: { type: "open", text: "Yes" }, music: { id: song } });

/** One round of three 12 s text questions, each with its own 2 s song. */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: SONGS.map((id) => ({ id, type: "audio", mime: "audio/mpeg", name: `${id}.mp3`, bytes: MP3.length, seconds: 2 })),
  quiz: {
    id: "order-quiz", name: "Song night", createdAt: "2026-12-02T10:00:00.000Z", updatedAt: "2026-12-02T10:00:00.000Z", language: "en", settings: { teams: 2, music: true },
    rounds: [{ id: "r1", kind: "standard", name: "Songs", defaults: { seconds: 12, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions: SONGS.map((song, index) => open(`q${String(index + 1)}`, `Question ${String(index + 1)}?`, song)) }],
  },
};

test("a question longer than its song moves on to the quiz's next different song, again and again, never looping one", async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ], SONGS.map((id) => ({ quizId: "order-quiz", id, mime: "audio/mpeg", base64: MP3.toString("base64") })));
  await page.reload();
  // Every song the music starts (an audio element that is not on the page), once per element: its address, and whether it loops.
  await page.evaluate(() => {
    const played: { readonly src: string; readonly loop: boolean }[] = [];
    const seen = new WeakSet<HTMLMediaElement>();
    Object.assign(window, { quizMusicPlayed: played });
    const play = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "play")?.value as (this: HTMLMediaElement) => Promise<void>;
    HTMLMediaElement.prototype.play = function patched(this: HTMLMediaElement): Promise<void> {
      if (!this.isConnected && !seen.has(this)) {
        seen.add(this);
        played.push({ src: this.src, loop: this.loop });
      }
      return play.call(this);
    };
  });
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
  for (const screen of ["teams", "rules"]) {
    await page.keyboard.press("Space");
    await expect(stage(page).locator(`[data-view="${screen}"], [data-view="${screen}-view"]`)).toBeVisible();
  }
  await page.keyboard.press("Space");
  await expect(stage(page).locator(".quiz-slide-prompt")).toHaveText("Question 1?");
  const played = (): Promise<{ readonly src: string; readonly loop: boolean }[]> => page.evaluate(() => (window as unknown as { quizMusicPlayed: { src: string; loop: boolean }[] }).quizMusicPlayed);
  // Three songs within the question's 12 s: its own, then two others — the address changed at least twice.
  await expect.poll(async () => (await played()).length, { timeout: 11_000 }).toBeGreaterThanOrEqual(3);
  const songs = await played();
  expect(songs.every((song) => !song.loop && song.src.startsWith("blob:"))).toBe(true);
  for (let index = 1; index < songs.length; index += 1) expect(songs[index]?.src).not.toBe(songs[index - 1]?.src);
  expect(new Set(songs.slice(0, 3).map((song) => song.src)).size).toBe(3);
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("the quiz's songs play between the rounds too: while the answers are announced and on the score screen", async ({ page }) => {
  test.slow();
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ], SONGS.map((id) => ({ quizId: "order-quiz", id, mime: "audio/mpeg", base64: MP3.toString("base64") })));
  await page.reload();
  // The music's audio elements are never on the page: each one made is kept, to ask whether one is playing.
  await page.evaluate(() => {
    const made: HTMLMediaElement[] = [];
    Object.assign(window, { quizMusicMade: made });
    const play = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "play")?.value as (this: HTMLMediaElement) => Promise<void>;
    HTMLMediaElement.prototype.play = function patched(this: HTMLMediaElement): Promise<void> {
      if (!this.isConnected && !made.includes(this)) made.push(this);
      return play.call(this);
    };
  });
  const playing = (): Promise<boolean> => page.evaluate(() => (window as unknown as { quizMusicMade: HTMLMediaElement[] }).quizMusicMade.some((audio) => !audio.paused));
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
  const reach = async (view: string): Promise<void> => {
    for (let press = 0; press < 20 && !(await stage(page).locator(`[data-view="${view}"]`).isVisible()); press += 1) {
      await page.keyboard.press("Space");
      await page.waitForTimeout(150);
    }
    await expect(stage(page).locator(`[data-view="${view}"]`)).toBeVisible();
  };
  await reach("answers");
  await expect.poll(playing).toBe(true);
  // The answer slides are the host's to read: silent.
  await page.keyboard.press("Space");
  await expect(stage(page).locator('[data-view="answers"]')).toBeHidden();
  await expect.poll(playing).toBe(false);
  await reach("score");
  await expect.poll(playing).toBe(true);
  await page.keyboard.press("Escape");
});
