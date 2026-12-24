// Unit tests for scripts/size-check.ts (PLAN T-07): which scripts count as Home's first load and how
// the budget verdict is reached, and the per-mini-app lazy budgets (T-10). `pnpm verify` runs the
// script itself on the real app/dist.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  HOME_JS_BUDGET_KB, MINIAPP_FIRST_OPEN_BUDGETS_KB, MINIAPP_JS_BUDGETS_KB, checkBudget, checkFirstOpenBudget, checkHomeHasNoMiniAppCode, checkLanguageHomes, checkMiniAppBudget, firstLoadScripts,
  measureFirstOpen, measureHomeScripts, measureMiniAppScripts, staticImports,
  AI_WINDOW_MARK, checkAiTextsApart, checkFirstOpenPrecached, checkTemplateBudget, PLAYER_TEMPLATE_BUDGET_KB, MASCOTS_PAGE_BUDGET_KB, checkMascotsBudget, measureMascotsPage,
} from "./size-check.ts";
import { chunkLanguage, heaviestLanguageLoad, miniAppChunkPrefix } from "./size-budget.ts";

const BASE = "/app/";
const HTML = `<!doctype html><html><head>
<script src="./theme-init.js"></script>
<script type="module" crossorigin src="/app/assets/index-abc.js"></script>
<link rel="modulepreload" crossorigin href="/app/assets/shared-def.js">
<link rel="stylesheet" crossorigin href="/app/assets/index-xyz.css">
<script type="application/ld+json">{"name":"not a file"}</script>
<script src="https://example.com/tracker.js"></script>
</head><body><script type="module" src="/app/assets/index-abc.js"></script></body></html>`;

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
    writeFileSync(join(broken, "index.html"), '<script type="module" src="/app/assets/gone.js"></script>');
    expect(() => measureHomeScripts(broken, BASE)).toThrow(/gone\.js/);
  });
});

