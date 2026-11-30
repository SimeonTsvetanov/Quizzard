// Unit tests for scripts/size-check.ts (PLAN T-07): which scripts count as Home's first load and how
// the budget verdict is reached, and the per-mini-app lazy budgets (T-10). `pnpm verify` runs the
// script itself on the real app/dist.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  HOME_JS_BUDGET_KB, MINIAPP_FIRST_OPEN_BUDGETS_KB, MINIAPP_JS_BUDGETS_KB, checkBudget, checkFirstOpenBudget, checkHomeHasNoMiniAppCode, checkMiniAppBudget, firstLoadScripts,
  measureFirstOpen, measureHomeScripts, measureMiniAppScripts, miniAppChunkPrefix, staticImports,
  checkTemplateBudget, checkHeroesBudget, checkNoHeroesUpFront,
  HEROES_MARK, PLAYER_HEROES_BUDGET_KB, PLAYER_TEMPLATE_BUDGET_KB,
} from "./size-check.ts";

const BASE = "/Quizzard/";
const HTML = `<!doctype html><html><head>
<script src="./theme-init.js"></script>
<script type="module" crossorigin src="/Quizzard/assets/index-abc.js"></script>
<link rel="modulepreload" crossorigin href="/Quizzard/assets/shared-def.js">
<link rel="stylesheet" crossorigin href="/Quizzard/assets/index-xyz.css">
<script type="application/ld+json">{"name":"not a file"}</script>
<script src="https://example.com/tracker.js"></script>
</head><body><script type="module" src="/Quizzard/assets/index-abc.js"></script></body></html>`;

describe("firstLoadScripts", () => {
  it("lists classic and module scripts plus modulepreloads, once each, as build paths", () => {
    expect(firstLoadScripts(HTML, BASE)).toEqual(["theme-init.js", "assets/index-abc.js", "assets/shared-def.js"]);
  });
  it("ignores stylesheets, inline JSON-LD and external URLs", () => {
    const files = firstLoadScripts(HTML, BASE);
    expect(files.some((file) => file.endsWith(".css") || file.includes("example.com"))).toBe(false);
  });
  it("a page without scripts has nothing to count", () => {
    expect(firstLoadScripts("<!doctype html><p>static</p>", BASE)).toEqual([]);
  });
});

describe("measureHomeScripts + checkBudget", () => {
  const dist = mkdtempSync(join(tmpdir(), "size-check-"));
  mkdirSync(join(dist, "assets"));
  const entry = "export const x = 1;\n".repeat(200);
  writeFileSync(join(dist, "index.html"), HTML);
  writeFileSync(join(dist, "theme-init.js"), "document.documentElement.dataset.x = '1';");
  writeFileSync(join(dist, "assets/index-abc.js"), entry);
  writeFileSync(join(dist, "assets/shared-def.js"), "export const y = 2;");
  writeFileSync(join(dist, "assets/lazy-chunk.js"), "x".repeat(500_000)); // lazy: never referenced by index.html

  it("sums the gzip size of the first-load scripts only (the lazy chunk is not counted)", () => {
    const sizes = measureHomeScripts(dist, BASE);
    expect(sizes.map(({ file }) => file)).toEqual(["theme-init.js", "assets/index-abc.js", "assets/shared-def.js"]);
    expect(sizes[1]?.gzipBytes).toBe(gzipSync(entry).length);
    expect(checkBudget(sizes).isWithinBudget).toBe(true);
  });
  it("fails over the budget and says so with the total", () => {
    const result = checkBudget([{ file: "assets/big.js", gzipBytes: (HOME_JS_BUDGET_KB + 1) * 1024 }]);
    expect(result).toMatchObject({ isWithinBudget: false, totalKb: HOME_JS_BUDGET_KB + 1 });
    expect(result.report).toContain("FAIL");
  });
  it("exactly the budget passes", () => {
    expect(checkBudget([{ file: "a.js", gzipBytes: HOME_JS_BUDGET_KB * 1024 }]).isWithinBudget).toBe(true);
  });
  it("a missing file is an error that names it (run the build first)", () => {
    const broken = mkdtempSync(join(tmpdir(), "size-check-"));
    writeFileSync(join(broken, "index.html"), '<script type="module" src="/Quizzard/assets/gone.js"></script>');
    expect(() => measureHomeScripts(broken, BASE)).toThrow(/gone\.js/);
  });
});

