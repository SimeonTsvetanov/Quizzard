// The mascot validator (heroes/check/, MASCOT-FORMAT.md §6): every registered mascot passes, Stichy passes as a new
// mascot handed in the format (the worked example), and every rule has a fixture that breaks it. The validator is
// pure, so these run without a DOM.
import { describe, expect, it } from "vitest";
import { PLAYER_LANGUAGES } from "../../src/hero-types.ts";
import { IMPORTED_BEFORE_FORMAT, RULES, checkMascot, checkRegistry, formatReports, parseEntry, reportsHaveErrors, type MascotInput, type RuleId } from "../../src/heroes/check/index.ts";
import { parseArt, queryAll } from "../../src/heroes/check/tree.ts";
import { ARTS, REPO, STICHY, STICHY_ENTRY, WITHOUT_STICHY } from "./check-fixtures.ts";

const errors = (input: MascotInput, base = WITHOUT_STICHY): string[] =>
  checkMascot(input, base).findings.filter((finding) => finding.severity === "error").map((finding) => `${finding.rule}: ${finding.message}`);

const entry = parseEntry(STICHY_ENTRY);
/** Stichy's entry with some keys changed (or dropped: `undefined`). */
const entryWith = (changes: Record<string, unknown>): unknown => JSON.parse(JSON.stringify({ ...(entry as object), ...changes }));

describe("the registered mascots", () => {
  it("all pass, with the registry as a whole", () => {
    const reports = checkRegistry(REPO, ARTS);
    expect(reportsHaveErrors(reports), formatReports(reports).join("\n")).toBe(false);
    expect(reports.map((report) => report.id)).toEqual([...REPO.mascots.map((mascot) => mascot.id), null]);
  });

  it("Stichy, MonkY and MishiMaus, made in the format, have no finding at all; the seven imported before it only colour warnings", () => {
    for (const report of checkRegistry(REPO, ARTS).filter((each) => each.id !== null)) {
      const rules = new Set(report.findings.map((finding) => `${finding.severity} ${finding.rule}`));
      expect([...rules], report.id ?? "").toEqual(IMPORTED_BEFORE_FORMAT.has(report.id ?? "") ? ["warning colour"] : []);
    }
    expect([...IMPORTED_BEFORE_FORMAT]).toHaveLength(7);
  });

  it("a drawing no mascot names, a family without words or a class painted twice fails the registry", () => {
    const stray = checkRegistry(REPO, { ...ARTS, "griffin.svg": STICHY.svg }).at(-1)?.findings ?? [];
    expect(stray.map((finding) => finding.message)).toEqual([expect.stringContaining("griffin.svg is no mascot's")]);
    const words = checkRegistry({ ...REPO, words: WITHOUT_STICHY.words }, ARTS).at(-1)?.findings ?? [];
    expect(words.map((finding) => finding.rule)).toEqual(PLAYER_LANGUAGES.map(() => "words")); // one per language without them
    const twice = checkRegistry({ ...REPO, paint: `${REPO.paint}\n.s-f{fill:var(--qh-ink)}`, palette: `${REPO.palette}\n:root{--qh-ink:#000}` }, ARTS).at(-1)?.findings ?? [];
    expect(twice.map((finding) => finding.rule)).toEqual(["clash", "clash"]);
  });

  it("a registered drawing checked on its own finds its entry by the file name", () => {
    const report = checkMascot({ svg: STICHY.svg, file: "stichy.svg" }, REPO);
    expect(report.id).toBe("stichy");
    expect(report.findings).toEqual([]);
    expect(report.size).toEqual({ elements: 120, characters: STICHY.svg.replace(/\n/g, "").length });
  });
});

describe("Stichy as a new mascot (the worked example of MASCOT-FORMAT.md)", () => {
  it("passes with his drawing, paint, palette and entry with the bear's words", () => {
    const report = checkMascot({ ...STICHY, entry }, WITHOUT_STICHY);
    expect(report.findings).toEqual([]);
    expect(report.id).toBe("stichy");
  });

  it("an id that is registered is checked as a change of that mascot, with a warning", () => {
    const { findings } = checkMascot({ svg: STICHY.svg, file: "stichy.svg", entry: entryWith({ words: undefined }) }, REPO);
    expect(findings.map((finding) => `${finding.severity} ${finding.rule}`)).toEqual(["warning entry"]);
  });

  it("without an entry the entry rules are skipped with a warning", () => {
    const { findings, id } = checkMascot({ ...STICHY, file: "bear.svg" }, WITHOUT_STICHY);
    expect(id).toBeNull();
    expect(findings.map((finding) => `${finding.severity} ${finding.rule}`)).toEqual(["warning entry"]);
  });
});

