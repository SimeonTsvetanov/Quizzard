// The heroes' part of `pnpm size` (heroes PLAN §1.6): the two heroes blocks of the quiz player's template
// under their own budget, and proof that no first load carries the heroes while the app build does have
// their lazy chunk. scripts/size-check.ts runs these checks and measures its template without the blocks.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { type BudgetResult, budgetVerdict, miniAppChunkPrefix } from "./size-budget.ts";

/**
 * Budget of the heroes block of the player template in KB gzip: art, rig + pack keyframes, director,
 * scenes, picker and hero texts EN + BG — the script and the style of the heroes' bundle (heroes PLAN §1.6).
 * 45 until heroes H-13; 48 since (measured 45.07 + 2 KB headroom, rounded up; Moni allowed it, DECISIONS 2026-11-30);
 * 51 since H-14's Stichy (measured 48.72 + 2 KB headroom, rounded up; DECISIONS 2026-12-01);
 * 52 since the heroes' German texts (measured 51.5; DECISIONS 2026-12-10, Moni);
 * 100 since MonkY and MishiMaus (measured 54.2 with ten heroes; Moni set 100 so later heroes have room, DECISIONS 2026-12-14).
 */
export const PLAYER_HEROES_BUDGET_KB = 100;

/**
 * The mark of the heroes' code (= `HEROES_MARK` of the player's src/heroes/mark.ts, held equal by a test;
 * this script cannot import the player): the `data-qh` value of every heroes root.
 */
export const HEROES_MARK = "quizzard-heroes";

/** The heroes' two blocks of the template (build.ts `HEROES_SCRIPT_ID`, `HEROES_STYLE_ID`). */
const HEROES_BLOCKS = [/<script id="qp-heroes">([\s\S]*?)<\/script>/, /<style id="qp-heroes-style">([\s\S]*?)<\/style>/] as const;

/**
 * Returns the template without the heroes' two blocks (their own budget counts them).
 * @param html - the built template
 */
export function withoutHeroes(html: string): string {
  return HEROES_BLOCKS.reduce<string>((page, block) => page.replace(block, ""), html);
}

/**
 * Compares the heroes of the player template with their budget: the gzip size of their script and of
 * their style. A missing block fails: a budget that passes on nothing would be no budget.
 * @param html - the built template
 * @param budgetKb - the budget in KB gzip
 */
export function checkHeroesBudget(html: string, budgetKb: number = PLAYER_HEROES_BUDGET_KB): BudgetResult {
  const [script, style] = HEROES_BLOCKS.map((block) => block.exec(html)?.[1]);
  if (script === undefined || style === undefined) return { isWithinBudget: false, totalKb: 0, report: "size-check FAIL: Quiz player heroes — the template lacks the heroes' script or style block (player build.ts writes both)" };
  const sizes = [{ file: "script", gzipBytes: gzipSync(script).length }, { file: "style", gzipBytes: gzipSync(style).length }];
  return budgetVerdict({ label: "Quiz player heroes", sizes, budgetKb });
}

/**
 * Checks that the heroes are never loaded up front: no script of Home's first load or of the quiz's first
 * open carries their mark, and the build does have the heroes' own chunk with it (else the check proves nothing).
 * @param distDir - the build folder
 * @param upFront - the scripts of Home's first load and of the quiz's first open, as build paths
 */
export function checkNoHeroesUpFront(distDir: string, upFront: readonly string[]): BudgetResult {
  const prefix = `${miniAppChunkPrefix("quiz")}heroes-`;
  const chunks = readdirSync(join(distDir, "assets")).filter((name) => name.startsWith(prefix) && name.endsWith(".js"));
  const marked = chunks.filter((name) => readFileSync(join(distDir, "assets", name), "utf8").includes(HEROES_MARK));
  const offending = upFront.filter((file) => readFileSync(join(distDir, file), "utf8").includes(HEROES_MARK));
  if (marked.length === 0) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: no assets/${prefix}*.js with the heroes' code in the build (the creator's play/heroes.ts is their lazy chunk)` };
  const isWithinBudget = offending.length === 0;
  const report = isWithinBudget ? `size-check PASS: the heroes load apart (${marked.join(" · ")}), never with Home or the quiz's first open` : `size-check FAIL: the heroes' code is loaded up front — ${offending.join(" · ")}`;
  return { isWithinBudget, totalKb: 0, report };
}
