/**
 * What the service worker must not precache (docs/languages/PLAN.md P-06): the tool pages of every language and their
 * pictures — reading pages for visitors from search, not needed offline — and the share pictures (SEO pass S-03), which
 * only link previews fetch. app/vite.config.ts takes the globIgnores from here; scripts/size-check.ts reads the built
 * worker's precache list and fails when a tool page or a share picture is in it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AppConfig } from "../app.config.ts";
import type { BudgetResult } from "./size-budget.ts";
import { OG_IMAGE, SHARE_CARD_FOLDER, toolPagePath } from "./seo.ts";

/** One entry of the precache list as vite-plugin-pwa writes it into service-worker.js: `{url:"…",revision:…}`. */
const PRECACHE_ENTRY = /\{url:"([^"]+)",revision:/g;

/**
 * Returns the Workbox `globIgnores` of the tool pages: each page's folder in every language (`quiz-maker/**`,
 * `bg/quiz-maker/**`). The pictures live in the first language's folder, so they are left out with it.
 * @param app - the app; its `toolPages` and languages name the folders
 */
export function toolPageGlobIgnores(app: AppConfig): string[] {
  return app.toolPages.flatMap(({ slug }) => app.languages.map((lang) => `${toolPagePath(app, slug, lang)}**`));
}

/** Returns the Workbox `globIgnores` of the share pictures: the first language's Home card and the folder of the others. */
export function shareCardGlobIgnores(): string[] {
  return [OG_IMAGE.file, `${SHARE_CARD_FOLDER}/**`];
}

/**
 * Returns the addresses the built service worker precaches, relative to the app's path, in their order.
 * @param serviceWorker - the text of the built `service-worker.js`
 */
export function precacheUrls(serviceWorker: string): string[] {
  return [...serviceWorker.matchAll(PRECACHE_ENTRY)].map((match) => match[1] ?? "");
}

/**
 * Returns the precached addresses that belong to a tool page (its HTML or its pictures), in their order.
 * @param app - the app
 * @param urls - from {@link precacheUrls}
 */
export function precachedToolPageFiles(app: AppConfig, urls: readonly string[]): string[] {
  const folders = app.toolPages.flatMap(({ slug }) => app.languages.map((lang) => toolPagePath(app, slug, lang)));
  return urls.filter((url) => folders.some((folder) => url.startsWith(folder)));
}

/**
 * Checks the built worker: its precache names no tool page and no tool page picture.
 * @param distDir - the build folder; its `service-worker.js` is read
 * @param app - the app
 */
export function checkToolPagesNotPrecached(distDir: string, app: AppConfig): BudgetResult {
  const urls = precacheUrls(readFileSync(join(distDir, "service-worker.js"), "utf8"));
  if (urls.length === 0) return { isWithinBudget: false, totalKb: 0, report: "size-check FAIL: service-worker.js lists no precache entries (has vite-plugin-pwa changed its output?)" };
  const found = precachedToolPageFiles(app, urls);
  const isWithinBudget = found.length === 0;
  const report = isWithinBudget
    ? `size-check PASS: the precache (${String(urls.length)} entries) names no tool page`
    : `size-check FAIL: the precache names tool page files — ${found.join(" · ")} (app/vite.config.ts globIgnores, scripts/precache.ts)`;
  return { isWithinBudget, totalKb: 0, report };
}

/**
 * Checks the built worker: its precache names no share picture (og-image.png, og/…).
 * @param distDir - the build folder; its `service-worker.js` is read
 */
export function checkShareCardsNotPrecached(distDir: string): BudgetResult {
  const urls = precacheUrls(readFileSync(join(distDir, "service-worker.js"), "utf8"));
  if (urls.length === 0) return { isWithinBudget: false, totalKb: 0, report: "size-check FAIL: service-worker.js lists no precache entries (has vite-plugin-pwa changed its output?)" };
  const found = urls.filter((url) => url === OG_IMAGE.file || url.startsWith(`${SHARE_CARD_FOLDER}/`));
  const isWithinBudget = found.length === 0;
  const report = isWithinBudget
    ? `size-check PASS: the precache (${String(urls.length)} entries) names no share picture`
    : `size-check FAIL: the precache names share pictures — ${found.join(" · ")} (app/vite.config.ts globIgnores, scripts/precache.ts)`;
  return { isWithinBudget, totalKb: 0, report };
}
