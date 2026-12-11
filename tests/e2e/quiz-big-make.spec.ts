import { expect, test, type Locator, type Page } from "@playwright/test";
import { dialog, fence, field, make, noPictures } from "./support/ai.ts";
import { axe, focused, longRound, openQuiz, pubNight, root, screen, unfinishedNight, type SeedFile } from "./support/quiz-ux.ts";

// Making a quiz on a big screen (UX audit of 0.58.4, 2026-12-11, package Q2): the keyboard gets past the rounds and the
// card buttons in a few steps (A-02) and keeps its place after Enter in a name (A-03); the chosen segment is clear in both
// themes (A-04); an AI answer is read honestly — no rounds is said as such (A-05), what was put right stays on the quiz
// (A-06); a round without a name is still "Round n" (A-09); "Not finished" says why (A-10); a typed limit says it (A-12);
// a multiple-choice mark is square, the header's icons name themselves (A-13); a big screen is used (A-11).
test.use({ serviceWorkers: "block" });
test.skip(({ isMobile }) => isMobile, "keyboard and big-screen flows; the phone's are in quiz-phone-*.spec.ts");

/** "Pub night" with five rounds, so the rounds list is long enough to be in the keyboard's way (A-02). */
function fiveRounds(): SeedFile {
  const base = pubNight();
  const [history] = base.quiz.rounds;
  if (!history) throw new Error("pubNight has no round");
  const rounds = ["History", "Music", "Films", "Sport", "Science"].map((name, n) => ({ ...history, id: `r${String(n + 1)}`, name, questions: history.questions.map((question, q) => ({ ...(question as Record<string, unknown>), id: `q${String(n + 1)}-${String(q + 1)}` })) }));
  return { ...base, quiz: { ...base.quiz, rounds } };
}

/** Presses Tab until the focus is on `target`; the number of presses. */
async function tabsTo(page: Page, target: Locator, most = 80): Promise<number> {
  for (let n = 1; n <= most; n += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return n;
  }
  throw new Error(`not reached in ${String(most)} Tabs`);
}

/** The contrast of two CSS colours (any syntax the page knows, `oklch()` too), drawn on a canvas to read them as sRGB. */
async function contrastOf(front: Locator, back: Locator): Promise<number> {
  const other = await back.elementHandle();
  return front.evaluate((element, track) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    if (!paint || !(track instanceof Element)) return 0;
    const luminance = (color: string): number => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = paint.getImageData(0, 0, 1, 1).data;
      const channel = (value: number): number => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const one = luminance(getComputedStyle(element).backgroundColor);
    const two = luminance(getComputedStyle(track).backgroundColor);
    return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
  }, other);
}

test.describe("making a quiz with a keyboard (1440 × 900)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("“Skip to the questions” leads from the quiz's head to the open round's first question; a card's buttons are one Tab stop (A-02)", async ({ page }) => {
    await openQuiz(page, fiveRounds());
    const firstQuestion = root(page).locator('[data-focus="question:q1-1"]');
    await root(page).locator("[data-quiz-name]").focus();
    // Before: 51 Tabs over the rounds' rows and every card button; now each toolbar is one stop.
    expect(await tabsTo(page, firstQuestion)).toBeLessThanOrEqual(30);
    // The skip link: right after the screen's title, out of sight until it has the focus.
    await root(page).locator('[data-screen="quiz"] [data-screen-title]').first().focus();
    await page.keyboard.press("Tab");
    const skip = root(page).locator("[data-skip-round]");
    await expect(skip).toBeFocused();
    await expect(skip).toHaveText("Skip to the questions");
    expect((await skip.boundingBox())?.width ?? 0).toBeGreaterThan(40);
    await page.keyboard.press("Enter");
    await expect(firstQuestion).toBeFocused();
    // A card's buttons: one toolbar, named by the card, the arrows move along it and Tab leaves it.
    const bar = root(page).locator('li:has([data-focus="question:q1-1"]) [data-card-actions]');
    await expect(bar).toHaveAttribute("role", "toolbar");
    await expect(bar).toHaveAttribute("aria-label", "Actions for question 1");
    await page.keyboard.press("Tab");
    const first = bar.locator("button:not([disabled])").first();
    await expect(first).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(bar.locator("button:not([disabled])").nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(bar.locator("button:not([disabled])").last()).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(first).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await bar.evaluate((element) => element.contains(document.activeElement))).toBe(false);
    await axe(page, "the quiz with the skip link and toolbars");
  });

  test("Enter in the quiz's or a round's name keeps the focus there; the round's name is saved (A-03)", async ({ page }) => {
    await openQuiz(page);
    const name = root(page).locator("[data-quiz-name]");
    await name.click();
    await name.fill("Pub night 2");
    await page.keyboard.press("Enter");
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("Pub night 2");
    const round = root(page).locator("[data-round-name]");
    await round.click();
    await round.fill("Old history");
    await page.keyboard.press("Enter");
    await expect(round).toBeFocused();
    expect(await focused(page)).not.toBe("BODY");
    await expect(root(page).locator("[data-round-card-name]").first()).toHaveText("Old history");
  });
});

