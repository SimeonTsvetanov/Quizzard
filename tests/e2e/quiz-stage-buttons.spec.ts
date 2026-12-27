import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { looks, press, sticksOut } from "./support/press.ts";
import { tool } from "./support/quiz-desk.ts";

// The host's controls on the stage, pressed like a person presses them (hotfix 0.45.1, DECISIONS 2026-12-02). Moni tried
// the shootout on 0.45.0 — BG, dark, heroes on, five teams, a right / wrong question — and "could not press the buttons
// for who got it right": each press did take (the element at the button's centre was the button), but a round button had
// no pressed look, and nothing else on the stage changes until every level team is marked and the answer is shown. Every
// spec had pressed them with `click()` and read `aria-pressed`. Here each control — the shootout's ✓ / ✕, its number
// field and "No answer", Skip, the tie screen's − / + and Winner, the score entry's steppers, and the host panel's marks —
// is pressed with a real pointer at its centre (support/press.ts: the control must be what is drawn there; a tap on the
// phone project), and what the host sees must change: the toggle's look, the circle filled, the points. 2, 3, 5, 8 and
// 12 and 13 teams at Moni's size and four more, heroes on and off, English and Bulgarian.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const answerView = (page: Page) => stage(page).locator('[data-view="shootout-answer"]');

const QUIZ_ID = "stage-buttons";
const DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
const text = (id: string, prompt: string, answer: object): object => ({ id, kind: "text", prompt, answer });
const quizFile = (language: "en" | "bg"): object => ({
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Stage buttons", createdAt: "2026-12-02T08:00:00.000Z", updatedAt: "2026-12-02T08:00:00.000Z", language, settings: { teams: 5 },
    rounds: [
      { id: "r1", kind: "standard", name: "History", defaults: DEFAULTS, questions: [text("r1q", "A question of History?", { type: "open", text: "Yes" })] },
      { id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: DEFAULTS, questions: [
        text("tq1", "Кой е най-високият водопад в света?", { type: "open", text: "Анхел" }),
        text("tq2", "In what year did the Berlin Wall fall?", { type: "number", value: 1989 }),
        text("tq3", "Name the longest river in Africa.", { type: "open", text: "The Nile" }),
      ] },
    ],
  },
});

/** Moni's teams, then more up to thirteen. */
const NAMES = ["Бангинзъ", "Stichy", "B2", "Мелончело на очи", "B3", "Owls", "Foxes", "Bears", "Long Team Name Number Nine", "Wolves", "Hawks", "Otters", "Badgers"];

/** A saved game on the title screen: `count` teams level on 3 points (all of them shoot), the heroes on or off. */
function savedGame(count: number, heroes: boolean): object {
  const teams = NAMES.slice(0, count).map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(teams.map((team) => [team.id, 3])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: count + 1, scores, bonus: {}, winner: null, auto: false, heroes, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Puts the quiz and its saved game in place and plays it, on the title screen. */
async function play(page: Page, count: number, heroes: boolean, language: "en" | "bg"): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quizFile(language)]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(savedGame(count, heroes)) });
  await page.reload();
  await press(root(page).locator(".quiz-card button").first());
  await press(tool(page).locator("[data-play-quiz]"));
  await expect(shown(page)).toHaveAttribute("data-view", "title");
}

/** Jumps by the menu (pressed like a person) to the last screen named `screen`. */
async function jump(page: Page, screen: string): Promise<void> {
  await page.keyboard.press("KeyM");
  await press(page.locator(`[data-dialog="menu"] [data-jump-screen="${screen}"]`).last());
}

/** Waits for the player's entrances and for two frames. */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) || animation.playState === "finished"));
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); }));
}

/** From the board after the last round to the tiebreak's first answer: the opening, its question, its answer. */
async function toShootoutAnswer(page: Page): Promise<void> {
  await jump(page, "board");
  await expect(shown(page)).toHaveAttribute("data-view", "board");
  for (const view of ["shootout", "slide-view", "shootout-answer"]) {
    await page.keyboard.press("Space");
    await expect(shown(page)).toHaveAttribute("data-view", view);
  }
  await settle(page);
}

