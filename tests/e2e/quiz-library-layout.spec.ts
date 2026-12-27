import { expect, test, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe, focused, onQuiz, openQuiz, pubNight, root, screen, seed, stage, type SeedFile, unfinishedNight } from "./support/quiz-ux.ts";
import { quizPage, tool } from "./support/quiz-desk.ts";

// The library's arrangement (WORKSPACE.md §1 and §2, DECISIONS 2026-12-27), measured: one filled button on the screen,
// the start tile in the same place whatever the library holds, everything from one left edge, nothing over anything
// else, no label cut, no sideways scroll — from a phone to the largest screen, with none to thirty quizzes. Then what a
// quiz's card does, and Preview, whose buttons are in sight in every window (§4).
test.use({ serviceWorkers: "block" });

const WIDTHS = [390, 768, 1100, 1280, 1440, 1920, 2560] as const;
const COUNTS = [0, 1, 2, 5, 6, 30] as const;
/** From this many quizzes there is a search, and only a heading in place of the samples' cards. */
const SEARCH_FROM = 6;
const SAMPLES_UNTIL = 12;

/** Names as people type them: short, over 60 characters, one very long word, none. */
const NAMES = [
  "Friday pub quiz",
  "Филмова вечер с приятели от университета и техните семейства, част 2",
  "Donaudampfschifffahrtsgesellschaft: das große Weihnachtsquiz für alle",
  "",
  "Office party",
] as const;

/** So many quizzes, the newest first in the order of {@link NAMES}; every one of them can be played. */
const quizzes = (count: number): SeedFile[] => Array.from({ length: count }, (_unused, index) => {
  const base = pubNight({ id: `lib-${String(index).padStart(2, "0")}`, name: NAMES[index] ?? `Quiz night ${String(index)}`, updatedAt: new Date(Date.UTC(2026, 10, 30, 10) - index * 3_600_000).toISOString() });
  const [history] = base.quiz.rounds;
  return { ...base, media: [], quiz: { ...base.quiz, rounds: history ? [{ ...history, questions: history.questions.slice(0, 2) }] : [] } };
});

/** Opens the library with so many quizzes in it, in a language's folder. */
async function library(page: Page, count: number, folder = ""): Promise<void> {
  await page.goto(`./${folder}#/quiz`);
  await expect(root(page).locator("[data-new-quiz]")).toBeVisible();
  if (count === 0) return;
  await putInLibrary(page, quizzes(count));
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(count);
}

