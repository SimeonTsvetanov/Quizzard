import { expect, test, type Locator, type Page } from "@playwright/test";
import { type SeedFile, control, openQuizAgain, panel, playWithHeroes as play, pubNight, root, screen, stage, fixedCast, castName, heroesOnFromTitle } from "./support/quiz-ux.ts";
import { openQuizTool, tool } from "./support/quiz-desk.ts";

// The walk (owner, 2026-11-24: "check everything on all screens"): on a small phone, a large phone,
// a tablet, a laptop and a projector every screen of the creator and of the player is visited, every
// visible button, link and switch is pressed once from a fresh state and must do something; nothing
// may stand outside the window, nothing may log an error; Back — the browser's, the in-app link,
// Escape in a dialog, the header's arrow — lands where a person expects with the focus restored; and
// the main rows are symmetric to the pixel. The viewports are set here, so one project (Chromium) runs it.
// Every test starts from a fresh page and a library of its own, so they run side by side: the file is about a
// hundred tests and a quarter of an hour in a row, and CI splits a file between its shards only this way.
test.describe.configure({ mode: "parallel" });

// A new game's random hero cast is fixed (support/quiz-ux.ts fixedCast) and its heroes switched on over the teams
// (support heroesOnFromTitle; H-15: a new game has them off): its teams are "Quizmage", "B1", "Resident" … — read
// through castName, so a new mascot changes no spec.
test.beforeEach(async ({ context }) => { await fixedCast(context); });
const TEAM_1 = castName(1);
const TEAM_2 = castName(2);

const SIZES = [[360, 740], [412, 915], [800, 1100], [1280, 860], [1920, 1080]] as const;
const CONTROLS = "button, a[href], summary, input:not([type=file]):not([type=text]):not([type=search]), select";

