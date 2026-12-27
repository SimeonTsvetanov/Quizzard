import { expect, test, type Page } from "@playwright/test";
import { axe, newQuizFirstQuestion, root, screen, view } from "./support/quiz-ux.ts";
import { isDesk, tool } from "./support/quiz-desk.ts";

// The celebration of a first playable quiz (design research 2026-12-05, Top 10 #10; Quizmage 0.53.0): when Play is
// first on show after the edit that gave the first question its answer, a line says the quiz is ready and a burst
// of gold stars leaves Play while Play rises — at most 600 ms, ended by any tap or key, never in the way of a press,
// and once per device (kept in the creator's storage area). With reduced motion only the line is shown.
// After a game the player already celebrates (the podium rises; with heroes, the award ceremony and confetti), so
// nothing is added there.

const KEPT = "quizzard-quiz:v1:celebrated.firstPlayable";
const note = (page: Page) => tool(page).locator("[data-ready-note]");
const burst = (page: Page) => tool(page).locator("[data-burst]");

/** What the page saw of the burst (recorded by {@link watchBurst}). */
interface BurstLog {
  /** How many bursts were added. */
  readonly added: number;
  /** Play was rising when the burst came. */
  readonly lifted: boolean;
  /** The latest end of an animation running when the burst came, in ms after it — but for the line's own quiet end in the workspace. */
  readonly longestMs: number;
  /** How long the burst stayed, in ms; -1 while it is there. */
  readonly stayedMs: number;
  /** With `skipWith`: the burst and Play's lift were gone right after the key or the tap. */
  readonly endedAtOnce: boolean | null;
}

/**
 * Records every burst from now on; with `skipWith`, presses a key or taps the page the moment the burst comes.
 * @param page - the page
 * @param skipWith - how to end it at once, or nothing to let it run
 */
async function watchBurst(page: Page, skipWith: "key" | "tap" | null = null): Promise<void> {
  await page.evaluate((skip) => {
    const log = { added: 0, lifted: false, longestMs: 0, stayedMs: -1, endedAtOnce: null as boolean | null };
    Object.assign(window, { burstLog: log });
    let shown: { at: number; element: Element } | null = null;
    new MutationObserver(() => {
      const found = document.querySelector("[data-burst]");
      if (found && shown?.element !== found) {
        shown = { at: performance.now(), element: found };
        log.added += 1;
        const play = document.querySelector("[data-play-quiz]");
        log.lifted = play?.hasAttribute("data-celebrate") ?? false;
        const now = document.timeline.currentTime;
        log.longestMs = Math.max(0, ...document.getAnimations().filter((one) => (one.effect as KeyframeEffect | null)?.target?.matches("[data-ready-note]") === false && one.effect?.getComputedTiming().iterations !== Infinity).map((one) => Number(one.effect?.getComputedTiming().endTime ?? 0) - (Number(now) - Number(one.startTime ?? now))));
        if (skip === "key") document.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
        if (skip === "tap") document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        if (skip !== null) log.endedAtOnce = !found.isConnected && play?.hasAttribute("data-celebrate") === false;
      }
      if (!found && shown && log.stayedMs < 0) log.stayedMs = performance.now() - shown.at;
    }).observe(document.body, { childList: true, subtree: true });
  }, skipWith);
}

const burstLog = (page: Page): Promise<BurstLog> => page.evaluate(() => Reflect.get(window, "burstLog") as BurstLog);

/** "New quiz" → Create → its round → "Add question", the question and the answer — then Done and the quiz itself, where Play is (one more step on a phone). */
async function makeFirstQuestion(page: Page, prompt: string): Promise<void> {
  await newQuizFirstQuestion(page);
  await page.keyboard.type(prompt);
  await root(page).locator("[data-open-answer]").fill("The Seine");
}

async function toPlay(page: Page): Promise<void> {
  if (isDesk(page)) {
    await page.keyboard.press("Tab"); // Play is beside the form: the moment is the answer's field being left
    await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
    return;
  }
  await root(page).locator("[data-done]").click();
  await expect(screen(page, "round")).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) < 700) await root(page).locator("[data-up]:visible").first().click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
}