/** Rows that leave the stage across (Moni's right column ran past its right edge). */
const rowsOutside = (page: Page): Promise<string[]> => stage(page).evaluate((element) => {
  const outer = element.getBoundingClientRect();
  return [...element.querySelectorAll<HTMLElement>(".qp-shoot-row")].filter((row) => {
    const inner = row.getBoundingClientRect();
    return inner.left < outer.left - 1 || inner.right > outer.right + 1;
  }).map((row) => row.querySelector(".qp-shoot-name")?.textContent ?? "?");
});

/** Presses a toggle that is off: it must be on afterwards and look different (the host sees the press). */
async function pressOn(toggle: Locator, other: Locator): Promise<void> {
  const before = await looks(toggle);
  await press(toggle);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(other).toHaveAttribute("aria-pressed", "false");
  expect(await looks(toggle), "a toggle that is on looks pressed").not.toBe(before);
  expect(await looks(toggle), "and not like the one beside it").not.toBe(await looks(other));
}

const dotOf = (scope: Locator, teamId: string): Promise<string | null> => scope.locator(`[data-track-team="${teamId}"] .qp-shoot-dot`).first().getAttribute("data-dot");

/**
 * The right / wrong question: each team's ✓ then ✕ before the reveal (the look changes, nothing else may), the reveal,
 * then ✓ for team 1: the question counts, its circle fills and its row scores.
 */
async function marksEveryTeam(page: Page, count: number): Promise<void> {
  const view = answerView(page);
  expect(await rowsOutside(page), "rows inside the stage").toEqual([]);
  for (let n = 1; n <= count; n += 1) {
    const right = view.locator(`[data-shoot-right="t${String(n)}"]`);
    const wrong = view.locator(`[data-shoot-wrong="t${String(n)}"]`);
    await pressOn(right, wrong);
    await pressOn(wrong, right);
  }
  await page.keyboard.press("Space");
  await expect(view.locator("[data-shoot-answer]")).toBeVisible();
  expect(await dotOf(view, "t1")).toBe("missed");
  await press(view.locator('[data-shoot-right="t1"]'));
  await expect(view.locator('[data-shoot-team="t1"]')).toHaveAttribute("data-scored", "");
  expect(await dotOf(view, "t1")).toBe("scored");
  await expect(view.locator('[data-shoot-right="t1"]')).toHaveAttribute("aria-pressed", "true");
}

const COUNTS = [2, 3, 5, 8, 12, 13] as const;
/** Moni's stage (1000 × 471 under the bar), the matrix's low laptop, a laptop, a full-HD screen; the phone's two ways. */
const WIDE_SIZES = [[1000, 532], [1000, 474], [1280, 720], [1920, 1080]] as const;
const PHONE_SIZES = [[390, 844], [844, 390]] as const;
const languageOf = (count: number): "en" | "bg" => (count % 2 === 1 ? "bg" : "en");

for (const [width, height] of [...WIDE_SIZES, ...PHONE_SIZES]) {
  const isPhone = width < 900 && height < 900;
  for (const heroes of [true, false]) {
    test(`${String(width)}×${String(height)}, heroes ${heroes ? "on" : "off"}: every team's ✓ and ✕ in the shootout take a real press and show it`, async ({ page, isMobile }) => {
      test.skip(isMobile !== isPhone, isPhone ? "a phone's size: the phone project taps it" : "a wide screen's size: the desktop project clicks it");
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height });
      for (const count of COUNTS) {
        await test.step(`${String(count)} teams`, async () => {
          await play(page, count, heroes, languageOf(count));
          await toShootoutAnswer(page);
          await expect(answerView(page).locator(".qp-shoot-hero > .qh-figure")).toHaveCount(heroes ? count : 0);
          await marksEveryTeam(page, count);
        });
      }
    });
  }
}

