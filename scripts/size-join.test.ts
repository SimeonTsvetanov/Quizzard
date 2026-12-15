// Unit tests for scripts/size-join.ts (online PLAN ON-06a): what counts as the /join page's first load, the report of
// its CSS and heroes' chunk, the rig that must not reach it, and the precache that must not name it. `pnpm size` runs
// the checks on the real app/dist.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { JOIN_PAGE_BUDGET_KB } from "./size-check.ts";
import { HEROES_MARK } from "./size-heroes.ts";
import { checkJoinBudget, checkJoinHasNoRig, checkJoinNotPrecached, measureJoinPage } from "./size-join.ts";

/** A build folder with a /join page: its entry, its stylesheet, three language chunks and the heroes' chunk. */
function builtPage(extra: Readonly<Record<string, string>> = {}): string {
  const dist = mkdtempSync(join(tmpdir(), "size-join-"));
  mkdirSync(join(dist, "join/assets"), { recursive: true });
  const files: Record<string, string> = {
    "join/index.html": '<script src="../theme-init.js"></script><script type="module" src="/join/assets/index-abcdefgh.js"></script><link rel="stylesheet" crossorigin href="/join/assets/index-abcdefgh.css">',
    "join/assets/index-abcdefgh.js": "export const page = 1;",
    "join/assets/index-abcdefgh.css": ".join-page{color:red}",
    "join/assets/en-aaaaaaaa.js": "export const en = {};",
    "join/assets/bg-bbbbbbbb.js": `export const bg = { long: "${"Влезте в играта ".repeat(40)}" };`,
    "join/assets/de-cccccccc.js": "export const de = {};",
    "join/assets/stills-dddddddd.js": "export const createHeroStill = () => null;",
    "join/assets/stills-eeeeeeee.css": ".qh-still{display:block}",
    ...extra,
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dist, file), text);
  return dist;
}

describe("the /join page's budget", () => {
  it("counts the scripts of its HTML and its heaviest language chunk; reports the CSS and the heroes apart", () => {
    const dist = builtPage();
    const sizes = measureJoinPage(dist, [{ file: "assets/index-abcdefgh.js", gzipBytes: 100 }]);
    expect(sizes?.scripts.map(({ file }) => file)).toEqual(["assets/index-abcdefgh.js", "join/assets/bg-bbbbbbbb.js"]);
    expect(sizes?.styles.map(({ file }) => file)).toEqual(["join/assets/index-abcdefgh.css"]);
    expect(sizes?.heroes.map(({ file }) => file).sort()).toEqual(["join/assets/stills-dddddddd.js", "join/assets/stills-eeeeeeee.css"]);
    const verdict = checkJoinBudget(sizes, JOIN_PAGE_BUDGET_KB);
    expect(verdict.isWithinBudget).toBe(true);
    expect(verdict.report).toMatch(/PASS: The \/join phone page first-load JS .* · CSS [\d.]+ KB · heroes' chunk [\d.]+ KB/);
  });

  it("fails without the page, and over its budget", () => {
    expect(measureJoinPage(mkdtempSync(join(tmpdir(), "size-join-")), [])).toBeNull();
    expect(checkJoinBudget(null, JOIN_PAGE_BUDGET_KB).report).toMatch(/FAIL: no join\/index\.html/);
    const heavy = { scripts: [{ file: "a.js", gzipBytes: (JOIN_PAGE_BUDGET_KB + 1) * 1024 }], styles: [], heroes: [] };
    expect(checkJoinBudget(heavy, JOIN_PAGE_BUDGET_KB).isWithinBudget).toBe(false);
  });
});

describe("the heroes on /join", () => {
  it("passes with the stills' chunk and no rig", () => {
    expect(checkJoinHasNoRig(builtPage()).isWithinBudget).toBe(true);
  });

  it("fails when a file carries the rig's mark, or the stills' chunk is gone", () => {
    const rigged = checkJoinHasNoRig(builtPage({ "join/assets/rig-ffffffff.js": `el.dataset.qh = "${HEROES_MARK}";` }));
    expect(rigged.isWithinBudget).toBe(false);
    expect(rigged.report).toContain("rig-ffffffff.js");
    const dist = mkdtempSync(join(tmpdir(), "size-join-"));
    mkdirSync(join(dist, "join/assets"), { recursive: true });
    expect(checkJoinHasNoRig(dist).report).toMatch(/FAIL: the \/join build has no stills/);
  });
});

describe("the precache and /join", () => {
  const worker = (entries: readonly string[]): string => {
    const dist = mkdtempSync(join(tmpdir(), "size-join-sw-"));
    writeFileSync(join(dist, "service-worker.js"), `e.precacheAndRoute([${entries.map((url) => `{url:"${url}",revision:"1"}`).join(",")}])`);
    return dist;
  };

  it("passes when the worker names nothing under join/", () => {
    expect(checkJoinNotPrecached(worker(["index.html", "assets/index-abc.js", "mascots/index.html"])).isWithinBudget).toBe(true);
  });

  it("fails when it does, or lists nothing at all", () => {
    const found = checkJoinNotPrecached(worker(["index.html", "join/index.html", "join/assets/index-abc.js"]));
    expect(found.isWithinBudget).toBe(false);
    expect(found.report).toContain("join/index.html · join/assets/index-abc.js");
    expect(checkJoinNotPrecached(worker([])).isWithinBudget).toBe(false);
  });
});
