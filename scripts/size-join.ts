// The /join part of `pnpm size` (online PLAN ON-06a; ARCHITECTURE §7): the phone page of "Play online", built apart by
// app/vite.join.config.ts into `<dist>/join/`. Its first load — the scripts its HTML loads, and the heaviest of its
// language chunks (one always loads before the first screen) — under its own budget; its stylesheet and the heroes'
// chunk (the still figures, fetched while the PIN is typed) are reported beside it. And the proofs that the heroes came
// without the player's rig, and that the app's service worker precaches nothing of the page.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { precacheUrls } from "./precache.ts";
import { type BudgetResult, type ScriptSize, budgetVerdict, toKb } from "./size-budget.ts";
import { HEROES_MARK } from "./size-heroes.ts";

/** The page's folder inside the build. */
export const JOIN_PAGE_DIR = "join";

/** The heroes' chunk of the page: the player's `src/heroes/stills.ts` (export `./hero-stills`), named after its module. */
const STILLS_CHUNK = /^stills-[\w-]{8}\.(js|css)$/;
/** A language chunk of the page (`phone/i18n/<lang>.ts`). */
const LANGUAGE_CHUNK = /^(en|bg|de)-[\w-]{8}\.js$/;
const STYLESHEET = /<link\b[^>]*\srel=["']stylesheet["'][^>]*\shref=["'][^"']*\/assets\/([^"']+)["']/gi;

/** What the page fetches before its first screen and while the PIN is typed, gzip. */
export interface JoinPageSizes {
  /** The scripts of its HTML and its heaviest language chunk (the budget counts these). */
  readonly scripts: readonly ScriptSize[];
  readonly styles: readonly ScriptSize[];
  /** The heroes' chunk, script and style. */
  readonly heroes: readonly ScriptSize[];
}

const gzipOf = (path: string): number => gzipSync(readFileSync(path)).length;

/**
 * Measures the page's first load and its heroes' chunk.
 * @param distDir - the app's build folder (`app/dist`)
 * @param scripts - the scripts its HTML loads (size-check's `measureHomeScripts` on the page's folder)
 * @returns `null` when the build has no page
 */
export function measureJoinPage(distDir: string, scripts: readonly ScriptSize[]): JoinPageSizes | null {
  const pageDir = join(distDir, JOIN_PAGE_DIR);
  if (!existsSync(join(pageDir, "index.html"))) return null;
  const assets = readdirSync(join(pageDir, "assets"));
  const sized = (file: string): ScriptSize => ({ file: `${JOIN_PAGE_DIR}/assets/${file}`, gzipBytes: gzipOf(join(pageDir, "assets", file)) });
  const language = assets.filter((file) => LANGUAGE_CHUNK.test(file)).map(sized).sort((a, b) => b.gzipBytes - a.gzipBytes).slice(0, 1);
  const html = readFileSync(join(pageDir, "index.html"), "utf8");
  const styles = [...html.matchAll(STYLESHEET)].map((match) => sized(match[1] ?? ""));
  return { scripts: [...scripts, ...language], styles, heroes: assets.filter((file) => STILLS_CHUNK.test(file)).map(sized) };
}

/**
 * Compares the page's first-load JavaScript with its budget, and reports its CSS, the heroes' chunk and the sum.
 * @param sizes - from {@link measureJoinPage}; `null` fails (the build no longer writes the page)
 * @param budgetKb - the budget in KB gzip (size-check's `JOIN_PAGE_BUDGET_KB`)
 */
export function checkJoinBudget(sizes: JoinPageSizes | null, budgetKb: number): BudgetResult {
  if (sizes === null) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: no ${JOIN_PAGE_DIR}/index.html in the build (app/vite.join.config.ts writes it)` };
  const verdict = budgetVerdict({ label: "The /join phone page first-load JS", sizes: sizes.scripts, budgetKb });
  const sum = (list: readonly ScriptSize[]): number => list.reduce((total, { gzipBytes }) => total + gzipBytes, 0);
  const css = sum(sizes.styles);
  const heroes = sum(sizes.heroes);
  const wire = sum(sizes.scripts) + css + heroes;
  const rest = `CSS ${String(toKb(css))} KB · heroes' chunk ${String(toKb(heroes))} KB (fetched while the PIN is typed) · together ${String(toKb(wire))} KB gzip, fonts apart`;
  return { ...verdict, report: `${verdict.report} · ${rest}` };
}

/**
 * Checks that the page has its heroes' chunk and that no file of the page carries the rig (the heroes' animation code,
 * marked {@link HEROES_MARK}): the phone shows still figures only.
 * @param distDir - the app's build folder
 */
export function checkJoinHasNoRig(distDir: string): BudgetResult {
  const assets = join(distDir, JOIN_PAGE_DIR, "assets");
  const files = existsSync(assets) ? readdirSync(assets).filter((file) => /\.(js|css)$/.test(file)) : [];
  if (!files.some((file) => STILLS_CHUNK.test(file))) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: the /join build has no stills-*.js chunk (has the heroes' chunk name changed? scripts/size-join.ts)` };
  const rigged = files.filter((file) => readFileSync(join(assets, file), "utf8").includes(HEROES_MARK));
  const isWithinBudget = rigged.length === 0;
  const report = isWithinBudget ? `size-check PASS: the /join page's ${String(files.length)} scripts and styles carry no hero rig` : `size-check FAIL: the /join page carries the heroes' rig — ${rigged.join(" · ")}`;
  return { isWithinBudget, totalKb: 0, report };
}

/**
 * Checks that the app's service worker precaches nothing of /join (app/vite.config.ts `globIgnores` "join/**").
 * @param distDir - the app's build folder; its `service-worker.js` is read
 */
export function checkJoinNotPrecached(distDir: string): BudgetResult {
  const urls = precacheUrls(readFileSync(join(distDir, "service-worker.js"), "utf8"));
  if (urls.length === 0) return { isWithinBudget: false, totalKb: 0, report: "size-check FAIL: service-worker.js lists no precache entries (has vite-plugin-pwa changed its output?)" };
  const found = urls.filter((url) => url.startsWith(`${JOIN_PAGE_DIR}/`));
  const isWithinBudget = found.length === 0;
  const report = isWithinBudget ? `size-check PASS: the precache (${String(urls.length)} entries) names nothing of /${JOIN_PAGE_DIR}/` : `size-check FAIL: the precache names /join files — ${found.join(" · ")} (app/vite.config.ts globIgnores)`;
  return { isWithinBudget, totalKb: 0, report };
}
