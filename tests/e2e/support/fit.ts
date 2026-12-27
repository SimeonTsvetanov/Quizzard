import { expect, type Page } from "@playwright/test";
import { app as config, type AppConfig } from "../../../app.config.ts";
import { languagePath } from "../../../scripts/seo.ts";
import { putInLibrary } from "./quiz-db.ts";
import { root, type SeedFile } from "./quiz-ux.ts";
import { tool } from "./quiz-desk.ts";

// Whether the creator's words fit, measured (audit 2026-12-11, package Q1): no label cut ("Save q…", "Previ…"), no
// text past the screen's edge, no name clipped in its box — on small phones, in every language, with larger text and
// with wider text spacing. The two text settings are emulated as the audit did; a phone's own setting is still to try.

const app: AppConfig = config;

/** A language of the app. */
export type Lang = AppConfig["languages"][number];

/**
 * Opens the creator's library in a language with one quiz in it, and opens the quiz.
 * @param page - the page
 * @param lang - the language of the address
 * @param file - the quiz
 */
export async function openQuizIn(page: Page, lang: Lang, file: SeedFile): Promise<void> {
  await page.goto(`./${languagePath(app, lang)}#/quiz`);
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [file]);
  await page.reload();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tool(page).locator("[data-play-quiz], [data-play-hint]")).toBeVisible();
}

/**
 * Returns every text of the creator (and of a window open over it) that is cut or past the screen's edge, as
 * "what: words"; empty when all is whole. A text counts as cut when its words are wider than its box — measured on the
 * words, not `scrollWidth`, which is rounded and misses the quarter pixel that already ends them in "…" — or taller
 * than a box that does not grow. Pictures of slides are left out: they are drawn to fit (render/fit.ts).
 * @param page - the page
 */
export function cutTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const scope = document.querySelector('[data-miniapp="quiz"]');
    if (scope === null) return ["no creator"];
    // The page's width, not `innerWidth`: a phone's layout viewport grows with a page that is too wide.
    const width = document.documentElement.clientWidth;
    const elements = scope.querySelectorAll<HTMLElement>("button, summary, a, label, legend, h1, h2, h3, p, span, textarea");
    for (const element of elements) {
      const box = element.getBoundingClientRect();
      if (box.width <= 2 || box.height <= 2 || element.closest("[hidden], .quiz-thumb, .quiz-stage, .visually-hidden, [data-icon-only] > span") !== null) continue;
      const words = element.textContent.trim().slice(0, 40);
      if (words === "" && !(element instanceof HTMLTextAreaElement)) continue;
      const style = getComputedStyle(element);
      if (box.right > width + 0.5 || box.left < -0.5) found.push(`past the edge: ${words}`);
      const hasText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "");
      if (hasText && (style.overflowX !== "visible" || style.textOverflow === "ellipsis")) {
        const range = document.createRange();
        range.selectNodeContents(element);
        if (range.getBoundingClientRect().width > box.width + 0.01) found.push(`cut: ${words}`);
      }
      const isClamped = style.webkitLineClamp !== "none" && style.webkitLineClamp !== "";
      if (!isClamped && style.overflowY !== "visible" && element.scrollHeight > element.clientHeight + 1) found.push(`cut below: ${words || (element as HTMLTextAreaElement).value}`);
    }
    return found;
  });
}

/**
 * Larger text as the audit emulated it (WCAG 1.4.4): every element's text twice its size, the layout left alone. Run
 * once per page load — on a page drawn again a new element would inherit a size already doubled.
 * @param page - the page, just loaded on the screen to check
 */
export async function doubleTheText(page: Page): Promise<void> {
  await page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>("body *")];
    const sizes = all.map((element) => parseFloat(getComputedStyle(element).fontSize));
    all.forEach((element, index) => { element.style.fontSize = `${String((sizes[index] ?? 16) * 2)}px`; });
  });
}

/**
 * WCAG 1.4.12 text spacing, as the W3C's bookmarklet sets it: line height 1.5, letters 0.12 em, words 0.16 em apart and
 * paragraphs 2 em. The page's CSP must be bypassed (`test.use({ bypassCSP: true })`).
 * @param page - the page
 */
export async function widenTextSpacing(page: Page): Promise<void> {
  await page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }" });
}

/**
 * Waits until every animation that ends has ended (cards deal in scaled) and the creator's labels have been measured
 * (dom/fit-label.ts measures in the next frame).
 * @param page - the page
 */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))),
  );
  await page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(() => { resolve(); }); }); }));
}
