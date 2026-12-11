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
      await page.locator(".sheet-answer").first().fill("Leonardo da Vinci painted it in Florence");
    },
  },
];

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
      if (element instanceof HTMLTextAreaElement && element.scrollHeight > element.clientHeight + 1) found.push(`hidden in its box: ${words}`);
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
      });
    }
  });

  test.describe(`${lang}: with WCAG text spacing on a 320 px phone`, () => {
    test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

    for (const screen of SCREENS) {
      test(`${screen.name}: nothing past the edge, nothing cut`, async ({ page }) => {
        await openScreen(page, lang, screen);
        await widenTextSpacing(page);
        await settled(page);
        expect(await toolProblems(page, screen.tool)).toEqual([]);
      });
    }
  });
}

test.describe("on a 360 px phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("F-15: a long answer wraps in its box beside its marks; a pasted line break becomes a space", async ({ page }) => {
    await page.goto("./#/sheet");
    const answer = page.locator(".sheet-answer").first();
    await answer.fill("Leonardo da Vinci painted it in Florence");
    const fit = await answer.evaluate((box) => {
      const marks = box.closest(".sheet-row")?.querySelector(".sheet-marks")?.getBoundingClientRect();
      const own = box.getBoundingClientRect();
      return { whole: box.scrollHeight <= box.clientHeight + 1, lines: own.height > 50, besideMarks: marks !== undefined && marks.top < own.bottom && marks.bottom > own.top };
    });
    expect(fit).toEqual({ whole: true, lines: true, besideMarks: true });
    await answer.fill("Paris\nLondon");
    await expect(answer).toHaveValue("Paris London");
    // Pasted in the middle of an answer, the caret stays after the pasted words (code review 2026-12-11).
    await answer.fill("Paris");
    await answer.evaluate((box: HTMLTextAreaElement) => { box.setSelectionRange(2, 2); });
    await page.keyboard.insertText("x\ny");
    await expect(answer).toHaveValue("Pax yris");
    expect(await answer.evaluate((box: HTMLTextAreaElement) => [box.selectionStart, box.selectionEnd])).toEqual([5, 5]);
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
