import { expect, test, type Page } from "@playwright/test";
import { app as config, type AppConfig } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { doubleTheText, settled, widenTextSpacing, type Lang } from "./support/fit.ts";

// Whether Teams, Scores and the Answer sheet hold on small phones (audit 2026-12-11, package S2): their own screens
// with twice the text on a 360 px phone and with WCAG 1.4.12 text spacing on a 320 px one, in every language — nothing
// past the screen's edge, no label cut, every answer whole (F-04, F-15). The shell around them: shell-fit.spec.ts.
// Also: a desktop result shows one Share (F-17) and the answer box grows with its answer (F-15).

test.use({ bypassCSP: true }); // widenTextSpacing adds a style element

const app: AppConfig = config;

/** One screen of a tool, made ready to be measured. */
interface ToolScreen {
  readonly name: string;
  readonly tool: "teams" | "scores" | "sheet";
  open(page: Page): Promise<void>;
  /** What else must hold on this screen, as "what: words"; empty when it does. */
  problems?(page: Page): Promise<string[]>;
}

const SCREENS: readonly ToolScreen[] = [
  {
    name: "Teams, names with both notes",
    tool: "teams",
    open: async (page) => {
      await page.locator("#names").fill("Anastasia Petrova\nBoris\nCveti\nDimitar\nanastasia petrova");
      for (let i = 0; i < 4; i++) await page.locator("[data-teams-inc]").click();
    },
  },
  {
    name: "Teams, the result",
    tool: "teams",
    open: async (page) => {
      await page.locator("#names").fill("Anastasia Petrova\nBoris\nCveti\nDimitar");
      await page.locator("[data-teams-form] [type=submit]").click();
      await expect(page.locator(".team-card")).toHaveCount(2);
    },
  },
  {
    name: "Scores, two players",
    tool: "scores",
    open: async (page) => {
      const name = page.locator('[data-miniapp="scores"] input').first();
      for (const player of ["Ana", "Boris"]) {
        await name.fill(player);
        await name.press("Enter");
      }
      await expect(page.locator(".leader-name")).toBeVisible();
    },
  },
  {
    name: "Answer sheet, a long answer",
    tool: "sheet",
    open: async (page) => {
      await writeAnswer(page, "Leonardo da Vinci painted it in Florence");
    },
  },
  {
    name: "Answer sheet, answers hidden by the eye",
    tool: "sheet",
    open: async (page) => {
      await writeAnswer(page, "Leonardo da Vinci painted it in Florence");
      await page.locator("[data-mark-button=right]").first().click(); // the longest label: "1 of 1 right"
      await page.locator("[data-eye]").click();
      await expect(page.locator("[data-eye]")).toHaveAttribute("aria-pressed", "true");
    },
  },
  {
    name: "Answer sheet, a line picked up by its number",
    tool: "sheet",
    open: async (page) => {
      await writeAnswer(page, "Leonardo da Vinci painted it in Florence");
      await page.locator(".sheet-number").first().click();
      await expect(page.locator(".sheet-number").first()).toHaveAttribute("aria-pressed", "true");
    },
  },
  {
    name: "Answer sheet, the writing panel open",
    tool: "sheet",
    open: async (page) => {
      await page.locator(".sheet-answer").first().click();
      await page.locator(".sheet-pad textarea").fill("Leonardo da Vinci painted it in Florence, in the years after 1503");
    },
    // The bin in the head's corner (Moni 2026-12-13) never covers or cuts the title "Round 1 · Answer 1".
    problems: (page) =>
      page.evaluate(() => {
        const title = document.querySelector(".sheet-pad-title");
        const bin = document.querySelector(".sheet-pad-remove");
        if (title === null || bin === null) return ["no panel title or bin"];
        const words = title.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(title);
        const text = range.getBoundingClientRect();
        return [
          ...(text.right > bin.getBoundingClientRect().left + 0.5 ? [`under the bin: ${title.textContent}`] : []),
          ...(text.right > words.right + 0.5 || title.scrollWidth > title.clientWidth + 1 ? [`cut: ${title.textContent}`] : []),
        ];
      }),
  },
];

/**
 * Writes the first answer of the Answer sheet: in the line on a desktop, in the writing panel (closed again with "Done")
 * on a touch screen, whose lines only open the panel (Moni 2026-12-13).
 */
async function writeAnswer(page: Page, text: string): Promise<void> {
  const line = page.locator(".sheet-answer").first();
  await line.click();
  if (!(await line.evaluate((box: HTMLTextAreaElement) => box.readOnly))) {
    await line.fill(text);
    return;
  }
  await page.locator(".sheet-pad textarea").fill(text);
  await page.locator(".sheet-pad [data-pad-done]").click();
  await expect(page.locator(".sheet-pad")).toBeHidden();
}

/** Opens a tool in a language and gets the screen ready. */
async function openScreen(page: Page, lang: Lang, screen: ToolScreen): Promise<void> {
  await page.goto(`./${languagePath(app, lang)}#/${screen.tool}`);
  await expect(page.locator(`[data-miniapp="${screen.tool}"]`)).toBeVisible();
  await screen.open(page);
  await settled(page);
}

/**
 * Returns what of the tool's screen is past the screen's edge, cut ("…" or clipped words) or hidden in its box (an
 * answer longer than its box), as "what: words"; empty when all is whole.
 */