/** Collects what must never happen while a page is used. */
function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`error: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource|net::ERR/.test(message.text())) errors.push(`console: ${message.text()}`); });
  return errors;
}

/** Things a press may do that leave no trace in the page: counted from outside. */
interface Outside { count: number }
function outside(page: Page): Outside {
  const seen: Outside = { count: 0 };
  page.on("download", () => { seen.count += 1; });
  page.on("filechooser", () => { seen.count += 1; });
  page.context().on("page", (opened) => { seen.count += 1; void opened.close().catch(() => undefined); });
  return seen;
}

/**
 * Everything a press can change, as one string. A press may open another document (the library's "Join a game" is a
 * link to /join): read while that one is still being parsed it has no body yet, and its text is empty.
 */
const fingerprint = (page: Page): Promise<string> => page.evaluate(() => {
  const states = [...document.querySelectorAll("[aria-pressed], [aria-expanded], [aria-current], details, dialog, input, select, [data-screen], [data-view], [hidden]")]
    .map((element) => `${element.tagName}${element.getAttribute("aria-pressed") ?? ""}${element.getAttribute("aria-expanded") ?? ""}${String((element as HTMLDetailsElement).open)}${String((element as HTMLInputElement).checked)}${(element as HTMLInputElement).value}${element.getAttribute("data-screen") ?? ""}${element.getAttribute("data-view") ?? ""}${String((element as HTMLElement).hidden)}`).join("|");
  const active = document.activeElement;
  return [document.querySelector("body")?.innerText ?? "", states, active ? `${active.tagName}${active.getAttribute("aria-label") ?? ""}${active.getAttribute("data-focus") ?? ""}` : "", location.href, JSON.stringify(history.state), String(history.length), document.documentElement.getAttribute("data-printed") ?? "", document.documentElement.getAttribute("data-fullscreen") ?? "", JSON.stringify(Object.entries(localStorage))].join("§");
});

/** The controls that stand outside the window, and whether the page scrolls sideways. */
const strays = (page: Page, scope: string): Promise<string[]> => page.evaluate(({ selector, controls }) => {
  const found: string[] = [];
  if (document.documentElement.scrollWidth > window.innerWidth) found.push(`the page scrolls sideways by ${String(document.documentElement.scrollWidth - window.innerWidth)} px`);
  for (const element of document.querySelectorAll<HTMLElement>(selector.split(",").map((one) => controls.split(",").map((control) => `${one.trim()} ${control.trim()}`).join(",")).join(","))) {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (box.width <= 2 || style.visibility === "hidden" || style.opacity === "0" || element.closest("[hidden], [inert]")) continue;
    if (box.left < -0.5 || box.right > window.innerWidth + 0.5) found.push(`${element.tagName} “${(element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, 30)}” ${String(Math.round(box.left))}–${String(Math.round(box.right))}`);
  }
  return found;
}, { selector: scope, controls: CONTROLS });

/**
 * Whether a press changed the page. While the press's own navigation swaps the document the page cannot be read
 * (Playwright: "Execution context was destroyed"): that is not an answer yet, so the poll asks again — and a page
 * that can never be read still ends as "did nothing".
 */
const hasChanged = (page: Page, before: string): Promise<boolean> => fingerprint(page).then((now) => now !== before, () => false);

/** One place of the walk: how to get there from nothing, and where its controls are. */
interface Place {
  readonly name: string;
  readonly scope: string;
  open(page: Page): Promise<void>;
}

const describeControl = (control: Locator): Promise<string> => control.evaluate((element) => `${element.tagName.toLowerCase()} “${(element.getAttribute("aria-label") ?? element.textContent).trim().replace(/\s+/g, " ").slice(0, 40)}”`);

/**
 * Presses every control of a place once, each from a fresh state.
 * @returns the controls that did nothing, and the strays of the place
 */
async function pressAll(page: Page, place: Place, seen: Outside): Promise<string[]> {
  const problems: string[] = [];
  await place.open(page);
  problems.push(...(await strays(page, place.scope)).map((stray) => `${place.name}: outside the window — ${stray}`));
  const selector = place.scope.split(",").map((one) => CONTROLS.split(",").map((control) => `${one.trim()} ${control.trim()}`).join(",")).join(",");
  const count = await page.locator(selector).count();
  for (let index = 0; index < count; index += 1) {
    const target = page.locator(selector).nth(index);
    const isOff = await target.evaluate((element) => !(element as HTMLElement).checkVisibility({ visibilityProperty: true, opacityProperty: true }) || (element as HTMLButtonElement).disabled || element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-drag")).catch(() => true);
    if (isOff) continue;
    const label = await describeControl(target);
    const before = await fingerprint(page);
    const events = seen.count;
    await target.click({ timeout: 4000 }).catch((error: unknown) => { problems.push(`${place.name}: ${label} cannot be pressed — ${String(error).split("\n")[0] ?? ""}`); });
    await expect.poll(async () => seen.count !== events || (await hasChanged(page, before)), { timeout: 2500 }).toBe(true).catch(() => { problems.push(`${place.name}: ${label} did nothing`); });
    await place.open(page); // a fresh state for the next control
  }
  return problems;
}

/** Puts the quiz back as it was and shows the library (a press before may have changed anything). */
async function fresh(page: Page, file: SeedFile): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await page.evaluate(() => { localStorage.clear(); });
  await openQuizAgain(page, file);
}

const QUIZ = pubNight();

const CREATOR: readonly Place[] = [
  { name: "library", scope: '[data-screen="library"]', open: async (page) => { await fresh(page, QUIZ); await page.goBack(); await expect(screen(page, "library")).toBeVisible(); } },
  { name: "quiz", scope: ".quiz-pane--rounds", open: async (page) => { await fresh(page, QUIZ); await root(page).locator("[data-quiz-more] summary").click(); } },
  { name: "round", scope: ".quiz-pane--round", open: async (page) => { await fresh(page, QUIZ); await root(page).locator('[data-focus="round:r1"]').click(); await root(page).locator("[data-round-settings] summary").click(); await expect(root(page).locator("[data-duplicate-round]")).toBeVisible(); } },
  { name: "editor", scope: '[data-screen="editor"]', open: async (page) => { await fresh(page, QUIZ); await root(page).locator('[data-focus="round:r1"]').click(); await root(page).locator('[data-focus="question:q3"]').click(); await expect(screen(page, "editor")).toBeVisible(); } },
  { name: "editor, multiple choice", scope: ".quiz-options, [data-add-option]", open: async (page) => { await fresh(page, QUIZ); await root(page).locator('[data-focus="round:r1"]').click(); await root(page).locator('[data-focus="question:q1"]').click(); await root(page).locator(".quiz-form .quiz-chip", { hasText: "Multiple choice" }).click(); await expect(root(page).locator("[data-add-option]")).toBeVisible(); } },
  { name: "preview", scope: '[data-screen="preview"]', open: async (page) => { await fresh(page, QUIZ); await tool(page).locator("[data-preview-quiz]").click(); await expect(screen(page, "preview")).toBeVisible(); await root(page).locator("[data-next]").click(); } },
  { name: "a question's More list", scope: "[data-sheet]", open: async (page) => { await fresh(page, QUIZ); await root(page).locator('[data-focus="round:r1"]').click(); await root(page).locator('[data-question="q2"] [data-more]').click(); await expect(root(page).locator("[data-sheet]")).toBeVisible(); } },
  { name: "a round's More list", scope: "[data-sheet]", open: async (page) => { await fresh(page, QUIZ); await root(page).locator('[data-round-card="r1"] [data-more]').click(); await expect(root(page).locator("[data-sheet]")).toBeVisible(); } },
];

const DESK_FORM = ".quiz-desk-form";
const DESK_SIDE = ".quiz-desk-side";
const DESK_BAR = '[data-header-slot="quiz"]';

/** Opens a quiz in the workspace with one of its rows selected. */
async function deskAt(page: Page, file: SeedFile, focus: string): Promise<void> {
  await fresh(page, file);
  await root(page).locator(`[data-focus="${focus}"]`).click();
  await expect(root(page).locator(`[data-focus="${focus}"]`)).toHaveAttribute("aria-current", "true");
}

/** The creator on a window at least 1100 px wide: the workspace, part by part, and each list it opens. */
const DESK: readonly Place[] = [
  { name: "library", scope: '[data-screen="library"]', open: async (page) => { await fresh(page, QUIZ); await page.goBack(); await expect(screen(page, "library")).toBeVisible(); } },
  { name: "the bar", scope: DESK_BAR, open: (page) => deskAt(page, QUIZ, "question:q1") },
  { name: "the outline", scope: ".quiz-desk-outline", open: (page) => deskAt(page, QUIZ, "question:q2") },
  { name: "a question with a picture", scope: DESK_FORM, open: (page) => deskAt(page, QUIZ, "question:q3") },
  { name: "the slide and its rows", scope: DESK_SIDE, open: (page) => deskAt(page, QUIZ, "question:q1") },
  { name: "multiple choice", scope: ".quiz-options, [data-add-option]", open: async (page) => { await deskAt(page, QUIZ, "question:q1"); await root(page).locator('.quiz-chip:has(input[value="choice"])').click(); await expect(root(page).locator("[data-add-option]")).toBeVisible(); } },
  { name: "a round", scope: `${DESK_FORM}, ${DESK_SIDE}`, open: (page) => deskAt(page, QUIZ, "round:r1") },
  { name: "a question's list", scope: "[data-sheet]", open: async (page) => { await deskAt(page, QUIZ, "question:q2"); await root(page).locator('[data-question="q2"] [data-more]').click(); await expect(root(page).locator("[data-sheet]")).toBeVisible(); } },
  { name: "a round's list", scope: "[data-sheet]", open: async (page) => { await deskAt(page, QUIZ, "round:r1"); await root(page).locator('[data-round-card="r1"] .quiz-desk-row--round [data-more]').click(); await expect(root(page).locator("[data-sheet]")).toBeVisible(); } },
  { name: "the quiz's list", scope: "[data-sheet]", open: async (page) => { await fresh(page, QUIZ); await openBarMenu(page); } },
  ...(["export", "file", "music"] as const).map((name): Place => ({ name: `the window of ${name}`, scope: "dialog:has([data-quiz-window])", open: async (page) => { await fresh(page, QUIZ); await openQuizTool(page, name); } })),
  { name: "“+ Round”", scope: "[data-sheet]", open: async (page) => { await fresh(page, QUIZ); await root(page).locator("[data-add-round]").click(); await expect(root(page).locator("[data-sheet]")).toBeVisible(); } },
  { name: "“With AI”", scope: "[data-sheet]", open: async (page) => { await fresh(page, QUIZ); await root(page).locator("[data-ai-menu]").click(); await expect(root(page).locator("[data-sheet]")).toBeVisible(); } },
  { name: "a quiz without a round", scope: DESK_FORM, open: async (page) => { await fresh(page, pubNight({ rounds: [] })); await expect(root(page).locator("[data-start-kinds]")).toBeVisible(); } },
  { name: "the tiebreak", scope: `${DESK_FORM}, ${DESK_SIDE}`, open: (page) => deskAt(page, TIEBREAK_QUIZ, "round:tb") },
  { name: "a number question", scope: DESK_FORM, open: async (page) => { await deskAt(page, TIEBREAK_QUIZ, "round:tb"); await root(page).locator('[data-focus="question:tq2"]').click(); await expect(root(page).locator("[data-number-answer]")).toBeVisible(); } },
  { name: "preview", scope: '[data-screen="preview"]', open: async (page) => { await fresh(page, QUIZ); await tool(page).locator("[data-preview-quiz]").click(); await expect(screen(page, "preview")).toBeVisible(); await root(page).locator("[data-next]").click(); } },
];

/** Opens the bar's "⋯". */
async function openBarMenu(page: Page): Promise<void> {
  await tool(page).locator("[data-quiz-more]").click();
  await expect(root(page).locator("[data-sheet]")).toBeVisible();
}

/** Opens Play on a screen of the game by the menu's tile for it. */
async function playAt(page: Page, tile: string | null): Promise<void> {
  await fresh(page, QUIZ);
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page)).toBeVisible();
  await heroesOnFromTitle(page);
  if (tile === null) return;
  await page.keyboard.press("KeyM");
  await page.locator(`[data-dialog="menu"] ${tile}`).first().click();
  await expect(page.locator('[data-dialog="menu"]')).toHaveCount(0);
}

const STAGE = ".qp-player";
/** The score screen with its points entry on show: a wide stage has it at once, an upright or small one after one Next (the answers come first). */
const toPoints = async (page: Page): Promise<void> => {
  await playAt(page, '[data-jump-screen="score"]');
  const more = page.getByRole("button", { name: /^One point more for / }).first();
  if (!(await more.isVisible())) await page.keyboard.press("Space");
  await expect(more).toBeVisible();
};

const PLAYER: readonly Place[] = [
  { name: "stage: title", scope: STAGE, open: (page) => playAt(page, null) },
  { name: "stage: teams", scope: STAGE, open: (page) => playAt(page, '[data-jump-screen="teams"]') },
  { name: "stage: rules", scope: STAGE, open: (page) => playAt(page, '[data-jump-screen="rules"]') },
  { name: "stage: question", scope: STAGE, open: (page) => playAt(page, '[data-jump-screen="question"]') },
  { name: "stage: picture question", scope: ".qp-stage", open: async (page) => { await playAt(page, '[data-jump-screen="question"]'); await page.keyboard.press("Space"); await page.keyboard.press("Space"); } },
  { name: "stage: answer", scope: STAGE, open: (page) => playAt(page, '[data-jump-screen="answer"]') },
  { name: "stage: score entry", scope: STAGE, open: (page) => playAt(page, '[data-jump-screen="score"]') },
  { name: "stage: score entry, the points", scope: STAGE, open: (page) => toPoints(page) },
  { name: "stage: leaderboard", scope: STAGE, open: (page) => playAt(page, '[data-jump-screen="board"]') },
  { name: "stage: tie", scope: STAGE, open: async (page) => { await toPoints(page); for (const team of [TEAM_1, TEAM_2]) await page.getByRole("button", { name: `One point more for ${team}` }).first().click(); await page.keyboard.press("KeyM"); await page.locator('[data-dialog="menu"] [data-jump-screen="tie"]').click(); } },
  { name: "stage: final", scope: STAGE, open: (page) => playAt(page, '[data-jump="end"]') },
  { name: "stage: break", scope: STAGE, open: async (page) => { await playAt(page, '[data-jump-screen="rules"]'); await page.keyboard.press("KeyM"); await page.locator('[data-dialog="menu"] [data-break="5"]').click(); } },
  { name: "menu", scope: '[data-dialog="menu"]', open: async (page) => { await playAt(page, '[data-jump-screen="question"]'); await page.keyboard.press("KeyM"); await expect(page.locator('[data-dialog="menu"]')).toBeVisible(); } },
  { name: "scores dialog", scope: '[data-dialog="scores"]', open: async (page) => { await playAt(page, '[data-jump-screen="board"]'); await page.keyboard.press("KeyS"); await expect(page.locator('[data-dialog="scores"]')).toBeVisible(); } },
];

/** "Pub night" with tiebreak questions (TIEBREAK-PLAN TB-09): a year, a height with its unit and an open answer, kept last. */
const TIEBREAK_QUIZ = pubNight({ rounds: [...QUIZ.quiz.rounds, {
  id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions: [
    { id: "tq1", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } },
    { id: "tq2", kind: "text", prompt: "How high is Mount Everest?", answer: { type: "number", value: 8848.86, unit: "m" } },
    { id: "tq3", kind: "text", prompt: "Name the longest river in Africa.", answer: { type: "open", text: "The Nile" } },
  ],
}] });

/**
 * Opens Play of the tiebreak quiz, makes the first two teams level on first place in the scores dialog (a restored game
 * would lay its "Continuing your last game" strip over the stage's foot for 5 s) and moves on from the last leaderboard.
 * @param presses - Space presses after the leaderboard: 1 = the opening, 2 = question 1, 3 = its answer …
 * @param view - the screen that must be on show then
 */
async function shootoutAt(page: Page, presses: number, view: string): Promise<void> {
  await fresh(page, TIEBREAK_QUIZ);
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page)).toBeVisible();
  await heroesOnFromTitle(page);
  await page.keyboard.press("KeyS");
  for (const cell of ["t1:r1", "t2:r1"]) await page.locator(`[data-cell="${cell}"]`).fill("1");
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-dialog="scores"]')).toHaveCount(0);
  await page.keyboard.press("KeyM");
  await page.locator('[data-dialog="menu"] [data-jump-screen="board"]').last().click();
  await expect(page.locator('[data-dialog="menu"]')).toHaveCount(0);
  for (let n = 0; n < presses; n += 1) await page.keyboard.press("Space");
  await expect(stage(page).locator(".qp-view")).toHaveAttribute("data-view", view);
}

/** The tiebreak, in the creator and on the stage (TB-09): its section and pane, a Number question, every shootout screen. */
const TIEBREAK_CREATOR: readonly Place[] = [
  { name: "quiz, tiebreak section", scope: "[data-tiebreak]", open: async (page) => { await fresh(page, TIEBREAK_QUIZ); await expect(root(page).locator("[data-tiebreak-card]")).toBeVisible(); } },
  { name: "tiebreak round", scope: ".quiz-pane--round", open: async (page) => { await fresh(page, TIEBREAK_QUIZ); await root(page).locator('[data-focus="round:tb"]').click(); await expect(root(page).locator('[data-focus="question:tq1"]')).toBeVisible(); } },
  { name: "editor, number", scope: '[data-screen="editor"]', open: async (page) => { await fresh(page, TIEBREAK_QUIZ); await root(page).locator('[data-focus="round:tb"]').click(); await root(page).locator('[data-focus="question:tq2"]').click(); await expect(root(page).locator("[data-number-answer]")).toBeVisible(); } },
];
const TIEBREAK: readonly Place[] = [
  { name: "stage: tiebreak opening", scope: STAGE, open: (page) => shootoutAt(page, 1, "shootout") },
  { name: "stage: tiebreak question", scope: STAGE, open: (page) => shootoutAt(page, 2, "slide-view") },
  { name: "stage: tiebreak answer, numbers", scope: STAGE, open: (page) => shootoutAt(page, 3, "shootout-answer") },
  { name: "stage: tiebreak answer, right or wrong", scope: STAGE, open: (page) => shootoutAt(page, 9, "shootout-answer") },
  { name: "stage: tie after the tiebreak", scope: STAGE, open: (page) => shootoutAt(page, 11, "tie") },
];

for (const [width, height] of SIZES) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the walk sets its own window sizes: the Chromium project runs it (DECISIONS 2026-11-24)");
    // Reduced motion: a hero scene's caption changes while it plays, and the walk reads the page's text to tell
    // whether a press did something; under reduced motion a scene is its end state at once (DECISIONS 2026-11-30, heroes H-08).
    test.use({ viewport: { width, height }, reducedMotion: "reduce" });
    test.beforeEach(async ({ page }) => {
      // What a press does outside the page is made visible inside it.
      await page.addInitScript(() => {
        window.print = () => { document.documentElement.setAttribute("data-printed", String(Date.now())); };
        Element.prototype.requestFullscreen = function requestFullscreen() { document.documentElement.setAttribute("data-fullscreen", String(Date.now())); return Promise.resolve(); };
      });
    });

    // A window at least 1100 px wide has the workspace, a narrower one the steps (WORKSPACE.md §3, §5).
    const creator = width >= 1100 ? DESK : [...CREATOR, ...TIEBREAK_CREATOR];
    for (const [group, places] of [["creator", creator], ["player", PLAYER], ["tiebreak", TIEBREAK]] as const) {
      for (const place of places) {
        test(`${group} · ${place.name}: every control does something, nothing is outside the window, no error`, async ({ page }) => {
          test.setTimeout(240_000);
          const errors = watch(page);
          const problems = await pressAll(page, place, outside(page));
          expect(problems).toEqual([]);
          expect(errors).toEqual([]);
        });
      }
    }

    test("the host panel and the audience window: every control of the panel works, both windows stay inside their frames", async ({ page, context }) => {
      test.skip(width < 700, "the audience window is opened from a wide screen's bar; a phone reaches it from the menu (quiz-media.spec.ts)");
      test.setTimeout(240_000);
      const errors = watch(page);
      await play(page, QUIZ);
      await page.keyboard.press("Space");
      await page.keyboard.press("Space");
      await page.keyboard.press("Space");
      const opened = context.waitForEvent("page");
      await control(page, "audience").click();
      const audience = await opened;
      const audienceErrors = watch(audience);
      await expect(panel(page)).toBeVisible();
      await expect(stage(audience)).toBeVisible();
      expect(await strays(page, "[data-panel]")).toEqual([]);
      expect(await strays(audience, ".qp-player")).toEqual([]);
      await expect(audience.locator(".qp-bar, [data-panel]")).toHaveCount(0); // the room never sees a control
      const problems: string[] = [];
      for (const id of ["back", "timer", "reset", "next", "black", "scores", "fullscreen", "menu"]) {
        const button = panel(page).locator(`.qp-bar [data-control="${id}"]`);
        if (!(await button.isVisible()) || (await button.getAttribute("aria-disabled")) === "true") continue;
        const before = await fingerprint(page);
        await button.click();
        await expect.poll(async () => (await fingerprint(page)) !== before, { timeout: 2500 }).toBe(true).catch(() => { problems.push(`panel: ${id} did nothing`); });
        await page.keyboard.press("Escape"); // a dialog it opened
        if (id === "black") await button.click();
      }
      expect(problems).toEqual([]);
      // Closed from the keyboard: the bar goes back under the stage and the button keeps the focus.
      await control(page, "audience").focus();
      await page.keyboard.press("Enter");
      await expect(panel(page)).toHaveCount(0);
      // (The window that just closed had the system's focus, so the page's own focus is read directly.)
      expect(await page.evaluate(() => document.activeElement?.getAttribute("data-control"))).toBe("audience");
      expect([...errors, ...audienceErrors]).toEqual([]);
    });
  });
}
