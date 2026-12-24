// `pnpm size` (the last step of `pnpm verify`) — Home's first-load JavaScript budget (SPEC §7, PLAN
// T-07): the gzip size of every script the built app/dist/index.html loads up front — `<script src>`
// (module entry and classic) and `<link rel="modulepreload">` — never lazy chunks or the service
// worker — and that none of it is mini-app code (React never reaches Home, PLAN §1.1 item 1); the same budget for
// each language's Home (`bg/index.html`), which also preloads its language's chunk (languages PLAN G-07). Then
// each mini-app's lazy JavaScript (PLAN T-10): every `assets/miniapp-<id>-*.js` chunk (named by
// app/build/miniapp-chunks.ts), and what its first open loads (PLAN T-12): the main chunk and every
// chunk it imports statically. Last, the quiz player's template (quiz-creator SPEC AC11): the one page
// "Export to play" fills, without the fonts and the heroes inside it; the heroes' own checks are in
// scripts/size-heroes.ts (heroes PLAN §1.6), the shared verdict and rounding in scripts/size-budget.ts. And the
// unlisted /mascots playground page, built apart, under a budget of its own (brief M-01, DECISIONS 2026-12-01). And
// that the service worker precaches no tool page (scripts/precache.ts; languages PLAN P-06) and no online code
// (scripts/precache-online.ts; online PLAN fence 2). And the /join phone page of "Play online": its own budget, no hero
// rig, nothing of it precached (scripts/size-join.ts).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { APP_LANGUAGES, app } from "../app.config.ts";
import { enAi } from "../miniapps/quiz/packages/miniapp/src/i18n/en-ai.ts";
import { checkShareCardsNotPrecached, checkToolPagesNotPrecached, precacheUrls } from "./precache.ts";
import { checkAgentNotPrecached } from "./precache-agent.ts";
import { checkOnlineHostNotPrecached } from "./precache-online.ts";
import { type BudgetResult, type ScriptSize, budgetVerdict, heaviestLanguageLoad, miniAppChunkPrefix, toKb } from "./size-budget.ts";
import { checkHeroesBudget, checkNoHeroesUpFront, withoutHeroes } from "./size-heroes.ts";
import { JOIN_PAGE_DIR, checkJoinBudget, checkJoinHasNoRig, checkJoinNotPrecached, measureJoinPage } from "./size-join.ts";

/**
 * Home first-load JS budget in KB gzip (SPEC §7: "Home (shell only) first-load JS ≤ 65 KB gzip"; 60 until 2026-12-14,
 * raised by Moni: DECISIONS). What's new loads its changelog lines when it opens (DECISIONS 2026-12-01), so they never
 * count here.
 */
export const HOME_JS_BUDGET_KB = 65;

/**
 * Lazy JS budget per mini-app in KB gzip: all its chunks together (body, lazy parts, Help) — of those named for a
 * language (`…-de-<hash>.js`, loaded only while it is on show: languages PLAN G-07), only the heaviest language's.
 * TeamSync 1.0.3 is 35 KB, most of it zod (its core validates input); SPEC §7 caps GG Counter at 125 KB. The Answer
 * sheet's was 10 KB until its writing panel, eye and moving lines (DECISIONS 2026-12-13, Moni: 12.7 KB measured).
 */
export const MINIAPP_JS_BUDGETS_KB: Readonly<Record<string, number>> = { teams: 40, sheet: 15 };

/**
 * First-open JS budget per mini-app in KB gzip: its main chunk and every chunk that chunk imports
 * statically (what opening it loads before the first frame), Home's first load not counted again. Its
 * lazy parts — Help, a dialog's content, another language — are not first-open. SPEC §7: GG Counter's
 * screen ≤ 125 KB (React, Radix and Tailwind's output included; its standalone first load had the same
 * budget with its own shell in it). Quiz creator SPEC AC11: "the creator's code ≤ 75 KB gzip on first open" (60 until 2026-11-26, raised by Moni: DECISIONS).
 */
export const MINIAPP_FIRST_OPEN_BUDGETS_KB: Readonly<Record<string, number>> = { scores: 125, quiz: 75 };

