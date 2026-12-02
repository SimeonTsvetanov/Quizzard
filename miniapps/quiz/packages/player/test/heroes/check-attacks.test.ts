// The mascot validator against hostile input (review of 0.45.0): every way a pasted mascot could load or run
// something — markup, attributes, paint, palette, the imported drawings' exception — is an error, and the readers
// never throw anything but their own errors on any text (fast-check).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkMascot, hasErrors, parseEntry, type MascotInput } from "../../src/heroes/check/index.ts";
import { parseArt } from "../../src/heroes/check/tree.ts";
import { REPO, STICHY, STICHY_ENTRY, WITHOUT_STICHY } from "./check-fixtures.ts";

const entry = parseEntry(STICHY_ENTRY);
const withEntry = (changes: Record<string, unknown>): unknown => JSON.parse(JSON.stringify({ ...(entry as object), ...changes }));
const errorRules = (input: MascotInput): string[] => checkMascot(input, WITHOUT_STICHY).findings.filter((finding) => finding.severity === "error").map((finding) => finding.rule);
const intoArt = (from: string, to: string): MascotInput => ({ ...STICHY, entry, svg: STICHY.svg.replace(from, to) });
const FUR = '<path class="s-f"';

describe("hostile drawings are errors", () => {
  it.each([
    ["an on* attribute", intoArt(FUR, `${FUR} onload="alert(1)"`), "markup"],
    ["a <foreignObject>", intoArt("</svg>", "<foreignObject></foreignObject></svg>"), "markup"],
    ["a <script>", intoArt("</svg>", "<script></script></svg>"), "markup"],
    ["an href", intoArt(FUR, `${FUR} href="https://e.test/"`), "markup"],
    ["an xlink:href", intoArt(FUR, `${FUR} xlink:href="https://e.test/"`), "markup"],
    ["an entity", intoArt(FUR, `${FUR} d="&#117;rl("`), "markup"],
    ["a url() in an allowed attribute", intoArt(FUR, `${FUR} transform="url(https://e.test/t)"`), "colour"],
    ["an escape in an allowed attribute", intoArt(FUR, `${FUR} transform="\\75 rl(x)"`), "colour"],
  ])("%s", (_, input, rule) => {
    expect(errorRules(input)).toContain(rule);
  });

  it("a pasted entry with an imported drawing's id borrows no exception: its fill attributes are errors", () => {
    const pasted: MascotInput = { svg: STICHY.svg.replace(FUR, `${FUR} fill="url(https://evil.test/p.svg#g)"`), paint: STICHY.paint, palette: STICHY.palette, entry: withEntry({ id: "duck" }) };
    const colour = checkMascot(pasted, WITHOUT_STICHY).findings.filter((finding) => finding.rule === "colour");
    expect(colour.map((finding) => finding.severity)).toEqual(["error"]);
    const plain = checkMascot({ ...pasted, svg: STICHY.svg.replace(FUR, `${FUR} fill="#c98b55"`) }, WITHOUT_STICHY).findings.filter((finding) => finding.rule === "colour");
    expect(plain.map((finding) => finding.severity)).toEqual(["error"]);
  });

  it("the registered duck checked by its file keeps its colour warnings; the same drawing pasted has errors", () => {
    const duck = REPO.mascots.find((mascot) => mascot.id === "duck");
    expect(duck).toBeDefined();
    const svg = STICHY.svg.replace(FUR, `${FUR} fill="#c98b55"`);
    expect(hasErrors(checkMascot({ svg, file: "stichy.svg" }, REPO).findings)).toBe(true);
    expect(checkMascot({ svg, entry: duck }, REPO).findings.some((finding) => finding.rule === "colour" && finding.severity === "error")).toBe(true);
  });
});

describe("hostile paint and palette are errors", () => {
  const paint = (extra: string): MascotInput => ({ ...STICHY, entry, paint: `${STICHY.paint}\n${extra}` });
  const palette = (from: string, to: string): MascotInput => ({ ...STICHY, entry, palette: STICHY.palette.replace(from, to) });
  it.each([
    ["a url() in a paint rule", paint(".s-q{fill:var(--qh-bear);mask:url(https://e.test/m.svg#m)}")],
    ["a url() through an escape", paint(".s-q{fill:\\75 rl(https://e.test/p.svg#g)}")],
    ["an image-set()", paint('.s-q{mask-image:image-set("https://e.test/m.png" 1x)}')],
    ["a named colour", paint(".s-q{fill:red}")],
    ["a property outside the paint list", paint(".s-q{filter:blur(2px)}")],
    ["an @import", paint('@import "https://e.test/x.css";')],
    ["a selector that is not one class", paint("svg .s-f{fill:var(--qh-bear)}")],
    ["a url() as a token's value", palette("--qh-bear-nose: #4a2a17", "--qh-bear-nose: url(https://e.test/p.svg#g)")],
    ["a named colour as a token's value", palette("--qh-bear-nose: #4a2a17", "--qh-bear-nose: brown")],
    ["a token not named --qh-…", palette("--qh-bear-nose:", "--bear-nose:")],
    ["a palette line that is no token", palette("--qh-bear-nose: #4a2a17;", "--qh-bear-nose: #4a2a17; color: red;")],
    ["a palette outside :root", { ...STICHY, entry, palette: STICHY.palette.replace(":root", "body") }],
  ])("%s", (_, input) => {
    expect(errorRules(input)).toContain("sheet");
  });
});

describe("the readers on any text (fast-check)", () => {
  const art = STICHY.svg.replace(/\n/g, "");
  /** Stichy's drawing with a piece of text put in, cut out or both. */
  const mutated = fc.tuple(fc.nat({ max: art.length }), fc.nat({ max: 40 }), fc.string({ maxLength: 40 })).map(([at, cut, put]) => `${art.slice(0, at)}${put}${art.slice(at + cut)}`);

  it("parseArt returns a tree or throws its own error", () => {
    fc.assert(fc.property(fc.oneof(fc.string(), mutated), (svg) => {
      try {
        expect(parseArt(svg).tag).toBe("svg");
      } catch (problem) {
        expect(problem).toBeInstanceOf(Error);
        expect((problem as Error).message).toMatch(/^hero art: /);
      }
    }));
  });

  it("checkMascot never throws, and a drawing that reads is measured", () => {
    fc.assert(fc.property(fc.oneof(fc.string(), mutated), fc.string({ maxLength: 60 }), fc.string({ maxLength: 60 }), (svg, paint, palette) => {
      const report = checkMascot({ svg, paint, palette, entry }, WITHOUT_STICHY);
      if (report.size === null) expect(hasErrors(report.findings)).toBe(true);
    }), { numRuns: 300 });
  });

  it("parseEntry reads any JSON value back, and throws only SyntaxError on other text", () => {
    fc.assert(fc.property(fc.jsonValue(), (value) => {
      expect(parseEntry(JSON.stringify(value))).toEqual(JSON.parse(JSON.stringify(value)));
    }));
    fc.assert(fc.property(fc.string(), (text) => {
      try {
        parseEntry(text);
      } catch (problem) {
        expect(problem).toBeInstanceOf(SyntaxError);
      }
    }));
  });
});
