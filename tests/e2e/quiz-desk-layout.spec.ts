import { expect, test, type Page } from "@playwright/test";
import { axe, openQuiz, root } from "./support/quiz-ux.ts";
import { desk, isDesk } from "./support/quiz-desk.ts";
import { everyKind } from "./support/quiz-desk-file.ts";

// The workspace measured (docs/quiz-creator/WORKSPACE.md §6): on every computer's window it is made for, in every language and
// both themes — one filled button, nothing scrolls but the panes, the buttons at the foot in sight, no label cut, no control over
// another, the slide at least as wide as the form from 1440 px, and selecting something moves nothing outside the form and slide.
test.use({ serviceWorkers: "block" });
test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the sizes are set here: the Chromium project measures them");

const SIZES = [
  { width: 1100, height: 700, hasTouch: false }, { width: 1280, height: 720, hasTouch: false }, { width: 1440, height: 810, hasTouch: false },
  { width: 1920, height: 1080, hasTouch: false }, { width: 2560, height: 1300, hasTouch: false }, { width: 1400, height: 840, hasTouch: true },
] as const;

/** What is opened: a round of every kind, each before its questions (a round's rows open with it), and a question of every kind and answer. */
const PLACES = [
  "round:r1", "question:q1", "question:q2", "question:q3", "question:q4", "question:q5", "question:q6",
  "round:r2", "question:p1", "question:p2", "question:p3", "round:re", "round:rp", "question:y3",
  "round:rs", "question:s2", "round:rl", "round:rk", "round:rt", "question:t1",
] as const;

/** What is wrong with the window as it stands, in words; empty when nothing is. */
const faults = (page: Page): Promise<string[]> => page.evaluate(() => {
  const found: string[] = [];
  const places = [...document.querySelectorAll('[data-miniapp="quiz"], [data-header-slot="quiz"]')];
  const all = (selector: string): HTMLElement[] => places.flatMap((place) => [...place.querySelectorAll<HTMLElement>(selector)]).filter((one) => one.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && one.closest(".visually-hidden") === null);
  const nameOf = (element: Element): string => `${element.tagName.toLowerCase()} “${(element.getAttribute("aria-label") ?? element.textContent).trim().replace(/\s+/g, " ").slice(0, 40)}”`;

  const probe = document.createElement("i");
  probe.style.backgroundColor = "var(--color-accent)";
  document.querySelector('[data-miniapp="quiz"]')?.append(probe);
  const accent = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const filled = all("button, summary, a").filter((one) => getComputedStyle(one).backgroundColor === accent);
  if (filled.length !== 1) found.push(`filled buttons: ${filled.map(nameOf).join(", ") || "none"}`);

  const page = document.documentElement;
  if (page.scrollHeight > window.innerHeight || page.scrollWidth > window.innerWidth) found.push(`the page scrolls: ${String(page.scrollWidth)}×${String(page.scrollHeight)}`);

  for (const one of all('[data-workspace] :is(.quiz-desk-form-foot, .quiz-desk-outline-foot) button, [data-header-slot="quiz"] button')) {
    const box = one.getBoundingClientRect();
    if (box.top < 0 || box.left < 0 || box.bottom > window.innerHeight || box.right > window.innerWidth) found.push(`out of sight: ${nameOf(one)}`);
  }

  // The person's own words may end in "…" in a list; the app's labels never. (One pixel wide: words for a screen reader.)
  const own = ".quiz-desk-text, .quiz-desk-name, .quiz-row-value, .quiz-slide, input, textarea, select, option";
  for (const one of all("button, label, legend, h2, h3, span, p, summary")) {
    if (one.matches(own) || one.closest(own) !== null || one.textContent.trim() === "") continue;
    const style = getComputedStyle(one);
    if (style.display !== "inline" && style.overflowX !== "visible" && one.clientWidth > 1 && one.scrollWidth > one.clientWidth + 1) found.push(`cut: ${nameOf(one)}`);
  }

  // Controls of the bar, the form, the right column and the feet: none lies over another.
  const controls = all('[data-header-slot="quiz"] button, .quiz-desk-form :is(button, input, textarea, select, .quiz-chip), .quiz-desk-side :is(button, input, textarea, select), .quiz-desk-outline-foot button');
  const boxes = controls.map((element) => ({ element, box: element.getBoundingClientRect() }));
  boxes.forEach((a, index) => {
    for (const b of boxes.slice(index + 1)) {
      if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
      const [x, y] = [Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left), Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)];
      const isApart = a.element.closest(".quiz-desk-form-body") !== b.element.closest(".quiz-desk-form-body"); // the foot stands under the scrolled form
      if (x > 1 && y > 1 && !isApart) found.push(`over each other: ${nameOf(a.element)} and ${nameOf(b.element)}`);
    }
  });

  for (const part of all(".quiz-desk-form-body .quiz-chips, .quiz-desk-form-body .quiz-options")) {
    if (part.getBoundingClientRect().right > (part.closest(".quiz-group, fieldset")?.parentElement ?? part).getBoundingClientRect().right + 1) found.push(`sticks out: ${part.className}`);
  }

  const [form, slide] = [all(".quiz-desk-form")[0], all(".quiz-desk-side .quiz-slide")[0]];
  if (window.innerWidth >= 1440 && form && slide && slide.offsetWidth < form.offsetWidth) found.push(`slide ${String(slide.offsetWidth)} < form ${String(form.offsetWidth)}`);
  return found;
});

