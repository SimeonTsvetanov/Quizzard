import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { tool } from "./support/quiz-desk.ts";

// The Golden pyramid played alone (docs/quiz-creator/SOLO-SPEC.md §8, SOLO-PLAN SP-02), on a phone and a desktop: a field
// under each question opens a window with one numbered field per answer; Enter goes through them and closes after the
// last, a reopened window shows what was typed and takes a change; the answer slides show the answers; the score
// screen has a row per answer — a perfect match suggested, an answer typed twice fixed wrong and saying why — and
// "Next" waits for each typed answer's mark; the board has the sum; a reload keeps answers and marks. Time running out
// closes the window and makes the fields final; the audience's window shows the fields and takes no tap; two teams
// see the screen as before; axe, light and dark; a field is a finger's size on a phone however small the fit draws
// four long questions, also once long answers are typed in all four and the time ran out (the fit runs again).

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "list" };
const PROMPTS = ["Name a planet with rings.", "Name two capitals in the north of Europe.", "Name three rivers that flow through Europe.", "Name four countries that border Germany."];
const ACCEPTED = [
  ["Saturn", "Jupiter", "Uranus", "Neptune"],
  ["Oslo", "Stockholm", "Copenhagen", "Helsinki", "Reykjavik"],
  ["Danube", "Rhine", "Seine", "Volga", "Thames", "Elbe", "Loire", "Tagus"],
  ["France", "Poland", "Austria", "Switzerland", "Denmark", "Netherlands", "Belgium", "Luxembourg", "Czechia"],
];

/** A quiz of one Golden pyramid for `teams` teams; `prompts` replaces the questions' texts. */
function pyramidQuiz(id: string, teams: number, prompts: readonly string[] = PROMPTS): object {
  const questions = prompts.map((prompt, index) => ({ id: `p${String(index + 1)}`, kind: "text", prompt, answer: { type: "list", items: ACCEPTED[index] } }));
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: {
      id, name: "Pyramid alone", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams },
      rounds: [{ id: "rp", kind: "pyramid", name: "Golden pyramid", manualAdvance: true, defaults: DEFAULTS, questions }],
    },
  };
}

const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page): Locator => stage(page).locator(".qp-view");
const field = (page: Page, n: number): Locator => stage(page).locator(`[data-pyramid-field="${String(n)}"]`);
const fieldText = (page: Page, n: number): Locator => field(page, n).locator(".qp-pyramid-field-text");
const entry = (page: Page): Locator => page.locator('[data-dialog="pyramid-answers"]');
const answerBox = (page: Page, n: number): Locator => entry(page).getByRole("textbox", { name: `Answer ${String(n)}`, exact: true });
const item = (page: Page, id: string, n: number): Locator => stage(page).locator(`[data-solo-row="${id}"] [data-solo-item="${String(n)}"]`);
const next = (page: Page): Locator => page.locator('.qp-bar [data-control="next"]');

/** Puts the quiz in the library and plays it to the pyramid's screen. */
async function play(page: Page, quiz: object): Promise<void> {
  await page.goto("./#/quiz");
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz]);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card button').first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await nextTo(page, "pyramid");
}

/** Presses Next until the stage shows `view`. */
async function nextTo(page: Page, view: string): Promise<void> {
  for (let press = 0; press < 14 && (await shown(page).getAttribute("data-view")) !== view; press += 1) await next(page).click();
  await expect(shown(page)).toHaveAttribute("data-view", view);
}