function toolProblems(page: Page, tool: string): Promise<string[]> {
  return page.evaluate((id) => {
    const width = document.documentElement.clientWidth;
    const found = document.documentElement.scrollWidth > width ? [`the page scrolls sideways (${String(document.documentElement.scrollWidth)}px)`] : [];
    const scope = document.querySelector(`[data-miniapp="${id}"]`);
    if (scope === null) return ["no tool"];
    for (const element of scope.querySelectorAll<HTMLElement>("*")) {
      const box = element.getBoundingClientRect();
      if (box.width <= 2 || box.height <= 2 || element.closest("[hidden], .visually-hidden, .sr-only, [aria-hidden=true], svg") !== null) continue;
      const words = (element instanceof HTMLTextAreaElement ? element.value : element.textContent).trim().slice(0, 30);
      if (box.right > width + 0.5 || box.left < -0.5) found.push(`past the edge: ${element.tagName.toLowerCase()}.${element.className} ${words}`);
      // An answer of more than three lines is cut on purpose and says so with "…" (`data-more`, Moni 2026-12-13).
      if (element instanceof HTMLTextAreaElement && element.scrollHeight > element.clientHeight + 1 && element.closest("[data-more]") === null) found.push(`hidden in its box: ${words}`);
      const style = getComputedStyle(element);
      const hasText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "");
      if (!hasText || (style.overflowX === "visible" && style.textOverflow !== "ellipsis")) continue;
      const range = document.createRange();
      range.selectNodeContents(element);
      if (range.getBoundingClientRect().width > box.width + 0.5) found.push(`cut: ${words}`);
    }
    return [...new Set(found)];
  }, tool);
}

for (const lang of app.languages) {
  test.describe(`${lang}: with twice the text on a 360 px phone`, () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

    for (const screen of SCREENS) {
      test(`${screen.name}: nothing past the edge, nothing cut`, async ({ page }) => {
        await openScreen(page, lang, screen);
        await doubleTheText(page);
        await settled(page);
        expect(await toolProblems(page, screen.tool)).toEqual([]);
        expect((await screen.problems?.(page)) ?? []).toEqual([]);
      });
    }
  });

  test.describe(`${lang}: with WCAG text spacing on a 320 px phone`, () => {
    test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

    for (const screen of SCREENS) {
      test(`${screen.name}: nothing past the edge, nothing cut`, async ({ page }) => {
        await openScreen(page, lang, screen);
        await widenTextSpacing(page);
        // The style is added in the middle of a visit and changes no box: nothing tells a tool to measure again, as a
        // resize does when a person changes the text size or zoom. The Answer sheet marks an answer of more than
        // three lines when it measures (Moni 2026-12-13).
        await page.evaluate(() => window.dispatchEvent(new Event("resize")));
        await settled(page);
        expect(await toolProblems(page, screen.tool)).toEqual([]);
        expect((await screen.problems?.(page)) ?? []).toEqual([]);
      });
    }
  });
}

test.describe("on a 360 px phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("F-15: a long answer wraps in its box beside its marks; a pasted line break stays (Moni 2026-12-13)", async ({ page }) => {
    await page.goto("./#/sheet");
    const answer = page.locator(".sheet-answer").first();
    // Three lines at this width: the list shows no more of an answer (Moni 2026-12-13; sheet-host.spec.ts has the "…").
    await writeAnswer(page, "Leonardo da Vinci painted it");
    const fit = await answer.evaluate((box) => {
      const marks = box.closest(".sheet-row")?.querySelector(".sheet-marks")?.getBoundingClientRect();
      const own = box.getBoundingClientRect();
      return { whole: box.scrollHeight <= box.clientHeight + 1, lines: own.height > 50, besideMarks: marks !== undefined && marks.top < own.bottom && marks.bottom > own.top };
    });
    expect(fit).toEqual({ whole: true, lines: true, besideMarks: true });
    // A touch screen pastes into the writing panel (Moni 2026-12-13); the line follows it.
    await answer.click();
    const box = page.locator(".sheet-pad textarea");
    await box.fill("Paris\nLondon");
    await expect(box).toHaveValue("Paris\nLondon");
    await expect(answer).toHaveValue("Paris\nLondon");
    // Pasted in the middle of an answer, the caret stays after the pasted words (code review 2026-12-11).
    await box.fill("Paris");
    await box.evaluate((field: HTMLTextAreaElement) => { field.setSelectionRange(2, 2); });
    await page.keyboard.insertText("x\ny");
    await expect(box).toHaveValue("Pax\nyris");
    await expect(answer).toHaveValue("Pax\nyris");
    expect(await box.evaluate((field: HTMLTextAreaElement) => [field.selectionStart, field.selectionEnd])).toEqual([5, 5]);
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("F-17: Teams' result shows one Share, its own; Share app stays in the menu inside a tool", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator('[data-header] [data-action="share"]')).toBeVisible();
    await page.goto("./#/teams");
    await page.locator("#names").fill("Ana\nBoris\nCveti\nDimitar");
    await page.locator("[data-teams-form] [type=submit]").click();
    await expect(page.locator(".team-card")).toHaveCount(2);
    await expect(page.getByRole("button", { name: /^Share/ }).filter({ visible: true })).toHaveCount(1);
    await expect(page.locator("[data-share]")).toBeVisible();
    await page.locator("[data-menu-open]").click();
    await expect(page.locator('dialog[data-menu] [data-action="share"]')).toBeVisible();
  });
});
