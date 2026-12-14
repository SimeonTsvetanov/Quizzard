// The optional rig part `tail` in the mascot validator (MASCOT-FORMAT.md §2, §6; MonkY, DECISIONS 2026-12-14): one
// `.ch-tail`, a direct child of `.ch-all` before the legs and the body, holding no rig part but the glow, with its own
// pivot, exactly when the entry declares parts: ["tail"].
import { describe, expect, it } from "vitest";
import { checkMascot, parseEntry, type MascotBase, type MascotInput } from "../../src/heroes/check/index.ts";
import { mascotOf } from "../../src/mascots.ts";
import { ARTS, REPO, STICHY, STICHY_ENTRY, WITHOUT_STICHY } from "./check-fixtures.ts";

const MONKEY_SVG = ARTS["monkey.svg"] ?? "";
const TAIL = '<g class="ch-tail" style="transform-origin:68px 204px">';
/** A small tail that needs nothing but Stichy's fur. */
const LITTLE_TAIL = '<g class="ch-tail" style="transform-origin:60px 200px"><circle class="s-f" cx="50" cy="200" r="6"/></g>';

/** MonkY's drawing by lines, and the lines of his tail (its opening tag up to its own closing `</g>` line). */
const LINES = MONKEY_SVG.split("\n");
const TAIL_START = LINES.findIndex((line) => line.startsWith(TAIL));
const TAIL_END = LINES.indexOf("</g>", TAIL_START);
const TAIL_BLOCK = LINES.slice(TAIL_START, TAIL_END + 1).join("\n");
const WITHOUT_TAIL = MONKEY_SVG.replace(`${TAIL_BLOCK}\n`, "");
const HEAD = '<g class="ch-head" style="transform-origin:88px 165px">';
const ARM_R = '<g class="ch-arm-r" style="transform-origin:114px 172px">';

/** MonkY without his tail, with the tail's lines put before (`"before"`) or after a line of the drawing. */
const monkeyTailAt = (line: string, side: "before" | "after"): string =>
  WITHOUT_TAIL.replace(line, () => (side === "before" ? `${TAIL_BLOCK}\n${line}` : `${line}\n${TAIL_BLOCK}`));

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

  describe("its place: a direct child of .ch-all, behind the body, holding nothing of the rig but the glow", () => {
    it("the fixtures cut MonkY's tail where the drawing has it: first in .ch-all, before the legs", () => {
      expect(TAIL_START).toBe(3);
      expect(TAIL_BLOCK.split("\n").at(-1)).toBe("</g>");
      expect(LINES[TAIL_END + 1]).toMatch(/^<g class="ch-leg-l"/);
      expect(monkeyTailAt(LINES[TAIL_END + 1] ?? "", "before")).toBe(MONKEY_SVG);
    });

    it("(a) a tail that wraps the legs and the body is an error: the cast would swing them 100° and scale them 1.5×", () => {
      const lines = [...LINES];
      lines.splice(TAIL_END, 1);
      const svg = lines.join("\n").replace(HEAD, () => `</g>\n${HEAD}`);
      expect(errors({ svg, file: "monkey.svg" }, REPO)).toEqual([
        expect.stringMatching(/^optional: \.ch-tail holds \.ch-leg-l, \.ch-leg-r, \.ch-body: .*move the rest out$/),
      ]);
    });

    it("(b) a tail inside .ch-head is an error: it must be a direct child of .ch-all", () => {
      expect(errors({ svg: monkeyTailAt(HEAD, "after"), file: "monkey.svg" }, REPO)).toEqual([
        expect.stringMatching(/^optional: \.ch-tail sits inside \.ch-head: make it a direct child of \.ch-all/),
      ]);
    });

    it("(c) a tail inside .ch-arm-r is an error: it must be a direct child of .ch-all", () => {
      expect(errors({ svg: monkeyTailAt(ARM_R, "after"), file: "monkey.svg" }, REPO)).toEqual([
        expect.stringMatching(/^optional: \.ch-tail sits inside \.ch-arm-r: make it a direct child of \.ch-all/),
      ]);
    });

    it("a tail in a plain <g> inside .ch-all is an error too: nothing but .ch-all may hold it", () => {
      const svg = MONKEY_SVG.replace(TAIL_BLOCK, () => `<g>\n${TAIL_BLOCK}\n</g>`);
      expect(errors({ svg, file: "monkey.svg" }, REPO)).toEqual([expect.stringMatching(/^optional: \.ch-tail sits inside a plain <g>: make it a direct child of \.ch-all/)]);
    });

    it("(d) a tail after the body is an error: it is drawn behind the body, so it comes before .ch-leg-l and .ch-body", () => {
      expect(errors({ svg: monkeyTailAt(HEAD, "before"), file: "monkey.svg" }, REPO)).toEqual([
        expect.stringMatching(/^optional: \.ch-tail comes after \.ch-leg-l and \.ch-body: put it before \.ch-leg-l and \.ch-body in \.ch-all/),
      ]);
    });

    it("a tail between the legs and the body is an error: the body is drawn over it, the left leg is not", () => {
      expect(errors({ svg: monkeyTailAt('<g class="ch-body" style="transform-origin:88px 210px">', "before"), file: "monkey.svg" }, REPO)).toEqual([
        expect.stringMatching(/^optional: \.ch-tail comes after \.ch-leg-l: put it before/),
      ]);
    });

    it("the glow is the one rig part the tail may hold (MonkY's banana); any other is an error", () => {
      expect(TAIL_BLOCK).toContain('class="ch-fx-glow"');
      const beard = LINES.find((line) => line.startsWith('<g class="ch-beard"')) ?? "";
      const lines = LINES.filter((line) => line !== beard);
      lines.splice(TAIL_END, 0, beard);
      expect(errors({ svg: lines.join("\n"), file: "monkey.svg" }, REPO)).toEqual([expect.stringMatching(/^optional: \.ch-tail holds \.ch-beard: /)]);
    });
  });
});