/** One fixture per rule: Stichy as a new mascot, changed so that exactly that rule fails. */
const BROKEN: readonly (readonly [RuleId, string, MascotInput])[] = [
  ["markup", "a text node", { ...STICHY, entry, svg: STICHY.svg.replace("</svg>", "hello</svg>") }],
  ["markup", "a <script>", { ...STICHY, entry, svg: STICHY.svg.replace("</svg>", "<script></script></svg>") }],
  ["root", "another viewBox", { ...STICHY, entry, svg: STICHY.svg.replace('viewBox="0 0 200 240"', 'viewBox="0 0 100 100"') }],
  ["colour", "a fill attribute", { ...STICHY, entry, svg: STICHY.svg.replace('<path class="s-f"', '<path class="s-f" fill="#c98b55"') }],
  ["colour", "a hex colour in another attribute", { ...STICHY, entry, svg: STICHY.svg.replace('<path class="s-f"', '<path class="s-f" opacity="#fff"') }],
  ["style", "an opacity in style", { ...STICHY, entry, svg: STICHY.svg.replace("transform-origin:76px 204px", "transform-origin:76px 204px;opacity:.5") }],
  ["part", "the bow tie missing", { ...STICHY, entry, svg: STICHY.svg.replace('class="ch-beard"', 'class="ch-bowtie"') }],
  ["place", "a hat tip outside the head", { ...STICHY, entry, svg: STICHY.svg.replace("</svg>", '<g class="ch-hat-tip" style="transform-origin:0px 0px"><circle class="s-f" r="2"/></g></svg>') }],
  ["spark", "four sparks", { ...STICHY, entry, svg: STICHY.svg.replace('class="ch-fx-spark"', 'class="s-x"') }],
  ["spark", "a spark before the flash", { ...STICHY, entry, svg: STICHY.svg.replace(/(<path class="ch-fx-flash[^>]*\/>)\n(<g class="ch-fx-spark".*?<\/g>)/, "$2\n$1") }],
  ["pivot", "a leg without its pivot", { ...STICHY, entry, svg: STICHY.svg.replace('<g class="ch-leg-l" style="transform-origin:76px 204px">', '<g class="ch-leg-l">') }],
  ["optional", "parts: turn without a .ch-turn", { ...STICHY, entry: entryWith({ parts: ["turn"] }) }],
  ["path", "an arc flag of 2", { ...STICHY, entry, svg: STICHY.svg.replace("A6.4 6.4 0 0 1 87 189.4", "A6.4 6.4 0 2 1 87 189.4") }],
  ["size", "too many elements", { ...STICHY, entry, svg: STICHY.svg.replace("</svg>", `${"<g/>".repeat(60)}</svg>`) }],
  ["class", "a class nobody defines", { ...STICHY, entry, svg: STICHY.svg.replace('<path class="s-f"', '<path class="s-fur"') }],
  ["token", "a token nobody defines", { ...STICHY, entry, paint: STICHY.paint.replace(".s-n{fill:var(--qh-bear-nose)}", ".s-n{fill:var(--qh-nose)}") }],
  ["token", "a literal colour in the paint", { ...STICHY, entry, paint: `${STICHY.paint}\n.s-q{fill:#fff}` }],
  ["sheet", "a url() in the paint", { ...STICHY, entry, paint: STICHY.paint.replace(".s-n{fill:var(--qh-bear-nose)}", ".s-n{fill:var(--qh-bear-nose);mask:url(https://e.test/m.svg#m)}") }],
  ["sheet", "a url() as a palette value", { ...STICHY, entry, palette: STICHY.palette.replace("--qh-bear-nose: #4a2a17", "--qh-bear-nose: url(https://e.test/p.svg#g)") }],
  ["clash", "another mascot's class", { ...STICHY, entry, paint: `${STICHY.paint}\n.c-ink{fill:var(--qh-bear)}` }],
  ["clash", "another mascot's token", { ...STICHY, entry, palette: STICHY.palette.replace("--qh-bear:", "--qh-ink: #000;\n    --qh-bear:") }],
  ["entry", "the wizard's name", { ...STICHY, entry: entryWith({ name: "quizmage" }) }],
  ["entry", "a file named otherwise", { ...STICHY, entry, file: "teddy.svg" }],
  ["entry", "a cup on a part the art lacks", { ...STICHY, entry: entryWith({ cup: { selector: ".ch-horn", dx: 0 } }) }],
  ["words", "a new family without words", { ...STICHY, entry: entryWith({ words: undefined }) }],
  ["words", "words without {{b}}", { ...STICHY, entry: entryWith({ words: { en: "throw hearts", bg: "замеря {{b}}" } }) }],
];

describe("every rule has a fixture that breaks it", () => {
  it("covers every rule", () => {
    expect(new Set(BROKEN.map(([rule]) => rule))).toEqual(new Set(Object.keys(RULES)));
  });

  it.each(BROKEN)("%s: %s", (rule, _, input) => {
    const found = errors(input);
    expect(found.length, found.join("\n")).toBeGreaterThan(0);
    expect(found.filter((line) => !line.startsWith(`${rule}: `)), found.join("\n")).toEqual([]);
  });
});

describe("the entry's rules", () => {
  it.each([
    ["an id with capitals", { id: "Teddy" }],
    ["an id with an underscore", { id: "teddy_bear" }],
    ["a name with a dot", { name: "Mr. Bear" }],
    ["a name too long", { name: "Stichy the Great" }],
    ["an unknown key", { colour: "brown" }],
    ["grumpy false", { grumpy: false }],
    ["an unknown part", { parts: ["wings"] }],
    ["a shot without nose", { shot: { selector: ".ch-horn" } }],
    ["a root property of its own", { root: { "--size": "2px" } }],
    ["a root value without px", { root: { "--fx-ox": "26" } }],
  ])("refuses %s", (_, changes) => {
    expect(errors({ ...STICHY, entry: entryWith(changes) }).filter((line) => line.startsWith("entry: "))).not.toEqual([]);
  });

  it("refuses an entry that is not an object", () => {
    expect(errors({ ...STICHY, entry: ["stichy"] })).toEqual([expect.stringContaining("entry: the entry must be an object")]);
  });
});

describe("parseEntry", () => {
  it("reads the object literal of mascots.ts, JSON and an export", () => {
    expect(entry).toMatchObject({ id: "stichy", cup: { selector: ".ch-head", dx: 0 }, root: { "--fx-ox": "26px" } });
    expect(parseEntry('{"id":"a","family":"b","name":"C"}')).toEqual({ id: "a", family: "b", name: "C" });
    expect(parseEntry('// Teddy\nexport default { id: "a", family: "b", name: "C", parts: ["horn",], } satisfies Mascot;')).toEqual({ id: "a", family: "b", name: "C", parts: ["horn"] });
    expect(parseEntry('export const teddy: Mascot = { id: "a" } as const;')).toEqual({ id: "a" });
  });

  it("leaves the text inside strings as written (a colon or a brace in the words)", () => {
    expect(parseEntry('{ id: "a", words: { en: "zaps {{b}}, then: boom", bg: "x, }" }, }')).toEqual({ id: "a", words: { en: "zaps {{b}}, then: boom", bg: "x, }" } });
  });

  it("throws on single quotes", () => {
    expect(() => parseEntry("{ id: 'a' }")).toThrow(SyntaxError);
  });
});

describe("the drawing as a tree", () => {
  it("finds parts by the registry's selectors", () => {
    const root = parseArt(ARTS["unicorn.svg"]?.replace(/\n/g, "") ?? "");
    expect(queryAll(root, ".ch-head > .ch-horn")).toHaveLength(1);
    expect(queryAll(root, ".ch-fx-spark .ch-horn")).toHaveLength(1);
    expect(queryAll(root, ".ch-horn")).toHaveLength(2);
    for (const selector of ["#horn", "g", ".ch-head >", "> .ch-horn", ".ch-head > > .ch-horn", "[class]"]) expect(queryAll(root, selector), selector).toBeNull();
  });
});

describe("formatReports", () => {
  it("writes one line per mascot and one per finding", () => {
    const lines = formatReports([checkMascot({ ...STICHY, entry: entryWith({ name: "quizmage" }) }, WITHOUT_STICHY)]);
    expect(lines[0]).toMatch(/^FAIL stichy \(120 elements, \d+ characters\)$/);
    expect(lines.slice(1)).toEqual([expect.stringMatching(/^ {5}error \[entry\] name "quizmage" is already wizard's/)]);
  });
});