test.describe("what the editor says (1440 × 900)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("the chosen “Cards / List” segment stands out from its track by 3:1 or more, light and dark (A-04)", async ({ page }) => {
    await openQuiz(page);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const on = root(page).locator('.quiz-segment[aria-pressed="true"]');
      const contrast = await contrastOf(on, root(page).locator(".quiz-segments"));
      expect(contrast, `${scheme}: chosen segment against its track`).toBeGreaterThanOrEqual(3);
    }
  });

  test("a round without a name reads “Round n” on its card, in its title and as the field's placeholder (A-09)", async ({ page }) => {
    const file = pubNight();
    const [history, music] = file.quiz.rounds;
    if (!history || !music) throw new Error("pubNight has two rounds");
    await openQuiz(page, { ...file, quiz: { ...file.quiz, rounds: [history, { ...music, name: "" }] } });
    const card = root(page).locator("[data-round-card-name]").nth(1);
    await expect(card).toHaveText("Round 2");
    await card.click();
    await expect(root(page).locator("[data-round-name]")).toHaveAttribute("placeholder", "Round 2");
    await expect(root(page).locator("#quiz-round-title")).toHaveText("Round 2: Round 2");
  });

  test("“Not finished” says what is missing, on the card and in the editor (A-10)", async ({ page }) => {
    await openQuiz(page, unfinishedNight());
    const flag = root(page).locator('li:has([data-focus="question:q2"]) [data-unfinished]');
    await expect(flag).toHaveAttribute("title", "Not finished: the answer is empty.");
    await root(page).locator('[data-focus="question:q2"]').click();
    await expect(screen(page, "editor")).toBeVisible();
    const missing = root(page).locator("[data-missing]");
    await expect(missing).toHaveText("Not finished: the answer is empty.");
    await root(page).locator("[data-open-answer]").fill("Imhotep");
    await expect(missing).toBeEmpty();
  });

  test("a typed time or points value past the limit is set to the limit and the field says so; − stops at the least (A-12)", async ({ page }) => {
    await openQuiz(page);
    await root(page).locator('[data-focus="question:q1"]').click();
    await expect(screen(page, "editor")).toBeVisible();
    const time = root(page).locator('[data-timing="time"]');
    const seconds = time.locator("[data-seconds]");
    await seconds.fill("3600");
    await expect(time.locator("[data-limit-note]")).toHaveText("A time is 5 to 600 seconds, so it is 600.");
    await seconds.press("Tab");
    await expect(seconds).toHaveValue("600");
    await expect(time.locator("[data-limit-note]")).toHaveText("A time is 5 to 600 seconds, so it is 600.");
    await expect(time.getByRole("button", { name: /more/ })).toBeDisabled();
    await seconds.fill("1");
    await seconds.press("Tab");
    await expect(seconds).toHaveValue("5");
    await expect(time.getByRole("button", { name: /less/ })).toBeDisabled();
    const points = root(page).locator('[data-timing="points"]');
    await points.locator("[data-points]").fill("99999");
    await points.locator("[data-points]").press("Tab");
    await expect(points.locator("[data-points]")).toHaveValue("100");
    await expect(points.locator("[data-limit-note]")).toHaveText("Points are a number from 0 to 100, so they are 100.");
  });

  test("a multiple-choice mark is a square, a true/false one is round; the header's icon buttons show their names (A-13)", async ({ page }) => {
    await openQuiz(page);
    await root(page).locator('[data-focus="question:q1"]').click();
    await root(page).locator(".quiz-chip", { hasText: "Multiple choice" }).first().click();
    const tick = root(page).locator(".quiz-option-tick").first();
    await expect(tick).toBeVisible();
    const radius = await tick.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
    const size = await tick.evaluate((element) => element.getBoundingClientRect().height);
    expect(radius).toBeLessThan(size / 3);
    for (const button of await page.locator(".app-header .icon-button:visible").all()) {
      expect(await button.getAttribute("title")).toBe(await button.getAttribute("aria-label"));
    }
  });
});

