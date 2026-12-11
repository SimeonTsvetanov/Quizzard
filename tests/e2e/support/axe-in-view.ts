import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// axe at the screen's real size with things that float over the page — the editor's sticky bar, the header, a toast
// (code review 2026-12-11). Such a bar lies over whichever field passes under it, so which one that is depends on the
// scroll: luck, not the screen. Each run leaves out exactly the parts covered at that moment, then scrolls each of them
// into view and checks it there, until every part was checked uncovered; a part that never comes out from under a bar
// fails, as it would for a person. Never a window stretched to the page's height: no phone has that layout.

/** The axe tags of every check (design rule 5). */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
/** What may be covered: the parts axe judges one by one (targets, fields, words). */
const PARTS = "a[href], button, input, select, textarea, summary, [tabindex], [role=button], label, h1, h2, h3, p, span, legend, img, svg";
/** How many scroll positions are tried for the parts still covered; each pass checks at least one more of them. */
const MAX_PASSES = 12;

/**
 * Numbers the `parts` inside `scope` once (`data-axe-part`), marks those a bar lies over now (`data-axe-covered`) and
 * returns which are covered and which are not. A bar is a fixed or sticky element of less than half the screen's
 * height, not a dialog: a full-screen layer (the stage) or a modal window is a screen of its own, not a bar over one.
 * With a modal window open only its own parts count: the page behind it is inert, checked as it is.
 */
function markCovered({ scope, parts }: { readonly scope: string; readonly parts: string }): { covered: string[]; clear: string[] } {
  const root = document.querySelector(scope);
  if (root === null) return { covered: [], clear: [] };
  const modal = document.querySelector("dialog:modal");
  const floating = [...document.querySelectorAll<HTMLElement>("body *")].filter((element) => {
    const { position } = getComputedStyle(element);
    const { height } = element.getBoundingClientRect();
    const isBar = (position === "fixed" || position === "sticky") && element.tagName !== "DIALOG" && height > 0 && height < innerHeight / 2;
    return isBar && element.checkVisibility() && (modal === null || modal.contains(element));
  });
  const covered: string[] = [];
  const clear: string[] = [];
  let next = document.querySelectorAll("[data-axe-part]").length;
  for (const part of root.querySelectorAll<HTMLElement>(parts)) {
    if (!part.checkVisibility() || (modal !== null && !modal.contains(part))) continue;
    if (!part.hasAttribute("data-axe-part")) part.setAttribute("data-axe-part", String(next++));
    const id = part.getAttribute("data-axe-part") ?? "";
    const box = part.getBoundingClientRect();
    // Covered = a floating element (not the part's own, nor one inside it) is what the screen shows over part of it.
    const isCovered = floating.some((bar) => {
      if (bar.contains(part) || part.contains(bar)) return false;
      const over = bar.getBoundingClientRect();
      const left = Math.max(box.left, over.left, 0);
      const right = Math.min(box.right, over.right, innerWidth);
      const top = Math.max(box.top, over.top, 0);
      const bottom = Math.min(box.bottom, over.bottom, innerHeight);
      if (right - left < 1 || bottom - top < 1) return false;
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      return hit !== null && bar.contains(hit);
    });
    part.toggleAttribute("data-axe-covered", isCovered);
    (isCovered ? covered : clear).push(id);
  }
  return { covered, clear };
}

/** Runs axe on what `include` names, the covered parts left out; returns each serious or critical violation as a line. */
async function serious(page: Page, include: string, name: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).include(include).exclude("[data-axe-covered]").withTags(TAGS).analyze();
  return violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => `${name}: ${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
}

/**
 * Expects no serious or critical axe violation inside `scope`, every part checked where nothing floats over it, at the
 * page's own size. The scroll is put back afterwards.
 * @param page - the page
 * @param name - what is on show, for the message
 * @param scope - the part of the page that is checked; default the quiz creator
 */
export async function axeInView(page: Page, name: string, scope = '[data-miniapp="quiz"]'): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  const scrolled = await page.evaluate(() => window.scrollY);
  const found = new Set<string>();
  const checked = new Set<string>();
  const waiting = new Set<string>();
  const tries = new Map<string, number>();
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const { covered, clear } = await page.evaluate(markCovered, { scope, parts: PARTS }); // runs in the page: what it needs goes in as an argument
    // The first run checks the whole scope; a later one only the parts that came out from under a bar since (fast).
    const due = pass === 0 ? [] : clear.filter((id) => waiting.has(id));
    for (const id of clear) {
      checked.add(id);
      waiting.delete(id);
    }
    for (const id of covered) if (!checked.has(id)) waiting.add(id);
    if (pass === 0) for (const problem of await serious(page, scope, name)) found.add(problem);
    else if (due.length > 0) {
      await page.evaluate((ids) => { for (const id of ids) document.querySelector(`[data-axe-part="${id}"]`)?.setAttribute("data-axe-due", ""); }, due);
      for (const problem of await serious(page, "[data-axe-due]", name)) found.add(problem);
      await page.evaluate(() => { for (const part of document.querySelectorAll("[data-axe-due]")) part.removeAttribute("data-axe-due"); });
    }
    // Into view a different way at each try: centred, then at the top, then at the bottom of the screen.
    const next = [...waiting].find((id) => (tries.get(id) ?? 0) < 3);
    if (next === undefined) break;
    const tried = tries.get(next) ?? 0;
    tries.set(next, tried + 1);
    await page.evaluate(([id, block]) => {
      document.querySelector(`[data-axe-part="${id}"]`)?.scrollIntoView({ block, behavior: "instant" });
      return new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); });
    }, [next, (["center", "start", "end"] as const)[tried] ?? "center"] as const);
  }
  const stuck = await page.evaluate((ids) => ids.map((id) => {
    const part = document.querySelector(`[data-axe-part="${id}"]`);
    return `${part?.tagName.toLowerCase() ?? "?"} “${(part?.textContent ?? "").trim().slice(0, 30)}”`;
  }), [...waiting]);
  await page.evaluate((top) => {
    window.scrollTo({ top, behavior: "instant" });
    for (const part of document.querySelectorAll("[data-axe-part]")) part.removeAttribute("data-axe-part");
    for (const part of document.querySelectorAll("[data-axe-covered]")) part.removeAttribute("data-axe-covered");
  }, scrolled);
  expect([...found]).toEqual([]);
  expect(stuck.map((part) => `${name}: ${part} never comes out from under what floats over it`)).toEqual([]);
}
