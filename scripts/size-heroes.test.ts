// Unit tests for scripts/size-heroes.ts (heroes PLAN §1.6): the heroes' two blocks of the player template
// under their own budget and out of the template's, and the proof that no first load carries the heroes.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { checkTemplateBudget } from "./size-check.ts";
import { HEROES_MARK, PLAYER_HEROES_BUDGET_KB, checkHeroesBudget, checkNoHeroesUpFront } from "./size-heroes.ts";

describe("the heroes of the player template (heroes PLAN §1.6)", () => {
  const noise = (bytes: number): string => Array.from({ length: Math.ceil(bytes / 8) }, (_, index) => (index * 2654435761 % 4294967296).toString(36).padStart(8, "0")).join("");
  const page = (script: string, style: string, main = "main()"): string => `<style>body{}</style><style id="qp-heroes-style">${style}</style><script id="qp-heroes">${script}</script><script>${main}</script>`;

  it("budget is 100 KB gzip, and the mark is the player's own", () => {
    expect(PLAYER_HEROES_BUDGET_KB).toBe(100);
    const mark = readFileSync(new URL("../miniapps/quiz/packages/player/src/heroes/mark.ts", import.meta.url), "utf8");
    expect(mark).toContain(`export const HEROES_MARK = "${HEROES_MARK}";`);
  });

  it("counts the heroes' script and style, and names them in the report", () => {
    const script = noise(10 * 1024);
    const style = noise(5 * 1024);
    const result = checkHeroesBudget(page(script, style));
    expect(result.isWithinBudget).toBe(true);
    expect(result.totalKb).toBeCloseTo((gzipSync(script).length + gzipSync(style).length) / 1024, 1);
    expect(result.report).toMatch(/^size-check PASS: Quiz player heroes [\d.]+ KB gzip \(budget 100 KB\) — script [\d.]+ KB · style [\d.]+ KB$/);
  });

  it("fails over the budget", () => {
    expect(checkHeroesBudget(page(noise(PLAYER_HEROES_BUDGET_KB * 2 * 1024), "a{}")).isWithinBudget).toBe(false);
  });

  it("fails when either block is missing: a budget that passes on nothing is no budget", () => {
    for (const html of ["<style>x</style><script>main()</script>", '<style id="qp-heroes-style">a{}</style><script>main()</script>', '<script id="qp-heroes">h()</script><script>main()</script>']) {
      const result = checkHeroesBudget(html);
      expect(result.isWithinBudget, html).toBe(false);
      expect(result.report).toContain("lacks the heroes' script or style block");
    }
  });

  it("leaves the heroes out of the template's own budget", () => {
    const main = noise(70 * 1024);
    const alone = checkTemplateBudget(`<style>body{}</style><script>${main}</script>`).totalKb;
    const withHeroes = checkTemplateBudget(page(noise(30 * 1024), noise(10 * 1024), main));
    expect(withHeroes.isWithinBudget).toBe(true);
    expect(withHeroes.totalKb).toBeCloseTo(alone, 0);
  });
});

describe("the heroes are never loaded up front (heroes PLAN §1.6)", () => {
  const build = (files: Readonly<Record<string, string>>): string => {
    const dist = mkdtempSync(join(tmpdir(), "size-check-heroes-"));
    mkdirSync(join(dist, "assets"));
    for (const [name, code] of Object.entries(files)) writeFileSync(join(dist, "assets", name), code);
    return dist;
  };
  const upFront = ["assets/index-home.js", "assets/miniapp-quiz-main-a.js"];

  it("passes when the heroes' chunk has the mark and no up-front script has it", () => {
    const dist = build({ "index-home.js": "home()", "miniapp-quiz-main-a.js": 'const l=()=>import("./miniapp-quiz-heroes-b.js")', "miniapp-quiz-heroes-b.js": `x.dataset.qh="${HEROES_MARK}"` });
    const result = checkNoHeroesUpFront(dist, upFront);
    expect(result.isWithinBudget).toBe(true);
    expect(result.report).toContain("miniapp-quiz-heroes-b.js");
  });

  it("fails when Home's first load or the quiz's first open carries the mark, and names the file", () => {
    const dist = build({ "index-home.js": "home()", "miniapp-quiz-main-a.js": `h("${HEROES_MARK}")`, "miniapp-quiz-heroes-b.js": `"${HEROES_MARK}"` });
    const result = checkNoHeroesUpFront(dist, upFront);
    expect(result.isWithinBudget).toBe(false);
    expect(result.report).toContain("assets/miniapp-quiz-main-a.js");
  });

  it("fails when the build has no heroes chunk, or one without the mark (the check would prove nothing)", () => {
    for (const files of [{ "index-home.js": "home()", "miniapp-quiz-main-a.js": "main()" }, { "index-home.js": "home()", "miniapp-quiz-main-a.js": "main()", "miniapp-quiz-heroes-b.js": "empty()" }]) {
      const result = checkNoHeroesUpFront(build(files), upFront);
      expect(result.isWithinBudget).toBe(false);
      expect(result.report).toContain("no assets/miniapp-quiz-heroes-*.js with the heroes' code");
    }
  });
});