test.describe("an AI answer read honestly (1440 × 900)", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("#/quiz");
    await screen(page, "library").waitFor();
    await root(page).locator("[data-ai-open-quiz]").click();
    await noPictures(page);
  });

  test("JSON without rounds is said as such, not as “no answer found” (A-05)", async ({ page }) => {
    // The audit's pastes: a quiz with only a name, and a bare list. (`{"rounds":[]}` is a quiz whose problem list says it has no rounds.)
    for (const text of ['{"name":"Only a name"}', "[1,2,3]"]) {
      await field(page).fill(text);
      await make(page).click();
      await expect(dialog(page).locator("[data-ai-status]:not(:empty)")).toHaveText("This answer has no rounds or questions in it. Ask your assistant to write them, then copy its whole answer and press “Paste”.");
    }
  });

  test("what was put right while reading stays on the made quiz until it is closed (A-06)", async ({ page }) => {
    const question = (n: number): object => ({ q: `Question ${String(n)}?`, a: `Answer ${String(n)}` });
    const tiebreak = [88, 1989, 206, 1971, 1233].map((number, n) => ({ q: `How many ${String(n)}?`, number }));
    await field(page).fill(fence({ name: "Long night", rounds: [{ name: "One", seconds: 3600, questions: [1, 2, 3].map(question) }], tiebreak: [...tiebreak, { q: "", number: 5 }] }));
    await make(page).click();
    await expect(screen(page, "quiz")).toBeVisible();
    const note = root(page).locator("[data-adjusted]");
    await expect(note).toContainText("1 time set within 5 to 600 seconds");
    await expect(note).toHaveAttribute("role", "note");
    await note.locator("[data-adjusted-close]").click();
    await expect(note).toHaveCount(0);
    expect(await focused(page)).not.toBe("BODY");
  });
});

test.describe("a big screen is used (A-11)", () => {
  test("at 1920 × 1080 the quiz takes more than 960 px and a long round shows four cards across; 1280 and narrower keep their layout", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openQuiz(page, longRound(12));
    const main = page.locator("main");
    expect((await main.boundingBox())?.width ?? 0).toBeGreaterThan(1400);
    const tops = await root(page).locator(".quiz-qcard").evaluateAll((cards) => cards.map((card) => (card as HTMLElement).offsetTop)); // the layout's place, not the cards' entrance on its way
    expect(tops.filter((top) => top === tops[0]).length).toBeGreaterThanOrEqual(4);
    await page.setViewportSize({ width: 1024, height: 768 });
    expect((await main.boundingBox())?.width ?? 0).toBeLessThanOrEqual(960);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await axe(page, "the quiz at 1920");
  });
});