/** The number question: Moni's rows marked wrong, the reveal, then on to the second question's answer. */
async function toNumberAnswer(page: Page, count: number): Promise<Locator> {
  const view = answerView(page);
  for (let n = 1; n <= count; n += 1) await press(view.locator(`[data-shoot-wrong="t${String(n)}"]`));
  await page.keyboard.press("Space");
  await expect(view.locator("[data-shoot-result]")).toBeVisible();
  for (const name of ["slide-view", "shootout-answer"]) {
    await page.keyboard.press("Space");
    await expect(shown(page)).toHaveAttribute("data-view", name);
  }
  await settle(page);
  return view;
}

/** The tie screen's − / + change each team's points, Winner is a toggle that looks pressed. */
async function tieControls(page: Page, count: number): Promise<void> {
  const tie = stage(page).locator('[data-view="tie"]');
  await expect(tie).toBeVisible();
  await settle(page);
  for (let n = 1; n <= count; n += 1) {
    const card = tie.locator(`[data-tie-team="t${String(n)}"]`);
    const points = await card.locator(".qp-tie-points").textContent();
    await press(card.locator(`[data-focus="tie-more:t${String(n)}"]`));
    await expect(card.locator(".qp-tie-points")).not.toHaveText(points ?? "");
    await press(card.locator(`[data-focus="tie-less:t${String(n)}"]`));
    await expect(card.locator(".qp-tie-points")).toHaveText(points ?? "");
  }
  const pick = tie.locator('[data-pick-winner="t1"]');
  const before = await looks(pick);
  await press(pick);
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  await expect(tie.locator('[data-tie-team="t1"]')).toHaveAttribute("data-winner", "");
  expect(await looks(pick)).not.toBe(before);
}

for (const [width, height] of [[1000, 532], [390, 844]] as const) {
  const isPhone = width < 900;
  for (const count of [5, 12] as const) {
    test(`${String(width)}×${String(height)}, ${String(count)} teams: the number field, "No answer", Skip and the tie screen's − / + and Winner take real presses`, async ({ page, isMobile }) => {
      test.skip(isMobile !== isPhone, isPhone ? "a phone's size: the phone project taps it" : "a wide screen's size: the desktop project clicks it");
      await page.setViewportSize({ width, height });
      await play(page, count, true, languageOf(count));
      await toShootoutAnswer(page);
      const view = await toNumberAnswer(page, count);
      const field = view.locator('[data-shoot-field="t1"]');
      await press(field);
      await expect(field).toBeFocused();
      await page.keyboard.type("1990");
      await page.keyboard.press("Enter");
      await expect(view.locator('[data-shoot-read="t1"]')).not.toBeEmpty();
      await field.blur();
      await expect(field).toHaveValue("1990");
      const none = view.locator('[data-shoot-none="t2"]');
      const before = await looks(none);
      await press(none);
      await expect(none).toHaveAttribute("aria-pressed", "true");
      expect(await looks(none)).not.toBe(before);
      await press(view.locator("[data-shoot-skip]"));
      await tieControls(page, count);
    });
  }
}

for (const [width, height] of [[1000, 532], [1280, 720], [390, 844], [844, 390]] as const) {
  const isPhone = width < 900 && height < 900;
  test(`${String(width)}×${String(height)}: the score entry's − and + change every team's points on a real press`, async ({ page, isMobile }) => {
    test.skip(isMobile !== isPhone, isPhone ? "a phone's size: the phone project taps it" : "a wide screen's size: the desktop project clicks it");
    await page.setViewportSize({ width, height });
    await play(page, 8, true, "bg");
    await jump(page, "score");
    await expect(shown(page)).toHaveAttribute("data-view", /^(score|tally)$/);
    if (!(await stage(page).locator('[data-focus="score:t1:more"]').isVisible())) await page.keyboard.press("Space");
    await settle(page);
    for (let n = 1; n <= 8; n += 1) {
      const field = stage(page).locator(`[data-focus="score:t${String(n)}"]`);
      const value = await field.inputValue();
      await press(stage(page).locator(`[data-focus="score:t${String(n)}:more"]`));
      await expect(field).toHaveValue(String(Number(value) + 1));
      await press(stage(page).locator(`[data-focus="score:t${String(n)}:less"]`));
      await expect(field).toHaveValue(value);
    }
  });
}