describe("mini-app budgets (PLAN T-10)", () => {
  const dist = mkdtempSync(join(tmpdir(), "size-check-miniapp-"));
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "assets/miniapp-teams-src-abc.js"), "export const teams = 1;\n".repeat(100));
  writeFileSync(join(dist, "assets/miniapp-teams-help-def.js"), "export const help = 2;");
  writeFileSync(join(dist, "assets/miniapp-teams-src-abc.css"), "x".repeat(10_000)); // CSS is not JS
  writeFileSync(join(dist, "assets/miniapp-teamsplus-src-ghi.js"), "x".repeat(10_000)); // another id that only starts alike
  writeFileSync(join(dist, "assets/index-abc.js"), "x".repeat(10_000));

  it("chunk names start with miniapp-<id>-", () => {
    expect(miniAppChunkPrefix("teams")).toBe("miniapp-teams-");
  });
  it("counts every JS chunk of the mini-app and nothing else", () => {
    const sizes = measureMiniAppScripts(dist, "teams");
    expect(sizes.map(({ file }) => file)).toEqual(["assets/miniapp-teams-help-def.js", "assets/miniapp-teams-src-abc.js"]);
    expect(checkMiniAppBudget("teams", sizes, 1)).toMatchObject({ isWithinBudget: true });
  });
  it("fails over the budget and names the mini-app", () => {
    const result = checkMiniAppBudget("teams", [{ file: "assets/miniapp-teams-src-abc.js", gzipBytes: 41 * 1024 }], 40);
    expect(result).toMatchObject({ isWithinBudget: false, totalKb: 41 });
    expect(result.report).toContain('FAIL: Mini-app "teams" JS 41 KB');
  });
  it("fails when a budgeted mini-app has no chunk at all (the naming broke)", () => {
    const result = checkMiniAppBudget("scores", measureMiniAppScripts(dist, "scores"), 125);
    expect(result.isWithinBudget).toBe(false);
    expect(result.report).toContain("no assets/miniapp-scores-*.js");
  });
  it("every shipped budget is a positive number of KB", () => {
    for (const budget of Object.values(MINIAPP_JS_BUDGETS_KB)) expect(budget).toBeGreaterThan(0);
  });
});

describe("first open of a mini-app (PLAN T-12)", () => {
  const dist = mkdtempSync(join(tmpdir(), "size-check-first-open-"));
  mkdirSync(join(dist, "assets"));
  const write = (name: string, code: string): void => { writeFileSync(join(dist, "assets", name), code); };
  write("miniapp-scores-main-a.js", `import{a}from"./miniapp-scores-react-b.js";import"./side-c.js";import{h}from"./index-home.js";const l=()=>import("./miniapp-scores-sheet-d.js");${"x".repeat(2000)}`);
  write("miniapp-scores-react-b.js", `import{h}from"./index-home.js";export const a=1;${"y".repeat(3000)}`);
  write("side-c.js", 'import{a}from"./miniapp-scores-react-b.js";');
  write("miniapp-scores-sheet-d.js", "z".repeat(50_000)); // lazy: only import()
  write("index-home.js", "h".repeat(50_000)); // Home's entry: already loaded
  const home = ["assets/index-home.js"];

  it("reads static imports only, relative to the chunk's folder, once each", () => {
    expect(staticImports('import{a}from"./x.js";import "./y.js";import("./z.js");export{b}from"./x.js"', "assets/m.js")).toEqual(["assets/x.js", "assets/y.js"]);
  });
  it("counts the main chunk and its static imports, never a lazy chunk or Home's entry", () => {
    const sizes = measureFirstOpen(dist, "scores", home);
    expect(sizes.map(({ file }) => file)).toEqual(["assets/miniapp-scores-main-a.js", "assets/miniapp-scores-react-b.js", "assets/side-c.js"]);
    expect(checkFirstOpenBudget("scores", sizes, 125)).toMatchObject({ isWithinBudget: true });
  });
  it("fails over the budget, and when the build has no main chunk", () => {
    expect(checkFirstOpenBudget("scores", [{ file: "assets/miniapp-scores-main-a.js", gzipBytes: 126 * 1024 }], 125).report).toContain('FAIL: Mini-app "scores" first-open JS 126 KB');
    const none = checkFirstOpenBudget("teams", measureFirstOpen(dist, "teams", home), 40);
    expect(none.isWithinBudget).toBe(false);
    expect(none.report).toContain("no assets/miniapp-teams-main-*.js");
  });
  it("Home's first load must carry no mini-app chunk and no React runtime", () => {
    expect(checkHomeHasNoMiniAppCode(dist, home).isWithinBudget).toBe(true);
    write("index-react.js", 'const e=Symbol.for("react.transitional.element");');
    expect(checkHomeHasNoMiniAppCode(dist, ["assets/index-react.js", "assets/miniapp-scores-main-a.js"])).toMatchObject({ isWithinBudget: false });
  });
  it("Scores is held to SPEC §7's 125 KB, the quiz creator to its SPEC AC11's 75 KB", () => {
    expect(MINIAPP_FIRST_OPEN_BUDGETS_KB).toEqual({ scores: 125, quiz: 75 });
  });
});