test("the first playable quiz is celebrated once: a line, a burst of stars from Play that ends by itself within 600 ms", async ({ page }) => {
  await page.goto("./#/quiz");
  await makeFirstQuestion(page, "Which river flows through Paris?");
  expect(await page.evaluate((key) => localStorage.getItem(key), KEPT)).toBeNull();
  await watchBurst(page);
  await toPlay(page);
  await expect(note(page)).toHaveText("Your quiz is ready to play.");
  await expect(note(page)).toHaveAttribute("role", "status");
  await expect.poll(async () => (await burstLog(page)).stayedMs).toBeGreaterThanOrEqual(0);
  const log = await burstLog(page);
  expect(log.added).toBe(1);
  expect(log.lifted).toBe(true);
  expect(log.longestMs).toBeLessThanOrEqual(600);
  expect(log.stayedMs).toBeLessThanOrEqual(700); // 600 ms and a frame or two of the test's own clock
  await expect(tool(page).locator("[data-play-quiz][data-celebrate]")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEPT)).toBe("true");
  await axe(page, "quiz with the ready line");

  // Once per device: after a reload, a second new quiz becomes playable without it.
  await page.goto("./#/quiz");
  await page.reload();
  await watchBurst(page);
  await makeFirstQuestion(page, "Which river flows through Rome?");
  await toPlay(page);
  await expect(note(page)).toHaveCount(0);
  expect((await burstLog(page)).added).toBe(0);
});

for (const skipWith of ["key", "tap"] as const) {
  test(`a ${skipWith} ends the burst at once and Play still answers`, async ({ page }) => {
    await page.goto("./#/quiz");
    await makeFirstQuestion(page, "Which river flows through Paris?");
    await watchBurst(page, skipWith);
    await toPlay(page);
    await expect.poll(async () => (await burstLog(page)).endedAtOnce).toBe(true);
    await expect(burst(page)).toHaveCount(0);
    await expect(note(page)).toHaveText("Your quiz is ready to play."); // the line stays: it is not motion
    await tool(page).locator("[data-play-quiz]").click();
    await expect(view(page, "title")).toBeVisible();
  });
}

test("Play can be pressed during the burst: the stars take no press", async ({ page }) => {
  await page.goto("./#/quiz");
  await makeFirstQuestion(page, "Which river flows through Paris?");
  await watchBurst(page);
  await toPlay(page);
  expect(await burst(page).evaluate((element) => getComputedStyle(element).pointerEvents).catch(() => "none")).toBe("none");
  await tool(page).locator("[data-play-quiz]").click();
  await expect(view(page, "title")).toBeVisible();
});

test("with reduced motion only the line is shown — in Bulgarian too", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./?lang=bg#/quiz");
  await makeFirstQuestion(page, "Коя река минава през Париж?");
  await watchBurst(page);
  await toPlay(page);
  await expect(note(page)).toHaveText("Куизът Ви е готов за игра.");
  await page.waitForTimeout(700);
  const log = await burstLog(page);
  expect(log.added).toBe(0);
  expect(await tool(page).locator("[data-play-quiz]").getAttribute("data-celebrate")).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key), KEPT)).toBe("true");
});

test("Settings → Your data clears it with the quizzes: the next first playable quiz is celebrated again", async ({ page }) => {
  await page.goto("./#/quiz");
  await makeFirstQuestion(page, "Which river flows through Paris?");
  await toPlay(page);
  await expect(note(page)).toBeVisible();
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="settings"]').click();
  const settings = page.locator('dialog[data-dialog="settings"][open]');
  await settings.locator('[data-area="quiz"]').getByRole("button", { name: "Clear Quizzes data" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(settings.locator('[data-area="quiz"] .row-value')).toHaveText("Nothing saved");
  expect(await page.evaluate((key) => localStorage.getItem(key), KEPT)).toBeNull();
  await settings.getByRole("button", { name: "Close" }).click();
  // Closed, Settings steps back over its own history entry (app/src/router/layers.ts): a reload while that step is on
  // its way would be cancelled by it, or land on Settings' entry — no person reloads within those milliseconds.
  await expect.poll(() => new URL(page.url()).hash).toBe("#/quiz");
  await page.goto("./#/quiz");
  await page.reload();
  await makeFirstQuestion(page, "Which river flows through Rome?");
  await toPlay(page);
  await expect(note(page)).toHaveText("Your quiz is ready to play.");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the ready line and the burst have no serious accessibility problem (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("./#/quiz");
    await makeFirstQuestion(page, "Which river flows through Paris?");
    await toPlay(page);
    await expect(note(page)).toBeVisible();
    await axe(page, `ready line (${colorScheme})`);
  });
}
