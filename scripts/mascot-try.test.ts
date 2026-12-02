// @vitest-environment jsdom
// "Try a new mascot" of the /mascots playground (brief M-01, miniapps/quiz/packages/miniapp/src/play/mascots/): it
// shows only what the mascot validator passes, with the repo's own stylesheets as the base (as `pnpm mascot:check`).
// Here and not with the playground's other tests: Vitest leaves the page's `?raw` stylesheets empty.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEROES } from "../miniapps/quiz/packages/player/src/heroes/catalogue.ts";
import { MASCOTS } from "../miniapps/quiz/packages/player/src/mascots.ts";
import { checkTry, declarations, parseFinding, rootOf } from "../miniapps/quiz/packages/miniapp/src/play/mascots/try-check.ts";
import { bg } from "../miniapps/quiz/packages/player/src/heroes/words/bg.ts";
import { en } from "../miniapps/quiz/packages/player/src/heroes/words/en.ts";

/** A heroes stylesheet as text (as `pnpm mascot:check` reads it; a path, as jsdom's URL is no file URL for node:fs). */
const sheet = (name: string): string => readFileSync(join(import.meta.dirname, `../miniapps/quiz/packages/player/src/heroes/styles/${name}.css`), "utf8");

describe("try a new mascot", () => {
  const base = { mascots: MASCOTS, words: { en: en.magic, bg: bg.magic }, paint: sheet("paint"), palette: sheet("palette"), rig: sheet("rig") };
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
    expect(rootOf({ root: { "--fx-ox": "1px", color: "red", "--n": 3 } })).toEqual([["--fx-ox", "1px"]]);
    expect(rootOf(null)).toEqual([]);
  });
});