interface Box { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** What is measured: the places of the start tile and of its last line, and everything that is wrong, in words. */
interface Measured { readonly start: Box; readonly join: number; readonly problems: readonly string[] }

/** Measures the library as it stands; the samples' cards and the only quiz's slide have come. */
const measure = (page: Page): Promise<Measured> => page.evaluate(() => {
  const problems: string[] = [];
  const library = document.querySelector('[data-screen="library"]');
  if (!library) throw new Error("the library is not on show");
  const seen = (selector: string): HTMLElement[] => [...library.querySelectorAll<HTMLElement>(selector)].filter((element) => element.checkVisibility() && element.getBoundingClientRect().width > 1);
  const box = (element: Element): Box => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { left, top, right, bottom }; };
  const name = (element: Element): string => `${element.className} “${element.textContent.trim().slice(0, 30)}”`;

  const wide = document.documentElement.scrollWidth - window.innerWidth;
  if (wide > 0) problems.push(`the page scrolls sideways by ${String(wide)} px`);

  const filled = seen(".button--primary");
  if (filled.length !== 1 || !filled[0]?.matches("[data-new-quiz]")) problems.push(`filled buttons: ${filled.map(name).join(", ")}`);

  // The cells of both grids: none over another, all inside the container, those of a row equally high.
  const container = box(library);
  const cells = seen(".quiz-start, .quiz-greeting, .quiz-card, [data-samples-row] > li");
  cells.forEach((cell, index) => {
    const one = box(cell);
    if (one.left < container.left - 0.5 || one.right > container.right + 0.5) problems.push(`outside the container: ${name(cell)}`);
    for (const other of cells.slice(index + 1)) {
      const two = box(other);
      if (one.left < two.right - 0.5 && two.left < one.right - 0.5 && one.top < two.bottom - 0.5 && two.top < one.bottom - 0.5) problems.push(`${name(cell)} lies over ${name(other)}`);
      if (Math.abs(one.top - two.top) < 1 && Math.abs(one.bottom - two.bottom) > 1) problems.push(`not as high as its neighbour: ${name(cell)} and ${name(other)}`);
    }
  });

  // Every button inside its cell.
  for (const cell of cells) for (const button of cell.querySelectorAll("button")) if (button.checkVisibility() && (box(button).right > box(cell).right + 0.5 || box(button).left < box(cell).left - 0.5)) problems.push(`out of its card: ${name(button)}`);

  // One left edge: the title, the start tile, the samples' heading and the first sample.
  const first = [".quiz-title", ".quiz-start", ".quiz-samples .quiz-section", "[data-samples-row] > li"].map((selector) => seen(selector)[0]);
  for (const element of first) if (element && Math.abs(box(element).left - container.left) > 1) problems.push(`not at the left edge: ${name(element)} ${String(box(element).left)} ≠ ${String(container.left)}`);

  // "Join a game" is the tile's last line, its words at least twice as far from the buttons as they are from each other.
  const lines = seen(".quiz-start > .quiz-button").map(box);
  const [ai, file] = lines.slice(-2);
  const join = seen(".quiz-start [data-join-game]")[0];
  const words = document.createRange();
  if (join?.parentElement) words.selectNodeContents(join.parentElement.firstChild ?? join);
  const apart = words.getBoundingClientRect().top - (file?.bottom ?? 0);
  if (!ai || !file || !join || join.parentElement?.matches(":last-child") !== true) problems.push("Join a game is not the last line of the start tile");
  else if (apart < 2 * (file.top - ai.bottom)) problems.push(`Join a game is ${String(apart)} px under the buttons`);

  // The count belongs to the title: beside its last word or under its first.
  const [title, count] = [seen(".quiz-title")[0], seen(".quiz-library-count")[0]].map((element) => element?.getBoundingClientRect());
  if (title && count && Math.abs(count.left - title.left) > 1 && Math.abs(count.left - title.right) > 24) problems.push(`the count is away from the title: ${String(count.left)}`);

  // No label cut or out of its button; no name cut; every button a target of 44 px.
  for (const label of seen("button, button span, a, .quiz-card-name, .quiz-section, .quiz-samples-text, .quiz-library-count, .quiz-empty *")) {
    if (label.scrollWidth > label.clientWidth + 1 && getComputedStyle(label).display !== "inline") problems.push(`cut: ${name(label)}`);
    if (label.matches(".quiz-card-name") && label.scrollHeight > label.clientHeight + 1) problems.push(`more lines than the card shows: ${name(label)}`);
  }
  for (const target of seen("button, a, input:not([type=file])")) if (target.getBoundingClientRect().height < 43.5) problems.push(`a low target: ${name(target)}`);

  const start = seen(".quiz-start")[0];
  if (!start) throw new Error("no start tile");
  return { start: box(start), join: Math.round((join ? box(join).top : 0) - box(start).top), problems };
});

/** The start tile's place at every width and its last line's place in it, taken once from the empty library: each other count must have the same. */
const startPlaces = new Map<number, Pick<Measured, "start" | "join">>();

/** The page as laid out: the frames after a change of its size are drawn and nothing is on its way in any more. */
const settled = (page: Page): Promise<void> => page.evaluate(async () => {
  await new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); });
  await Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined)));
});

async function measureAt(page: Page, count: number, width: number): Promise<string[]> {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
  await settled(page);
  const { start, join, problems } = await measure(page);
  const at = `${String(width)} px, ${String(count)} quizzes`;
  const first = startPlaces.get(width) ?? { start, join };
  startPlaces.set(width, first);
  const moved = Math.abs(first.start.left - start.left) > 1 || Math.abs(first.start.top - start.top) > 1 || Math.abs(first.start.right - start.right) > 1 || Math.abs(first.join - join) > 1;
  return [...problems, ...(moved ? [`the start tile moved: ${JSON.stringify(first)} → ${JSON.stringify({ start, join })}`] : [])].map((problem) => `${at}: ${problem}`);
}