/**
 * Budget of the quiz player's template in KB gzip, the embedded fonts not counted (quiz-creator SPEC
 * AC11: "the player template ≤ 150 KB gzip without media"; the fonts are fixed files reported next to it).
 * Raised from 80 for the shootout's views (DECISIONS 2026-12-01, tiebreak TB-07: 78.6 → 82.7 KB measured), and from 84
 * for Stichy (heroes H-14, DECISIONS 2026-12-01: 84.04 measured + 2 KB headroom, rounded up), and from 87 for the
 * song order and fades of the music (DECISIONS 2026-12-02: 86.7 → 87.13 KB measured), and from 88 for playing alone
 * (DECISIONS 2026-12-09, Moni: 87.4 → 95.1 KB measured), and from 96 for the stage's German texts (DECISIONS 2026-12-10,
 * Moni: 98.5 KB measured).
 */
export const PLAYER_TEMPLATE_BUDGET_KB = 150;

/**
 * Budget of the unlisted /mascots playground page in KB gzip (brief M-01, DECISIONS 2026-12-01): every script its
 * page loads up front — the player's stage and views, the heroes, the mascot validator and the page itself, built
 * apart by app/vite.mascots.config.ts so the app's own budgets never see it. 107.1 KB measured + headroom, rounded up.
 * 115 until the German texts of the stage and the heroes (DECISIONS 2026-12-10, Moni: 116.7 KB measured);
 * 118 until MonkY, MishiMaus and the tail's place rule in the validator (118.3 KB measured; 125 gives the next
 * heroes room, under Moni's "raise the limit for future updates" of 2026-12-14, DECISIONS); 135 since Drago and Presteak
 * (125.2 KB measured, DECISIONS 2026-12-17).
 */
export const MASCOTS_PAGE_BUDGET_KB = 135;

/** The playground page's folder inside the build. */
export const MASCOTS_PAGE_DIR = "mascots";

/**
 * Budget of the /join phone page of "Play online" in KB gzip (online PLAN ON-06a): its first-load JavaScript — the
 * scripts of its HTML and one language chunk — built apart by app/vite.join.config.ts; its CSS and the heroes' chunk
 * are reported beside it (scripts/size-join.ts).
 */
export const JOIN_PAGE_BUDGET_KB = 40;

/** The built template, from the repo root (miniapps/quiz/packages/player/build.ts writes it). */
export const PLAYER_TEMPLATE_FILE = "miniapps/quiz/packages/player/dist/template.html";

/** The main chunk's name part (app/build/miniapp-chunks.ts `MAIN_CHUNK_NAME`). */
const MAIN_CHUNK = "main";

/** A string only React's runtime contains: Home's first load must not have it. */
const REACT_MARK = "react.transitional.element";