describe("the quiz player's template (quiz-creator SPEC AC11)", () => {
  /** Text that gzip cannot shrink much: every chunk is different. */
  const noise = (bytes: number): string => Array.from({ length: Math.ceil(bytes / 8) }, (_, index) => (index * 2654435761 % 4294967296).toString(36).padStart(8, "0")).join("");
  const font = (bytes: number): string => `@font-face{src:url(data:font/woff2;base64,${"QUJD".repeat(Math.ceil(bytes / 4))}) format("woff2")}`;

  it("budget is 80 KB gzip", () => {
    expect(PLAYER_TEMPLATE_BUDGET_KB).toBe(80);
  });

  it("counts the page without its embedded fonts, and names the fonts and the whole page in the report", () => {
    const code = noise(40 * 1024);
    const withFonts = `<style>${font(50_000)}${font(70_000)}</style><script>${code}</script>`;
    const withoutFonts = `<style>${font(0)}${font(0)}</style><script>${code}</script>`;
    const result = checkTemplateBudget(withFonts);
    expect(result.isWithinBudget).toBe(true);
    expect(result.totalKb).toBeCloseTo(checkTemplateBudget(withoutFonts).totalKb, 1);
    expect(result.report).toMatch(/^size-check PASS: Quiz player template [\d.]+ KB gzip without fonts \(budget 80 KB\) — 2 embedded fonts 117\.2 KB/);
  });

  it("fails when the code alone is over the budget", () => {
    const result = checkTemplateBudget(`<script>${noise(200 * 1024)}</script>`, 80);
    expect(result.isWithinBudget).toBe(false);
    expect(result.report).toContain("size-check FAIL: Quiz player template");
  });

  it("media put into an exported page is not font and would count — the budget is for the template alone", () => {
    const media = `<script type="application/octet-stream">${noise(100 * 1024)}</script>`;
    expect(checkTemplateBudget(`<script>x</script>${media}`, 20).isWithinBudget).toBe(false);
  });
});

describe("the heroes of the player template (heroes PLAN §1.6)", () => {
  const noise = (bytes: number): string => Array.from({ length: Math.ceil(bytes / 8) }, (_, index) => (index * 2654435761 % 4294967296).toString(36).padStart(8, "0")).join("");
  const page = (script: string, style: string, main = "main()"): string => `<style>body{}</style><style id="qp-heroes-style">${style}</style><script id="qp-heroes">${script}</script><script>${main}</script>`;

  it("budget is 45 KB gzip, and the mark is the player's own", () => {
    expect(PLAYER_HEROES_BUDGET_KB).toBe(45);
    const mark = readFileSync(new URL("../miniapps/quiz/packages/player/src/heroes/mark.ts", import.meta.url), "utf8");
    expect(mark).toContain(`export const HEROES_MARK = "${HEROES_MARK}";`);
  });

  it("counts the heroes' script and style, and names them in the report", () => {
    const script = noise(10 * 1024);
    const style = noise(5 * 1024);
    const result = checkHeroesBudget(page(script, style));
    expect(result.isWithinBudget).toBe(true);
    expect(result.totalKb).toBeCloseTo((gzipSync(script).length + gzipSync(style).length) / 1024, 1);
    expect(result.report).toMatch(/^size-check PASS: Quiz player heroes [\d.]+ KB gzip \(budget 45 KB\) — script [\d.]+ KB · style [\d.]+ KB$/);
  });

  it("fails over the budget", () => {
    expect(checkHeroesBudget(page(noise(90 * 1024), "a{}")).isWithinBudget).toBe(false);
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