/** Where everything outside the form and the slide stands. */
const frame = (page: Page): Promise<string[]> => page.evaluate(() =>
  [...document.querySelectorAll('.app-header button, .quiz-desk-outline, .quiz-desk-outline-foot button, .quiz-desk-rounds > li, .quiz-desk-row, .quiz-desk-form, .quiz-desk-side, .quiz-desk-form-foot')].map((one) => {
    const box = one.getBoundingClientRect();
    return `${one.className} ${[box.left, box.top, box.width, box.height].map(Math.round).join(",")}`;
  }));

/** Selects a row of the outline and waits until the workspace shows it. */
async function select(page: Page, place: string): Promise<void> {
  await root(page).locator(`[data-focus="${place}"]`).click();
  await expect(root(page).locator(`[data-focus="${place}"]`)).toHaveAttribute("aria-current", "true");
  await expect(desk(page)).toHaveAttribute("data-screen", place.startsWith("question") ? "editor" : "round");
}

for (const { width, height, hasTouch } of SIZES) {
  for (const lang of ["en", "bg", "de"] as const) {
    test.describe(`${String(width)}×${String(height)}${hasTouch ? ", touch" : ""}, ${lang}`, () => {
      test.use({ viewport: { width, height }, hasTouch });

      test("every kind of question and round, light and dark: one filled button, whole labels, nothing over anything", async ({ page }) => {
        test.setTimeout(120_000);
        if (lang !== "en") await page.addInitScript((code) => { localStorage.setItem("quizzard:v1:lang", JSON.stringify(code)); }, lang);
        await openQuiz(page, everyKind());
        await expect(desk(page)).toBeVisible();
        const problems: string[] = [];
        let before: string[] | undefined;
        for (const place of PLACES) {
          await select(page, place);
          problems.push(...(await faults(page)).map((fault) => `${place}: ${fault}`));
          // Rows open and close with the round selected: within one round the frame stands still.
          const now = place.startsWith("question:q") ? await frame(page) : undefined;
          if (before && now && JSON.stringify(now) !== JSON.stringify(before)) problems.push(`${place}: the frame moved — ${now.filter((one, index) => one !== before?.[index]).slice(0, 3).join(" | ")}`);
          before = now;
        }
        // The colours are the only thing a theme changes: the fill is looked for in the dark once.
        await page.emulateMedia({ colorScheme: "dark" });
        for (const place of ["round:r1", "question:q2"]) await select(page, place);
        problems.push(...(await faults(page)).map((fault) => `dark: ${fault}`));
        expect(problems).toEqual([]);
      });
    });
  }
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the workspace has no serious accessibility problem: a question, a round, an empty round (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openQuiz(page, everyKind());
    expect(isDesk(page)).toBe(true);
    for (const place of ["question:q2", "round:r1", "round:r2", "question:p1", "round:re", "round:rl"]) {
      await select(page, place);
      await axe(page, place);
      await axe(page, `${place}, the bar`, '[data-header-slot="quiz"]');
    }
  });
}
