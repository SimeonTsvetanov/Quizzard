// @vitest-environment jsdom
// "Try a new mascot" of the /mascots playground (brief M-01, miniapps/quiz/packages/miniapp/src/play/mascots/): it
// shows only what the mascot validator passes, with the repo's own stylesheets as the base (as `pnpm mascot:check`).
// Here and not with the playground's other tests: Vitest leaves the page's `?raw` stylesheets empty.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HEROES } from "../miniapps/quiz/packages/player/src/heroes/catalogue.ts";
import { MASCOTS } from "../miniapps/quiz/packages/player/src/mascots.ts";
import { checkTry, declarations, paletteTokens, parseFinding, rootOf } from "../miniapps/quiz/packages/miniapp/src/play/mascots/try-check.ts";
import { bg } from "../miniapps/quiz/packages/player/src/heroes/words/bg.ts";
import { de } from "../miniapps/quiz/packages/player/src/heroes/words/de.ts";
import { en } from "../miniapps/quiz/packages/player/src/heroes/words/en.ts";

/** A heroes stylesheet as text (as `pnpm mascot:check` reads it; a path, as jsdom's URL is no file URL for node:fs). */
const sheet = (name: string): string => readFileSync(join(import.meta.dirname, `../miniapps/quiz/packages/player/src/heroes/styles/${name}.css`), "utf8");

describe("try a new mascot", () => {
  const base = { mascots: MASCOTS, words: { en: en.magic, bg: bg.magic, de: de.magic }, paint: sheet("paint"), palette: sheet("palette"), rig: sheet("rig") };
  const stichy = MASCOTS.find((mascot) => mascot.id === "stichy");

  it("shows a registered drawing with its entry (checked as a change of it: a warning)", () => {
    const result = checkTry({ svg: HEROES.stichy.art, entry: JSON.stringify(stichy), paint: "", palette: "" }, base);
    expect(result.findings.filter((finding) => finding.severity === "error")).toEqual([]);
    expect(result.findings.map((finding) => finding.rule)).toContain("entry");
    expect(result.svg).toBe(HEROES.stichy.art.replace(/\r?\n/g, ""));
    expect(rootOf(result.entry)).toContainEqual(["--fx-ox", "26px"]);
  });

  it("shows nothing for an empty, a broken or an unsafe drawing, nor for an entry that does not read", () => {
    expect(checkTry({ svg: " ", entry: "", paint: "", palette: "" }, base)).toMatchObject({ svg: null, findings: [{ rule: "markup", severity: "error" }] });
    const broken = checkTry({ svg: '<svg class="ch" viewBox="0 0 200 240"><g></svg>', entry: "", paint: "", palette: "" }, base);
    expect(broken.svg).toBeNull();
    expect(broken.findings.find((finding) => finding.severity === "error")?.message).toMatch(/closes nothing open/);
    const unsafe = checkTry({ svg: '<svg class="ch" viewBox="0 0 200 240"><script>alert(1)</script></svg>', entry: "", paint: "", palette: "" }, base);
    expect(unsafe.svg).toBeNull();
    const entry = checkTry({ svg: HEROES.stichy.art, entry: "{ id: ", paint: "", palette: "" }, base);
    expect(entry.svg).toBeNull();
    expect(entry.findings[0]?.message).toMatch(/does not read/);
  });

  it("parses with DOMParser as a second gate: XML that is not one SVG is an error", () => {
    expect(parseFinding('<svg class="ch" style="transform-origin:1px 2px"/>')).toBeNull();
    expect(parseFinding("<g/>")?.message).toMatch(/not <svg>/);
    expect(parseFinding("<svg><g></svg>")?.message).toMatch(/not well-formed XML/);
  });

  it("reads only plain paint declarations: nothing that loads or runs", () => {
    expect(declarations("fill:var(--qh-bear); stroke-width:3;opacity:.7")).toEqual([["fill", "var(--qh-bear)"], ["stroke-width", "3"], ["opacity", ".7"]]);
    expect(declarations("fill:url(https://x.test/a.svg);background:{};stroke:expression(1);fill:a<b")).toEqual([]);
    expect(declarations("fill:\\75 rl(https://x.test/p.svg#g);mask-image:image-set(\"https://x.test/m.png\" 1x);filter:blur(1px);fill:red")).toEqual([]);
    expect(declarations("fill:var(--c-hat);stroke-dasharray:3 4.5;stroke:none")).toEqual([["fill", "var(--c-hat)"], ["stroke-dasharray", "3 4.5"], ["stroke", "none"]]);
    expect(rootOf({ root: { "--fx-ox": "1px", "--ch-wave-y": "url(x)", color: "red", "--n": "3px", "--m": 3 } })).toEqual([["--fx-ox", "1px"]]);
    expect(rootOf(null)).toEqual([]);
  });

  it("sets only hex palette tokens named --qh-…", () => {
    expect(paletteTokens(":root{--qh-a:#123456;--qh-b: url(https://x.test/p.svg#g);--c: #fff;--qh-d:red}")).toEqual([["--qh-a", "#123456"]]);
  });

  it("draws nothing that could load: url() through a token, an escape, image-set or an imported drawing's id", () => {
    const svg = HEROES.stichy.art;
    const entry = JSON.stringify({ ...stichy, id: "teddy", name: "Teddy" });
    const tries = [
      { svg, entry, paint: ".s-q{fill:var(--qh-q)}", palette: ":root{--qh-q: url(https://x.test/p.svg#g)}" },
      { svg, entry, paint: ".s-q{fill:\\75 rl(https://x.test/p.svg#g)}", palette: "" },
      { svg, entry, paint: '.s-q{mask-image:image-set("https://x.test/m.png" 1x)}', palette: "" },
      { svg: svg.replace('<path class="s-f"', '<path class="s-f" fill="url(https://x.test/p.svg#g)"'), entry: JSON.stringify({ ...stichy, id: "duck", name: "Teddy" }), paint: "", palette: "" },
    ];
    for (const input of tries) expect(checkTry(input, base).svg, JSON.stringify(input).slice(-160)).toBeNull();
  });

  it("never throws, and draws only what has no error (fast-check)", () => {
    const art = HEROES.stichy.art;
    const svg = fc.oneof(fc.string(), fc.tuple(fc.nat({ max: art.length }), fc.string({ maxLength: 30 })).map(([at, put]) => `${art.slice(0, at)}${put}${art.slice(at)}`));
    fc.assert(fc.property(svg, fc.string({ maxLength: 40 }), fc.string({ maxLength: 40 }), fc.string({ maxLength: 40 }), (drawing, entry, paint, palette) => {
      const result = checkTry({ svg: drawing, entry, paint, palette }, base);
      if (result.svg !== null) expect(result.findings.some((finding) => finding.severity === "error")).toBe(false);
    }), { numRuns: 200 });
  });
});
