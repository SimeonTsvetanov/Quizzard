// The optional rig part `tail` in the mascot validator (MASCOT-FORMAT.md §2, §6; MonkY, DECISIONS 2026-12-14): a
// `.ch-tail` inside `.ch-all`, once, with its own pivot, exactly when the entry declares parts: ["tail"].
import { describe, expect, it } from "vitest";
import { checkMascot, parseEntry, type MascotBase, type MascotInput } from "../../src/heroes/check/index.ts";
import { mascotOf } from "../../src/mascots.ts";
import { ARTS, REPO, STICHY, STICHY_ENTRY, WITHOUT_STICHY } from "./check-fixtures.ts";

const MONKEY_SVG = ARTS["monkey.svg"] ?? "";
const TAIL = '<g class="ch-tail" style="transform-origin:68px 204px">';
/** A small tail that needs nothing but Stichy's fur. */
const LITTLE_TAIL = '<g class="ch-tail" style="transform-origin:60px 200px"><circle class="s-f" cx="50" cy="200" r="6"/></g>';

/** MonkY's registered entry with some keys changed (or dropped: `undefined`). */
const monkeyWith = (changes: Record<string, unknown>): unknown => JSON.parse(JSON.stringify({ ...mascotOf("monkey"), ...changes }));
const stichyWith = (changes: Record<string, unknown>): unknown => JSON.parse(JSON.stringify({ ...(parseEntry(STICHY_ENTRY) as object), ...changes }));

/** The errors of a mascot as `rule: message`. */
const errors = (input: MascotInput, base: MascotBase): string[] =>
  checkMascot(input, base).findings.filter((finding) => finding.severity === "error").map((finding) => `${finding.rule}: ${finding.message}`);

describe("the optional part tail", () => {
  it("declared and present, inside .ch-all with its pivot: MonkY has no finding at all", () => {
    expect(MONKEY_SVG).toContain(TAIL);
    expect(checkMascot({ svg: MONKEY_SVG, file: "monkey.svg" }, REPO).findings).toEqual([]);
  });

  it("a tail the entry does not declare is an error of the rule optional", () => {
    expect(errors({ svg: MONKEY_SVG, file: "monkey.svg", entry: monkeyWith({ parts: undefined }) }, REPO)).toEqual([
      expect.stringMatching(/^optional: the art has \.ch-tail but the entry does not declare parts: \["tail"\]/),
    ]);
  });

  it("a declared tail the art lacks is an error of the rule optional", () => {
    expect(errors({ ...STICHY, entry: stichyWith({ parts: ["tail"] }) }, WITHOUT_STICHY)).toEqual([
      expect.stringMatching(/^optional: the entry declares parts: \["tail"\] but the art has no \.ch-tail/),
    ]);
  });

  it("a tail without its transform-origin is an error of the rule pivot", () => {
    expect(errors({ svg: MONKEY_SVG.replace(TAIL, '<g class="ch-tail">'), file: "monkey.svg" }, REPO)).toEqual([expect.stringMatching(/^pivot: \.ch-tail has no style="transform-origin/)]);
  });

  it("a second tail is an error: the rig needs it once", () => {
    const svg = STICHY.svg.replace('style="transform-origin:88px 228px">', `style="transform-origin:88px 228px">${LITTLE_TAIL}${LITTLE_TAIL}`);
    expect(errors({ ...STICHY, svg, entry: stichyWith({ parts: ["tail"] }) }, WITHOUT_STICHY)).toEqual([expect.stringMatching(/^optional: \.ch-tail appears 2 times/)]);
  });

  it("a tail outside .ch-all is an error: the body would leave it behind", () => {
    const svg = STICHY.svg.replace("</svg>", `${LITTLE_TAIL}</svg>`);
    expect(errors({ ...STICHY, svg, entry: stichyWith({ parts: ["tail"] }) }, WITHOUT_STICHY)).toEqual([expect.stringMatching(/^optional: \.ch-tail must sit inside \.ch-all/)]);
  });

  it("a small tail drawn into Stichy and declared passes", () => {
    const svg = STICHY.svg.replace('style="transform-origin:88px 228px">', `style="transform-origin:88px 228px">${LITTLE_TAIL}`);
    expect(errors({ ...STICHY, svg, entry: stichyWith({ parts: ["tail"] }) }, WITHOUT_STICHY)).toEqual([]);
  });
});