test("presenter mode: the host panel's ✓ and ✕ take a real press and show it; the room's window shows the result at the reveal", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "the audience window is a wide screen's tool");
  await page.setViewportSize({ width: 1280, height: 860 });
  await play(page, 5, true, "bg");
  await jump(page, "board");
  for (let n = 0; n < 3; n += 1) await page.keyboard.press("Space");
  const opened = context.waitForEvent("page");
  await press(page.locator('.qp-bar [data-control="audience"]'));
  const audience = await opened;
  const room = audience.locator('.qp-stage[data-stage="live"] [data-view="shootout-answer"]');
  await expect(room).toBeVisible();
  const panel = page.locator("[data-panel] .qp-host-controls");
  for (let n = 1; n <= 5; n += 1) {
    const right = panel.locator(`[data-shoot-right="t${String(n)}"]`);
    const wrong = panel.locator(`[data-shoot-wrong="t${String(n)}"]`);
    await pressOn(right, wrong);
    await pressOn(wrong, right);
  }
  await page.keyboard.press("Space");
  await expect(room.locator("[data-shoot-result]")).toBeVisible();
  await press(panel.locator('[data-shoot-right="t1"]'));
  await expect(room.locator('[data-shoot-team="t1"]')).toHaveAttribute("data-scored", "");
  expect(await dotOf(room, "t1")).toBe("scored");
});

// The independent check of 0.45.1: the host panel's break card ran "End the break" past a 1000 px window (BG), and the
// Undo strip of a skip stood over "Play the tiebreak questions" on an upright phone for its five seconds.
for (const [width, height, count] of [[1000, 532, 12], [1000, 532, 5], [1280, 720, 5]] as const) {
  test(`presenter mode, ${String(width)}×${String(height)}, ${String(count)} teams: the break card's buttons stay in the window and "End the break" takes a real press`, async ({ page, context, isMobile }) => {
    test.skip(isMobile, "the audience window is a wide screen's tool");
    await page.setViewportSize({ width, height });
    await play(page, count, true, "bg");
    const opened = context.waitForEvent("page");
    await press(page.locator('.qp-bar [data-control="audience"]'));
    const room = (await opened).locator('.qp-stage[data-stage="live"] [data-curtain-box]');
    const card = page.locator('[data-panel] [data-card="break"]');
    await press(card.locator('[data-host-break="5"]'));
    await expect(room).toHaveAttribute("data-curtain", "break");
    for (const button of await card.locator("button:visible").all()) expect(await sticksOut(button, card)).toBe("");
    await press(card.locator('[data-host-break="end"]'));
    await expect(room).toBeHidden();
  });
}

for (const [width, height] of [[390, 844], [844, 390], [1000, 532]] as const) {
  const isPhone = width < 900 && height < 900;
  test(`${String(width)}×${String(height)}: after a skip the Undo strip covers no control, and "Play the tiebreak questions" takes a real press at once`, async ({ page, isMobile }) => {
    test.skip(isMobile !== isPhone, isPhone ? "a phone's size: the phone project taps it" : "a wide screen's size: the desktop project clicks it");
    await page.setViewportSize({ width, height });
    await play(page, 8, true, "bg");
    await toShootoutAnswer(page);
    await press(answerView(page).locator("[data-shoot-skip]"));
    await expect(shown(page)).toHaveAttribute("data-view", "tie");
    await settle(page);
    await expect(page.locator("[data-undo-strip]")).toBeVisible();
    await press(stage(page).locator("[data-shoot-replay]"));
    await expect(shown(page)).toHaveAttribute("data-view", "shootout");
  });
}