describe("the /mascots playground page (brief M-01)", () => {
  it("measures the page's own scripts from its own folder, and theme-init.js from the app's", () => {
    const dist = mkdtempSync(join(tmpdir(), "size-check-"));
    mkdirSync(join(dist, "mascots/assets"), { recursive: true });
    writeFileSync(join(dist, "theme-init.js"), "document.documentElement.dataset.x = '1';");
    writeFileSync(join(dist, "mascots/index.html"), '<script src="../theme-init.js"></script><script type="module" src="/app/mascots/assets/index-abc.js"></script>');
    writeFileSync(join(dist, "mascots/assets/index-abc.js"), "export const z = 3;");
    const sizes = measureMascotsPage(dist, BASE);
    expect(sizes.map(({ file }) => file)).toEqual(["../theme-init.js", "assets/index-abc.js"]);
    expect(checkMascotsBudget(sizes).isWithinBudget).toBe(true);
  });
  it("fails without the page (the build stopped writing it) and over its budget", () => {
    expect(measureMascotsPage(mkdtempSync(join(tmpdir(), "size-check-")), BASE)).toEqual([]);
    expect(checkMascotsBudget([]).report).toMatch(/FAIL: no mascots\/index\.html/);
    expect(checkMascotsBudget([{ file: "a.js", gzipBytes: (MASCOTS_PAGE_BUDGET_KB + 1) * 1024 }]).isWithinBudget).toBe(false);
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

describe("only the language on show is loaded (languages PLAN G-07)", () => {
  const LANGS = ["en", "bg", "de"] as const;

  it("a chunk named for a language belongs to it; the 8-character hash may hold a dash", () => {
    expect(chunkLanguage("assets/miniapp-sheet-de-C5ZKIn-R.js", LANGS)).toBe("de");
    expect(chunkLanguage("assets/miniapp-sheet-help-bg-q04rKxPx.js", LANGS)).toBe("bg");
    expect(chunkLanguage("assets/language-de-B2gTI9Z8.js", LANGS)).toBe("de");
    expect(chunkLanguage("assets/miniapp-sheet-help-q04rKxPx.js", LANGS)).toBeNull();
    expect(chunkLanguage("assets/miniapp-sheet-main-ab-de-xy.js", LANGS)).toBeNull(); // "-de-" inside the hash is no language
    expect(chunkLanguage("assets/miniapp-sheet-decks-q04rKxPx.js", LANGS)).toBeNull();
  });

  it("a mini-app's budget holds what its heaviest language loads: the shared chunks plus that language's", () => {
    const sizes = [
      { file: "assets/miniapp-sheet-main-AAAAAAAA.js", gzipBytes: 5000 },
      { file: "assets/miniapp-sheet-help-BBBBBBBB.js", gzipBytes: 1000 },
      { file: "assets/miniapp-sheet-bg-CCCCCCCC.js", gzipBytes: 900 },
      { file: "assets/miniapp-sheet-help-bg-DDDDDDDD.js", gzipBytes: 1300 },
      { file: "assets/miniapp-sheet-de-EEEEEEEE.js", gzipBytes: 800 },
      { file: "assets/miniapp-sheet-help-de-FFFFFFFF.js", gzipBytes: 1200 },
    ];
    const load = heaviestLanguageLoad(sizes, LANGS);
    expect(load.lang).toBe("bg");
    expect(load.sizes.map(({ file }) => file)).toEqual(["assets/miniapp-sheet-main-AAAAAAAA.js", "assets/miniapp-sheet-help-BBBBBBBB.js", "assets/miniapp-sheet-bg-CCCCCCCC.js", "assets/miniapp-sheet-help-bg-DDDDDDDD.js"]);
    expect(checkMiniAppBudget("sheet", load.sizes, 15, load.lang ?? undefined).report).toContain('size-check PASS: Mini-app "sheet" JS (heaviest language: bg) 8 KB gzip (budget 15 KB)');
  });

  it("without language chunks every chunk counts and no language is named", () => {
    const sizes = [{ file: "assets/miniapp-teams-main-AAAAAAAA.js", gzipBytes: 5000 }, { file: "assets/miniapp-teams-help-BBBBBBBB.js", gzipBytes: 1000 }];
    expect(heaviestLanguageLoad(sizes, LANGS)).toEqual({ lang: null, sizes });
    expect(heaviestLanguageLoad([], LANGS)).toEqual({ lang: null, sizes: [] });
  });

  it("each language's Home is held to Home's budget: the entry plus the chunk its page preloads", () => {
    const dist = mkdtempSync(join(tmpdir(), "size-check-languages-"));
    mkdirSync(join(dist, "assets"));
    mkdirSync(join(dist, "bg"));
    writeFileSync(join(dist, "assets/index-abc.js"), "export const x = 1;");
    writeFileSync(join(dist, "assets/language-bg-AAAAAAAA.js"), "y".repeat(200));
    writeFileSync(join(dist, "bg/index.html"), '<script type="module" src="/app/assets/index-abc.js"></script><link rel="modulepreload" href="/app/assets/language-bg-AAAAAAAA.js">');
    const [bg, ...rest] = checkLanguageHomes(dist, BASE, ["en", "bg"]);
    expect(rest).toEqual([]);
    expect(bg?.isWithinBudget).toBe(true);
    expect(bg?.report).toMatch(/Home first-load JS at \/bg\/ .*assets\/index-abc\.js .*assets\/language-bg-AAAAAAAA\.js/);
    expect(() => checkLanguageHomes(dist, BASE, ["en", "de"])).toThrow(/de/); // a language page the build did not write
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

describe("the AI windows' texts stay out of the quiz's first open", () => {
  const dist = mkdtempSync(join(tmpdir(), "size-check-ai-texts-"));
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "assets", "miniapp-quiz-main-a.js"), 'const t={ai:{open:"Make a quiz with AI"}};');
  writeFileSync(join(dist, "assets", "miniapp-quiz-ai-b.js"), `const more={ai:{intro:${JSON.stringify(AI_WINDOW_MARK)}}};`);

  it("passes when only the windows' own chunk holds them", () => {
    expect(checkAiTextsApart(dist, ["assets/miniapp-quiz-main-a.js"])).toMatchObject({ isWithinBudget: true, report: expect.stringContaining("PASS") as unknown });
  });

  it("fails, naming the chunk, when a first-open chunk holds one", () => {
    const failed = checkAiTextsApart(dist, ["assets/miniapp-quiz-main-a.js", "assets/miniapp-quiz-ai-b.js"]);
    expect(failed.isWithinBudget).toBe(false);
    expect(failed.report).toContain("assets/miniapp-quiz-ai-b.js");
  });

  it("fails when no first-open chunk was found, so a renamed main chunk never passes unread", () => {
    expect(checkAiTextsApart(dist, []).isWithinBudget).toBe(false);
  });
});

describe("the quiz's first open is precached whole", () => {
  const dist = mkdtempSync(join(tmpdir(), "size-check-first-open-precache-"));
  const worker = (urls: readonly string[]): string => `e.precacheAndRoute([${urls.map((url) => `{url:"${url}",revision:null}`).join(",")}],{})`;

  it("passes when the worker lists every first-open chunk", () => {
    writeFileSync(join(dist, "service-worker.js"), worker(["index.html", "assets/miniapp-quiz-main-a.js", "assets/src-b.js"]));
    expect(checkFirstOpenPrecached(dist, ["assets/miniapp-quiz-main-a.js", "assets/src-b.js"])).toMatchObject({ isWithinBudget: true, report: expect.stringContaining("all 2 chunks") as unknown });
  });

  it("fails, naming the chunk, when one is left out — a first-open module cut into a chunk named for the assistant", () => {
    writeFileSync(join(dist, "service-worker.js"), worker(["index.html", "assets/miniapp-quiz-main-a.js"]));
    const failed = checkFirstOpenPrecached(dist, ["assets/miniapp-quiz-main-a.js", "assets/miniapp-quiz-agent-switch-c.js"]);
    expect(failed.isWithinBudget).toBe(false);
    expect(failed.report).toContain("assets/miniapp-quiz-agent-switch-c.js");
  });

  it("fails when nothing was found to compare", () => {
    writeFileSync(join(dist, "service-worker.js"), worker(["index.html"]));
    expect(checkFirstOpenPrecached(dist, []).isWithinBudget).toBe(false);
    writeFileSync(join(dist, "service-worker.js"), "self.__WB_MANIFEST;");
    expect(checkFirstOpenPrecached(dist, ["assets/miniapp-quiz-main-a.js"]).isWithinBudget).toBe(false);
  });
});

describe("the quiz player's template (quiz-creator SPEC AC11)", () => {
  /** Text that gzip cannot shrink much: every chunk is different. */
  const noise = (bytes: number): string => Array.from({ length: Math.ceil(bytes / 8) }, (_, index) => (index * 2654435761 % 4294967296).toString(36).padStart(8, "0")).join("");
  const font = (bytes: number): string => `@font-face{src:url(data:font/woff2;base64,${"QUJD".repeat(Math.ceil(bytes / 4))}) format("woff2")}`;

  it("budget is 150 KB gzip (raised from 80 for the tiebreak's shootout, from 84 for Stichy, DECISIONS 2026-12-01; from 87 for the music's song order, DECISIONS 2026-12-02; from 88 for playing alone, DECISIONS 2026-12-09; from 96 for German, DECISIONS 2026-12-10; from 100 for the share text and hints of 0.64.0, Moni's „промени границата на 150!“, DECISIONS 2026-12-14)", () => {
    expect(PLAYER_TEMPLATE_BUDGET_KB).toBe(150);
  });

  it("counts the page without its embedded fonts, and names the fonts and the whole page in the report", () => {
    const code = noise(40 * 1024);
    const withFonts = `<style>${font(50_000)}${font(70_000)}</style><script>${code}</script>`;
    const withoutFonts = `<style>${font(0)}${font(0)}</style><script>${code}</script>`;
    const result = checkTemplateBudget(withFonts);
    expect(result.isWithinBudget).toBe(true);
    expect(result.totalKb).toBeCloseTo(checkTemplateBudget(withoutFonts).totalKb, 1);
    expect(result.report).toMatch(/^size-check PASS: Quiz player template [\d.]+ KB gzip without fonts \(budget 150 KB\) — 2 embedded fonts 117\.2 KB/);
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