test.describe("measured from a phone to the largest screen", () => {
  test.skip(({ isMobile }) => isMobile, "the widths are set here; a phone's own page is the next test");

  test("one filled button, the start tile never moves, one left edge, nothing over anything, no label cut, no sideways scroll", async ({ page }) => {
    test.setTimeout(90_000);
    const problems: string[] = [];
    for (const count of COUNTS) {
      await test.step(`${String(count)} quizzes`, async () => {
        await library(page, count);
        await expect(root(page).locator("[data-sample-card]")).toHaveCount(count < SAMPLES_UNTIL ? 4 : 0);
        await expect(root(page).locator(".quiz-search")).toHaveCount(count >= SEARCH_FROM ? 1 : 0);
        for (const width of WIDTHS) problems.push(...await measureAt(page, count, width));
      });
    }
    expect(problems).toEqual([]);
  });

  test("the columns: one on a phone, two on a tablet, three on a computer, four on a big screen; the start tile is the first cell", async ({ page }) => {
    await library(page, 5);
    const columns = async (width: number): Promise<number> => {
      await page.setViewportSize({ width, height: 900 });
      await settled(page);
      return page.evaluate(() => {
        const tops = [...document.querySelectorAll(".quiz-start, .quiz-card")].map((cell) => Math.round(cell.getBoundingClientRect().top));
        return tops.filter((top) => top === tops[0]).length;
      });
    };
    expect([await columns(390), await columns(768), await columns(1280), await columns(1440), await columns(1920), await columns(2560)]).toEqual([1, 2, 3, 3, 4, 4]);
  });
});

for (const [lang, folder] of [["en", ""], ["bg", "bg/"], ["de", "de/"]] as const) {
  test(`${lang}: nothing is cut or stands outside at 320 px and up, with a search and with the greeting`, async ({ page }) => {
    const problems: string[] = [];
    startPlaces.clear();
    for (const count of [0, SEARCH_FROM]) {
      await library(page, count, folder);
      await expect(root(page).locator("[data-sample-card]")).toHaveCount(4);
      for (const width of [320, 360, 390, 768, 1024, 1280]) problems.push(...await measureAt(page, count, width));
    }
    expect(problems).toEqual([]);
  });
}

test("one quiz: its card spans the free columns with its first slide drawn in, and a press on the slide opens the quiz", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's card has no slide");
  await library(page, 1);
  const slide = root(page).locator("[data-first-slide]");
  await expect(slide).toContainText("Which river flows through Paris?");
  await settled(page);
  const [card, tile, end] = [await root(page).locator(".quiz-card").boundingBox(), await root(page).locator(".quiz-start").boundingBox(), await screen(page, "library").boundingBox()];
  if (!card || !tile || !end) throw new Error("no card, no start tile or no library");
  expect(Math.abs(card.height - tile.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(card.x + card.width - (end.x + end.width))).toBeLessThanOrEqual(1);
  await slide.click();
  await expect(quizPage(page)).toBeVisible();
});

test("one quiz while the slide's code cannot be loaded: the card stands without it, whole and usable", async ({ page }) => {
  await library(page, 0);
  await putInLibrary(page, quizzes(1));
  await page.route("**/assets/*library-slide*.js", (route) => route.abort("internetdisconnected"));
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  await expect(root(page).locator("[data-first-slide]")).toBeHidden();
  await root(page).locator("[data-card-edit]").click();
  await expect(quizPage(page)).toBeVisible();
});

test("a card: Play starts the game at once, Back leads to the card; Edit and the card's head open the quiz", async ({ page }) => {
  await library(page, 2);
  const card = root(page).locator('[data-quiz="lib-00"]');
  await card.getByRole("button", { name: "Play: Friday pub quiz" }).click();
  await expect(stage(page)).toBeVisible();
  await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  expect(await focused(page)).not.toBe("BODY");
  await card.getByRole("button", { name: "Edit: Friday pub quiz" }).click();
  await expect(quizPage(page)).toBeVisible();
  await page.goBack();
  await card.locator(".quiz-card-open").click();
  await expect(quizPage(page)).toBeVisible();
});

test("Play on a card of an unfinished quiz asks as the quiz's own Play does; one with nothing to play says why and opens the quiz", async ({ page }) => {
  const empty = pubNight({ id: "ux-empty", name: "Only a name", rounds: [], updatedAt: "2026-11-22T10:00:00.000Z" });
  await seed(page, unfinishedNight(), { ...empty, media: [] });
  await root(page).getByRole("button", { name: "Play: Pub night" }).click();
  const list = root(page).locator("dialog[open]");
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(screen(page, "library")).toBeVisible();
  await root(page).getByRole("button", { name: "Play: Only a name" }).click();
  await expect(quizPage(page)).toBeVisible();
  await expect(tool(page).locator("[data-play-hint]")).toBeVisible();
});

