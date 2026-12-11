import { expect, test, type Page } from "@playwright/test";
import { doubleTheText, settled, widenTextSpacing } from "./support/fit.ts";

// Whether the shell holds on small phones (audit 2026-12-11, package S1): every header button of every tool on the
// screen and tappable at 320px, each an icon with its name as a tooltip (F-01, F-09), and Home, the header, the menu
// and the sheets inside the screen with twice the text and with WCAG 1.4.12 text spacing (F-04). The tool screens' own
// content is measured by their own specs.

test.use({ bypassCSP: true }); // widenTextSpacing adds a style element

const TOOLS = ["teams", "scores", "sheet", "quiz"] as const;

/** Opens a tool; Scores gets a player first, so its session buttons are in the header. */
async function openTool(page: Page, id: (typeof TOOLS)[number]): Promise<void> {
  await page.goto(`./#/${id}`);
  await expect(page.locator(`[data-miniapp="${id}"]`)).toBeVisible();
  if (id === "scores") {
    const name = page.locator('[data-miniapp="scores"] input').first();
    await name.fill("Ana");
    await name.press("Enter");
    await expect(page.locator('[data-header] [title="Clear session"]')).toBeVisible();
  }
  await settled(page);
}

/** Every visible control of the header that is not on the screen, covered, or without a name and a tooltip. */
function headerProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    for (const control of document.querySelectorAll<HTMLElement>("[data-header] button, [data-header] a")) {
      const box = control.getBoundingClientRect();
      if (box.width === 0 || control.closest("[hidden]") !== null) continue;
      const name = control.getAttribute("aria-label") ?? "";
      if (box.left < 0 || box.right > width) found.push(`off the screen: ${name}`);
      const atCentre = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (atCentre === null || !control.contains(atCentre)) found.push(`covered: ${name}`);
      if (box.width < 44 || box.height < 44) found.push(`smaller than a finger: ${name}`);
      if (name === "" || control.title !== name) found.push(`no name or tooltip: ${control.tagName.toLowerCase()}.${control.className}`);
    }
    return found;
  });
}

/** The tool's name beside the logo: shown whole or not at all, never cut. */
function toolNameState(page: Page): Promise<"whole" | "away" | "cut"> {
  return page.evaluate(() => {
    const name = document.querySelector<HTMLElement>("[data-header-tool]");
    const frame = name?.parentElement?.getBoundingClientRect();
    if (name === null || frame === undefined || name.hidden) return "away";
    const box = name.getBoundingClientRect();
    if (box.top >= frame.bottom) return "away"; // wrapped below the header's one row
    return box.right <= frame.right + 0.5 && box.left >= frame.left - 0.5 ? "whole" : "cut";
  });
}

/** Elements that end past the page's right edge, or the page itself scrolling sideways. */
function pastTheEdge(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found = document.documentElement.scrollWidth > width ? [`the page scrolls sideways (${String(document.documentElement.scrollWidth)}px)`] : [];
    for (const element of document.querySelectorAll<HTMLElement>("[data-header] *, .home *, dialog[open] *")) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || element.closest(".scene, [aria-hidden=true], .visually-hidden") !== null) continue;
      if (box.right > width + 0.5) found.push(`${element.tagName.toLowerCase()}.${element.className}: ${element.textContent.trim().slice(0, 30)}`);
    }
    return found;
  });
}

for (const width of [320, 360]) {
  test.describe(`at ${String(width)}px`, () => {
    test.use({ viewport: { width, height: 640 } });

    for (const id of TOOLS) {
      test(`${id}: every header button is on the screen, tappable and named, and the tool name is whole or away`, async ({ page }) => {
        await openTool(page, id);
        expect(await headerProblems(page)).toEqual([]);
        expect(await toolNameState(page)).not.toBe("cut");
      });
    }
  });
}

test.describe("with twice the text on a 360px phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("Home, its header and its tiles stay inside the screen", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("[data-launcher] a").first()).toBeVisible();
    await settled(page);
    await doubleTheText(page);
    await settled(page);
    expect(await pastTheEdge(page)).toEqual([]);
    expect(await headerProblems(page)).toEqual([]);
  });

  for (const id of TOOLS) {
    test(`${id}: the header keeps every button on the screen`, async ({ page }) => {
      await openTool(page, id);
      await doubleTheText(page);
      await settled(page);
      expect(await headerProblems(page)).toEqual([]);
      expect(await toolNameState(page)).not.toBe("cut");
    });
  }

  test("the menu, Settings and Help stay inside the screen", async ({ page }) => {
    await page.goto("./");
    await page.locator("[data-menu-open]").click();
    await doubleTheText(page);
    await settled(page);
    expect(await pastTheEdge(page)).toEqual([]);
    for (const sheet of ["settings", "help"]) {
      await page.goto("about:blank"); // a fresh page: doubleTheText runs once per load
      await page.goto(`./#${sheet}`);
      await expect(page.locator(`dialog[data-dialog="${sheet}"][open]`)).toBeVisible();
      await doubleTheText(page);
      await settled(page);
      expect(await pastTheEdge(page), sheet).toEqual([]);
    }
  });
});

test.describe("with WCAG text spacing on a 320px phone", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("Home and every tool's header stay inside the screen", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("[data-launcher] a").first()).toBeVisible();
    await widenTextSpacing(page);
    await settled(page);
    expect(await pastTheEdge(page)).toEqual([]);
    for (const id of TOOLS) {
      await openTool(page, id);
      await widenTextSpacing(page);
      await settled(page);
      expect(await headerProblems(page), id).toEqual([]);
    }
  });
});