/** Axe on what is on show (the stage, and the window when it is open), in the light and the dark. */
async function axeBoth(page: Page, ...scopes: string[]): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    let builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
    for (const scope of scopes) builder = builder.include(scope);
    const result = await builder.analyze();
    expect(result.violations.map((violation) => `${colorScheme}: ${violation.id}`)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

test("alone, from the rules to the board: fields, the window, Enter through it, a change, the marks, Next held, the sum, a reload", async ({ page }) => {
  test.slow();
  await play(page, pyramidQuiz("pyramid-alone", 1));
  await expect(stage(page).locator("[data-pyramid-field]")).toHaveCount(4);
  await expect(stage(page).locator(".qp-pyramid-field-text")).toHaveText(["Write 1 answer", "Write 2 answers", "Write 3 answers", "Write 4 answers"]);
  await expect(stage(page).getByText(/paper/i)).toHaveCount(0);

  // Question 3: Enter from field to field, closed after the last; the focus back on the question's field.
  await field(page, 3).click();
  await expect(entry(page).getByRole("heading")).toHaveText("Question 3");
  await expect(entry(page).locator(".qp-entry-prompt")).toHaveText(PROMPTS[2] ?? "");
  await expect(answerBox(page, 1)).toBeFocused();
  await page.keyboard.type("Danube");
  await page.keyboard.press("Enter");
  await expect(answerBox(page, 2)).toBeFocused();
  await page.keyboard.type("DANUBE");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Nile");
  await page.keyboard.press("Enter");
  await expect(entry(page)).toHaveCount(0);
  await expect(field(page, 3)).toBeFocused();
  await expect(fieldText(page, 3)).toHaveText("Danube · DANUBE · Nile");

  // Question 2 with "Done"; question 1 closes on its one Enter; question 4 with Escape — every keystroke was kept.
  await field(page, 2).click();
  await page.keyboard.type("oslo");
  await entry(page).getByRole("button", { name: "Done" }).click();
  await field(page, 1).click();
  await page.keyboard.type("Pluto");
  await page.keyboard.press("Enter");
  await field(page, 4).click();
  await page.keyboard.type("France");
  await page.keyboard.press("Escape");
  await expect(entry(page)).toHaveCount(0);
  await expect(fieldText(page, 4)).toHaveText("France");

  // Reopened, it shows what was typed, the focus in the first empty field; a change is kept.
  await field(page, 2).click();
  await expect(answerBox(page, 1)).toHaveValue("oslo");
  await expect(answerBox(page, 2)).toBeFocused();
  await page.keyboard.type("Bergen");
  await answerBox(page, 1).fill("Oslo");
  await page.keyboard.press("Escape");
  await expect(fieldText(page, 2)).toHaveText("Oslo · Bergen");

  // Axe on the screen with the window open, light and dark.
  await field(page, 4).click();
  await axeBoth(page, '[data-dialog="pyramid-answers"]', '.qp-stage[data-stage="live"]');
  await page.keyboard.press("Escape");

  // A reload keeps the answers.
  await page.reload();
  await expect(fieldText(page, 2)).toHaveText("Oslo · Bergen");
  await expect(fieldText(page, 3)).toHaveText("Danube · DANUBE · Nile");

  // The answer slides show the answers given.
  await nextTo(page, "slide-view");
  for (let press = 0; press < 4 && !(await stage(page).locator("[data-solo-given]").filter({ hasText: "Danube" }).isVisible()); press += 1) await next(page).click();
  await expect(stage(page).locator("[data-solo-given]")).toHaveText("Your answers: Danube · DANUBE · Nile");

  // The score screen: a row per answer.
  await nextTo(page, "score");
  await expect(stage(page).locator("[data-solo-row]")).toHaveCount(4);
  await expect(stage(page).locator("[data-solo-item]")).toHaveCount(10);
  await expect(item(page, "p3", 1).locator(".qp-solo-why")).toHaveText("Same answer twice");
  await expect(item(page, "p3", 1).locator("[data-solo-mark]")).toHaveCount(0);
  await expect(item(page, "p2", 0)).toHaveAttribute("data-proposed", "");
  await expect(item(page, "p4", 0)).toHaveAttribute("data-proposed", "");
  await expect(item(page, "p4", 3).locator(".qp-solo-text")).toHaveText("No answer");
  await expect(stage(page).locator('[data-solo-row="p4"] .qp-solo-texts .qp-solo-text')).toHaveText("France, Poland, Austria, Switzerland, Denmark, Netherlands … +3");
  await axeBoth(page, '.qp-stage[data-stage="live"]');

  // "Next" is held while a typed answer has no mark: the bubble, the focus on the first one's ✓ — each press.
  const right = (id: string, n: number): Locator => item(page, id, n).locator('[data-solo-mark="right"]');
  const wrong = (id: string, n: number): Locator => item(page, id, n).locator('[data-solo-mark="wrong"]');
  await next(page).click();
  await expect(stage(page).locator(".qp-solo-gate .qp-bubble")).toBeVisible();
  await expect(right("p1", 0)).toBeFocused();
  await wrong("p1", 0).click();
  await next(page).click();
  await expect(right("p2", 1)).toBeFocused();
  await wrong("p2", 1).click();
  await next(page).click();
  await expect(right("p3", 2)).toBeFocused();
  await right("p3", 2).click();
  // Oslo, Danube and France suggested, Nile marked right: 4 points.
  await expect(stage(page).locator("[data-solo-sum]")).toHaveText("This round: 4 points");

  // A reload keeps the marks.
  await page.reload();
  await expect(right("p3", 2)).toHaveAttribute("aria-pressed", "true");
  await expect(wrong("p2", 1)).toHaveAttribute("aria-pressed", "true");
  await expect(stage(page).locator("[data-solo-sum]")).toHaveText("This round: 4 points");
  await next(page).click();
  await expect(shown(page)).toHaveAttribute("data-view", "board");
  await expect(stage(page).locator("[data-board-solo]")).toHaveText("4 of 10 points");
});

test("time running out closes the window, keeps what was typed and makes the four fields final", async ({ page }) => {
  await page.clock.install();
  await play(page, pyramidQuiz("pyramid-time", 1));
  // A round played by hand (`manualAdvance`) waits for its timer to be started; it then stays on the screen when the time is up.
  await page.locator('.qp-bar [data-control="timer"]').click();
  await field(page, 2).click();
  await page.keyboard.type("Oslo");
  await expect(fieldText(page, 2)).toHaveText("Oslo");
  // The four questions' minutes together, and more.
  await page.clock.fastForward(245_000);
  await expect(entry(page)).toHaveCount(0);
  await expect(fieldText(page, 2)).toHaveText("Oslo");
  for (const n of [1, 2, 3, 4]) await expect(field(page, n)).toHaveAttribute("aria-disabled", "true");
  await expect(field(page, 2)).toContainText("Your answer is final");
  await expect(fieldText(page, 1)).toHaveText("No answer");
  // The field that had the focus keeps it; a tap on a final one (`aria-disabled`, so forced) opens nothing.
  await expect(field(page, 2)).toBeFocused();
  await field(page, 1).click({ force: true });
  await expect(entry(page)).toHaveCount(0);
});

test("two teams: no field, the pyramid's screen as before", async ({ page }) => {
  await play(page, pyramidQuiz("pyramid-teams", 2));
  await expect(stage(page).locator("[data-pyramid-field]")).toHaveCount(0);
  await expect(stage(page).locator(".qp-pyramid-asks")).toHaveText(["Write 1 answer", "Write 2 answers", "Write 3 answers", "Write 4 answers"]);
  await expect(stage(page).locator(".qp-pyramid-side > *")).toHaveCount(3);
});

test("D-14 with teams: \"Write n answers\" and the rule read at the stage's least size on a small phone", async ({ page, isMobile }) => {
  test.skip(isMobile, "the check sets its own window size: the desktop project runs it");
  await page.setViewportSize({ width: 320, height: 568 });
  await play(page, pyramidQuiz("pyramid-teams-small", 2));
  const sizes = await stage(page).locator(".qp-pyramid-asks, .qp-pyramid-rule").evaluateAll((elements) => elements.map((element) => {
    const canvas = element.closest<HTMLElement>(".qp-canvas");
    const scale = canvas ? canvas.getBoundingClientRect().width / canvas.offsetWidth : 1;
    // The real size: the computed size, the `zoom` of the list the fit drew smaller, and the canvas's scale.
    let zoom = 1;
    for (let node: Element | null = element; node && node !== canvas; node = node.parentElement) zoom *= parseFloat(getComputedStyle(node).zoom) || 1;
    return parseFloat(getComputedStyle(element).fontSize) * zoom * scale;
  }));
  expect(sizes).toHaveLength(5);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
});

test("the audience's window shows the fields with what was typed and takes no tap; the host types in the panel", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "the audience window is a wide screen's tool");
  await play(page, pyramidQuiz("pyramid-room", 1));
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await page.locator('[data-dialog="menu"] [data-menu="audience"]').click();
  const audience = await opened;
  const room = audience.locator('.qp-stage[data-stage="live"]');
  await expect(room.locator("[data-pyramid-field]")).toHaveCount(4);
  await expect(room.locator("button[data-pyramid-field]")).toHaveCount(0);
  await room.locator('[data-pyramid-field="2"]').click();
  await expect(audience.locator('[data-dialog="pyramid-answers"]')).toHaveCount(0);
  // The host's panel has the fields that open the window.
  await page.locator('.qp-host-controls [data-pyramid-field="2"]').click();
  await expect(answerBox(page, 1)).toBeFocused();
  await page.keyboard.type("Oslo");
  await expect(room.locator('[data-pyramid-field="2"] .qp-pyramid-field-text')).toHaveText("Oslo");
});