const SCRIPT_TAG = /<script\b[^>]*\ssrc=["']([^"']+)["'][^>]*>/gi;
const PRELOAD_TAG = /<link\b[^>]*\srel=["']modulepreload["'][^>]*>/gi;
const HREF = /\shref=["']([^"']+)["']/i;

/**
 * Lists the same-origin scripts a page loads before any user action, as paths inside the build.
 * @param html - the built index.html
 * @param basePath - the Pages path the build uses (`app.basePath`, e.g. `/` or `/app/`)
 * @returns unique paths in page order; external URLs are left out (CSP allows none)
 */
export function firstLoadScripts(html: string, basePath: string): string[] {
  const scripts = [...html.matchAll(SCRIPT_TAG)].map((match) => match[1] ?? "");
  const preloads = [...html.matchAll(PRELOAD_TAG)].map((match) => HREF.exec(match[0])?.[1] ?? "");
  const paths = [...scripts, ...preloads].filter((url) => url !== "" && !/^([a-z]+:)?\/\//i.test(url)).map((url) => toBuildPath(url, basePath));
  return [...new Set(paths)];
}

/** `/app/assets/x.js` (base `/app/`), `/assets/x.js` (base `/`) or `./theme-init.js` → `assets/x.js`, `theme-init.js`. */
function toBuildPath(url: string, basePath: string): string {
  const path = url.split(/[?#]/)[0] ?? "";
  if (path.startsWith(basePath)) return path.slice(basePath.length);
  return path.replace(/^\.?\//, "");
}

/**
 * Measures the first-load scripts of a build.
 * @param distDir - the build folder (`app/dist`)
 * @param basePath - the Pages path of the build
 * @param page - the page inside the build: Home, or a language's Home (`bg/index.html`)
 * @throws {@link Error} when the page or one of its scripts is missing (run `pnpm build` first)
 */
export function measureHomeScripts(distDir: string, basePath: string, page = "index.html"): ScriptSize[] {
  const html = readFileSync(join(distDir, page), "utf8");
  return firstLoadScripts(html, basePath).map((file) => ({ file, gzipBytes: gzipSync(readFileSync(join(distDir, file))).length }));
}

/**
 * Compares the measured scripts with the budget.
 * @param sizes - from {@link measureHomeScripts}
 * @param budgetKb - the budget in KB gzip
 * @param label - what the report names: Home, or a language's Home
 */
export function checkBudget(sizes: readonly ScriptSize[], budgetKb: number = HOME_JS_BUDGET_KB, label = "Home first-load JS"): BudgetResult {
  return budgetVerdict({ label, sizes, budgetKb });
}

/**
 * Compares each language's Home but the first (`<lang>/index.html`: the entry plus its language's chunk) with Home's
 * budget.
 * @param distDir - the build folder (`app/dist`)
 * @param basePath - the Pages path of the build
 * @param languages - the languages on show, the first one at the app's own address
 */
export function checkLanguageHomes(distDir: string, basePath: string, languages: readonly string[]): BudgetResult[] {
  return languages.slice(1).map((lang) => checkBudget(measureHomeScripts(distDir, basePath, `${lang}/index.html`), HOME_JS_BUDGET_KB, `Home first-load JS at /${lang}/`));
}

/**
 * Measures the lazy chunks of one mini-app in a build.
 * @param distDir - the build folder (`app/dist`)
 * @param id - the mini-app's registry id
 * @returns its `assets/miniapp-<id>-*.js` files, sorted; none when the build has no such chunk
 */
export function measureMiniAppScripts(distDir: string, id: string): ScriptSize[] {
  const prefix = miniAppChunkPrefix(id);
  return readdirSync(join(distDir, "assets"))
    .filter((name) => name.startsWith(prefix) && name.endsWith(".js"))
    .sort()
    .map((name) => ({ file: `assets/${name}`, gzipBytes: gzipSync(readFileSync(join(distDir, "assets", name))).length }));
}

/**
 * Compares a mini-app's chunks with its budget.
 * @param id - the mini-app's registry id (the report names it)
 * @param sizes - from {@link measureMiniAppScripts}, or one language's load of them (`heaviestLanguageLoad`); none
 * fails, because a budgeted mini-app without chunks means the build stopped naming them and the budget would pass unchecked
 * @param budgetKb - the budget in KB gzip
 * @param lang - the language whose load `sizes` is, when the mini-app has language chunks (the report names it)
 */
export function checkMiniAppBudget(id: string, sizes: readonly ScriptSize[], budgetKb: number, lang?: string): BudgetResult {
  const result = budgetVerdict({ label: `Mini-app "${id}" JS${lang === undefined ? "" : ` (heaviest language: ${lang})`}`, sizes, budgetKb });
  if (sizes.length > 0) return result;
  return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: no assets/${miniAppChunkPrefix(id)}*.js in the build (app/build/miniapp-chunks.ts names them)` };
}

/**
 * Lists the chunks a chunk imports statically (`import … from "./x.js"`, `import "./x.js"`), not
 * `import("./x.js")`, as paths inside the build.
 * @param code - a built chunk
 * @param file - its path inside the build (imports are relative to its folder)
 */
export function staticImports(code: string, file: string): string[] {
  const folder = file.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "";
  const found = [...code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g)].map((match) => `${folder}${match[1] ?? ""}`);
  return [...new Set(found)];
}

/**
 * Measures what the first open of a mini-app loads: its main chunk and, transitively, every chunk
 * imported statically, except Home's first-load scripts (already loaded).
 * @param distDir - the build folder (`app/dist`)
 * @param id - the mini-app's registry id
 * @param home - Home's first-load scripts ({@link firstLoadScripts})
 * @returns main chunk first; none when the build has no `miniapp-<id>-main-*.js`
 */
export function measureFirstOpen(distDir: string, id: string, home: readonly string[]): ScriptSize[] {
  const prefix = `${miniAppChunkPrefix(id)}${MAIN_CHUNK}-`;
  const main = readdirSync(join(distDir, "assets")).filter((name) => name.startsWith(prefix) && name.endsWith(".js"));
  const queue = main.map((name) => `assets/${name}`);
  const seen = new Set<string>(home);
  const sizes: ScriptSize[] = [];
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(join(distDir, file));
    sizes.push({ file, gzipBytes: gzipSync(code).length });
    queue.push(...staticImports(code.toString("utf8"), file));
  }
  return sizes;
}

/**
 * Compares a mini-app's first open with its budget.
 * @param sizes - from {@link measureFirstOpen}; none fails (the main chunk is no longer named)
 */
export function checkFirstOpenBudget(id: string, sizes: readonly ScriptSize[], budgetKb: number): BudgetResult {
  if (sizes.length === 0) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: no assets/${miniAppChunkPrefix(id)}${MAIN_CHUNK}-*.js in the build (app/build/miniapp-chunks.ts names it)` };
  return budgetVerdict({ label: `Mini-app "${id}" first-open JS`, sizes, budgetKb });
}

/**
 * Checks that Home's first load carries no mini-app code: no `miniapp-*` chunk and no React runtime.
 * @param distDir - the build folder
 * @param home - Home's first-load scripts
 */
export function checkHomeHasNoMiniAppCode(distDir: string, home: readonly string[]): BudgetResult {
  const offending = home.filter((file) => file.startsWith("assets/miniapp-") || readFileSync(join(distDir, file), "utf8").includes(REACT_MARK));
  const isWithinBudget = offending.length === 0;
  const report = isWithinBudget ? "size-check PASS: Home first load has no mini-app code and no React" : `size-check FAIL: Home first load carries mini-app code or React — ${offending.join(" · ")}`;
  return { isWithinBudget, totalKb: 0, report };
}

/**
 * Measures the scripts the /mascots playground page loads up front (its own build, `<distDir>/mascots/`).
 * @param distDir - the build folder (`app/dist`)
 * @param basePath - the Pages path of the build
 * @returns none when the build has no playground page
 */
export function measureMascotsPage(distDir: string, basePath: string): ScriptSize[] {
  const pageDir = join(distDir, MASCOTS_PAGE_DIR);
  if (!existsSync(join(pageDir, "index.html"))) return [];
  return measureHomeScripts(pageDir, `${basePath}${MASCOTS_PAGE_DIR}/`);
}

/**
 * Compares the playground page with its budget.
 * @param sizes - from {@link measureMascotsPage}; none fails (the build no longer writes the page)
 * @param budgetKb - the budget in KB gzip
 */
export function checkMascotsBudget(sizes: readonly ScriptSize[], budgetKb: number = MASCOTS_PAGE_BUDGET_KB): BudgetResult {
  if (sizes.length === 0) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: no ${MASCOTS_PAGE_DIR}/index.html in the build (app/vite.mascots.config.ts writes it)` };
  return budgetVerdict({ label: "The /mascots playground page JS", sizes, budgetKb });
}

/** A sentence only the AI windows show (the quiz creator's `i18n/en-ai.ts`), as a built chunk holds it. */
export const AI_WINDOW_MARK: string = enAi.ai.intro;

/**
 * Checks that the quiz creator's first open carries none of the AI windows' English texts: they are fetched with the
 * windows (the creator's `screens/ai/texts.ts`), a third of the first open's own dictionary otherwise.
 * @param distDir - the build folder
 * @param firstOpen - the chunks the first open loads ({@link measureFirstOpen})
 * @param mark - a text only the windows show
 */
export function checkAiTextsApart(distDir: string, firstOpen: readonly string[], mark: string = AI_WINDOW_MARK): BudgetResult {
  const offending = firstOpen.filter((file) => readFileSync(join(distDir, file), "utf8").includes(mark));
  const isWithinBudget = offending.length === 0 && firstOpen.length > 0;
  const report = isWithinBudget
    ? "size-check PASS: the AI windows' texts load with the windows, never with the quiz's first open"
    : `size-check FAIL: the quiz's first open carries the AI windows' texts — ${offending.join(" · ") || "no first-open chunk was found"} (miniapps/quiz/packages/miniapp/src/i18n/en-first.ts imports them?)`;
  return { isWithinBudget, totalKb: 0, report };
}

/**
 * Checks that the service worker precaches every chunk the quiz creator's first open loads: the creator opens without
 * a network. A first-open module shared with a part that is kept out of the precache ("Connect an assistant",
 * scripts/precache-agent.ts) can be cut into a chunk named for that part — and would be left out with it.
 * @param distDir - the build folder; its `service-worker.js` is read
 * @param firstOpen - the chunks the first open loads ({@link measureFirstOpen})
 */
export function checkFirstOpenPrecached(distDir: string, firstOpen: readonly string[]): BudgetResult {
  const urls = new Set(precacheUrls(readFileSync(join(distDir, "service-worker.js"), "utf8")));
  const missing = firstOpen.filter((file) => !urls.has(file));
  const isWithinBudget = missing.length === 0 && firstOpen.length > 0 && urls.size > 0;
  const report = isWithinBudget
    ? `size-check PASS: the precache holds all ${String(firstOpen.length)} chunks of the quiz's first open (it opens offline)`
    : `size-check FAIL: the quiz's first open loads chunks the service worker does not precache, so it would not open offline — ${missing.join(" · ") || "no first-open chunk or no precache list was found"}`;
  return { isWithinBudget, totalKb: 0, report };
}

/** The scripts the /join page's HTML loads; none when the build has no page (its check then fails). */
function joinScripts(distDir: string): ScriptSize[] {
  const pageDir = join(distDir, JOIN_PAGE_DIR);
  return existsSync(join(pageDir, "index.html")) ? measureHomeScripts(pageDir, `${app.basePath}${JOIN_PAGE_DIR}/`) : [];
}

/** A font embedded in the template's stylesheet as a data URL. */
const EMBEDDED_FONT = /url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/g;

/**
 * Compares the quiz player's template with its budget: the gzip size of the page with its embedded
 * fonts and the heroes' two blocks taken out (both are counted apart; the fonts are named in the report).
 * @param html - the built template
 * @param budgetKb - the budget in KB gzip
 */
export function checkTemplateBudget(html: string, budgetKb: number = PLAYER_TEMPLATE_BUDGET_KB): BudgetResult {
  const fonts = [...html.matchAll(EMBEDDED_FONT)].map((match) => match[1] ?? "");
  const fontBytes = fonts.reduce((sum, base64) => sum + base64.length, 0);
  const totalKb = toKb(gzipSync(withoutHeroes(html).replace(EMBEDDED_FONT, "url()")).length);
  const isWithinBudget = totalKb <= budgetKb;
  const rest = `${String(fonts.length)} embedded fonts ${String(toKb(fontBytes))} KB (base64, not counted) · the whole page ${String(toKb(Buffer.byteLength(html)))} KB, ${String(toKb(gzipSync(html).length))} KB gzip`;
  return { isWithinBudget, totalKb, report: `size-check ${isWithinBudget ? "PASS" : "FAIL"}: Quiz player template ${String(totalKb)} KB gzip without fonts (budget ${String(budgetKb)} KB) — ${rest}` };
}

function main(): void {
  const distDir = resolve(import.meta.dirname, "../app/dist");
  const homeSizes = measureHomeScripts(distDir, app.basePath);
  const home = homeSizes.map(({ file }) => file);
  const template = readFileSync(resolve(import.meta.dirname, "..", PLAYER_TEMPLATE_FILE), "utf8");
  const quizFirstOpen = measureFirstOpen(distDir, "quiz", home).map(({ file }) => file);
  const results = [
    checkBudget(homeSizes),
    ...checkLanguageHomes(distDir, app.basePath, app.languages),
    checkHomeHasNoMiniAppCode(distDir, home),
    ...Object.entries(MINIAPP_JS_BUDGETS_KB).map(([id, budgetKb]) => {
      const load = heaviestLanguageLoad(measureMiniAppScripts(distDir, id), APP_LANGUAGES);
      return checkMiniAppBudget(id, load.sizes, budgetKb, load.lang ?? undefined);
    }),
    ...Object.entries(MINIAPP_FIRST_OPEN_BUDGETS_KB).map(([id, budgetKb]) => checkFirstOpenBudget(id, measureFirstOpen(distDir, id, home), budgetKb)),
    checkTemplateBudget(template),
    checkHeroesBudget(template),
    checkNoHeroesUpFront(distDir, [...home, ...quizFirstOpen]),
    checkAiTextsApart(distDir, quizFirstOpen),
    checkFirstOpenPrecached(distDir, quizFirstOpen),
    checkMascotsBudget(measureMascotsPage(distDir, app.basePath)),
    checkJoinBudget(measureJoinPage(distDir, joinScripts(distDir)), JOIN_PAGE_BUDGET_KB),
    checkJoinHasNoRig(distDir),
    checkJoinNotPrecached(distDir),
    checkToolPagesNotPrecached(distDir, app),
    checkShareCardsNotPrecached(distDir),
    checkOnlineHostNotPrecached(distDir),
    checkAgentNotPrecached(distDir),
  ];
  for (const result of results) console.log(result.report);
  if (results.some((result) => !result.isWithinBudget)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