test("the list behind a card's \"…\": Escape gives the focus back; Rename, Duplicate and Delete with Undo", async ({ page }) => {
  await library(page, 2);
  const more = root(page).getByRole("button", { name: "More for Friday pub quiz", exact: true });
  await more.click();
  await expect(root(page).locator("[data-sheet]").getByRole("button")).toContainText(["Rename", "Duplicate", "Delete"]);
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await onQuiz(page, "Friday pub quiz", "rename");
  await expect(root(page).getByLabel("Quiz name")).toBeFocused();
  await root(page).getByLabel("Quiz name").fill("Saturday quiz");
  await root(page).getByLabel("Quiz name").press("Enter");
  await expect(root(page).locator('[data-focus="quiz:lib-00"]')).toBeFocused();
  await onQuiz(page, "Saturday quiz", "delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete quiz" }).click();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(root(page).locator(".quiz-card")).toHaveCount(2);
  await expect(root(page).locator('[data-focus="quiz:lib-00"]')).toBeFocused();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the library has no serious accessibility problem with one quiz and with many (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await library(page, 1);
    await axe(page, "one quiz");
    await library(page, SEARCH_FROM);
    await axe(page, "six quizzes");
  });
}

test("Preview: the slide, Previous, Show answer and Next are in sight without a scroll in every window", async ({ page }) => {
  await openQuiz(page);
  await tool(page).locator("[data-preview-quiz]").click();
  await expect(screen(page, "preview")).toBeVisible();
  const problems: string[] = [];
  for (const [width, height] of [[1440, 810], [1280, 720], [1024, 640], [1920, 1080], [768, 1024], [390, 844], [360, 640], [844, 390], [667, 375]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { window.scrollTo(0, 0); });
    problems.push(...(await page.evaluate(() => {
      const found: string[] = [];
      const preview = document.querySelector('[data-screen="preview"]');
      const header = document.querySelector(".app-header")?.getBoundingClientRect().bottom ?? 0;
      const parts = [...(preview?.querySelectorAll<HTMLElement>(".quiz-stage, .quiz-preview-bar .button, .quiz-preview-bar .quiz-toggle, [data-close-preview]") ?? [])];
      if (parts.length < 5) found.push(`only ${String(parts.length)} parts`);
      parts.forEach((part, index) => {
        const one = part.getBoundingClientRect();
        const name = part.getAttribute("aria-label") ?? (part.textContent.trim().slice(0, 20) || part.className);
        if (one.top < header - 0.5 || one.bottom > window.innerHeight + 0.5 || one.left < -0.5 || one.right > window.innerWidth + 0.5) found.push(`${name} is out of sight (${String(Math.round(one.top))}–${String(Math.round(one.bottom))})`);
        if (part.scrollWidth > part.clientWidth + 1 && !part.matches(".quiz-stage")) found.push(`${name} is cut`);
        for (const other of parts.slice(index + 1)) {
          const two = other.getBoundingClientRect();
          if (!part.contains(other) && one.left < two.right - 0.5 && two.left < one.right - 0.5 && one.top < two.bottom - 0.5 && two.top < one.bottom - 0.5) found.push(`${name} lies over ${other.textContent.trim().slice(0, 20)}`);
        }
      });
      const slide = preview?.querySelector(".quiz-stage")?.getBoundingClientRect();
      const [back, on] = ["[data-previous]", "[data-next]"].map((one) => preview?.querySelector(one)?.getBoundingClientRect());
      if (slide && back && on && on.top > slide.bottom && (Math.abs(back.left - slide.left) > 1 || Math.abs(on.right - slide.right) > 1)) found.push("the buttons do not stand on the slide's edges");
      if (slide && Math.abs(slide.width / slide.height - 16 / 9) > 0.02) found.push(`the slide is ${String(Math.round(slide.width))} × ${String(Math.round(slide.height))}`);
      return found;
    })).map((problem) => `${String(width)}×${String(height)}: ${problem}`));
  }
  expect(problems).toEqual([]);
});