test("a field is a finger's size on a phone, also when four long questions are drawn smaller to fit", async ({ page, isMobile }) => {
  const long = PROMPTS.map((prompt) => `${prompt} ${"Think of the ones you know best and write them down one by one before the time runs out. ".repeat(3)}`);
  if (!isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await play(page, pyramidQuiz("pyramid-fit", 1, long));
  const list = stage(page).locator(".qp-pyramid-lines");
  await expect.poll(async () => Number(await list.evaluate((element) => element.style.getPropertyValue("zoom") || "1"))).toBeLessThan(1);
  for (const n of [1, 2, 3, 4]) {
    const box = await field(page, n).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
});

/** Nothing of the pyramid's view is cut (the fit drew the list smaller once the fields grew): each field whole on the stage, a finger's height. */
async function expectWhole(page: Page): Promise<void> {
  await expect.poll(() => shown(page).evaluate((root) => root.scrollHeight - root.clientHeight)).toBeLessThanOrEqual(1);
  const stageBox = await stage(page).boundingBox();
  if (!stageBox) throw new Error("no stage");
  for (const n of [1, 2, 3, 4]) {
    const box = await field(page, n).boundingBox();
    if (!box) throw new Error(`no field ${String(n)}`);
    expect(box.y).toBeGreaterThanOrEqual(stageBox.y - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(stageBox.y + stageBox.height + 1);
    expect(box.x).toBeGreaterThanOrEqual(stageBox.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(stageBox.x + stageBox.width + 1);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

test("long answers in all four and the time run out: the fit runs again, every field whole on the stage and a finger's size", async ({ page, isMobile }) => {
  test.slow();
  const long = PROMPTS.map((prompt) => `${prompt} ${"Think of the ones you know best and write them down one by one before the time runs out. ".repeat(2)}`);
  const answers = [["Saturn, the one with the widest rings"], ["Copenhagen", "Stockholm"], ["Danube", "Rhine", "Elbe"], ["Switzerland", "Netherlands", "Luxembourg", "Czechia"]];
  await page.clock.install();
  if (!isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await play(page, pyramidQuiz("pyramid-long", 1, long));
  await page.locator('.qp-bar [data-control="timer"]').click();
  for (const [index, items] of answers.entries()) {
    await field(page, index + 1).click();
    for (const text of items) {
      await page.keyboard.type(text);
      await page.keyboard.press("Enter");
    }
    await expect(entry(page)).toHaveCount(0);
  }
  await expect(fieldText(page, 4)).toHaveText("Switzerland · Netherlands · Luxembourg · Czechia");
  await expectWhole(page);
  await page.clock.fastForward(245_000);
  for (const n of [1, 2, 3, 4]) await expect(field(page, n)).toContainText("Your answer is final");
  await expectWhole(page);
  // A long list ends in "…" on the screen; a screen reader still reads it whole.
  await expect(field(page, 4)).toHaveAccessibleName(/Switzerland · Netherlands · Luxembourg · Czechia/);
});
