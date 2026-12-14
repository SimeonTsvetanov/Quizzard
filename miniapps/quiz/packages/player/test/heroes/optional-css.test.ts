// The optional rig parts' CSS (MASCOTS.md "A new rig part", step 3): every part of the validator's OPTIONAL_PARTS
// moves in "cast" by a rule of paint.css's shared block, and every animation those parts' rules name has its
// @keyframes. Deleting the tail's cast rule (or renaming its keyframes) fails here, not only on the big screen.
import { readFileSync } from "node:fs";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { OPTIONAL_PARTS } from "../../src/heroes/check/rig.ts";

const PAINT = postcss.parse(readFileSync(new URL("../../src/heroes/styles/paint.css", import.meta.url), "utf8"));
const CLASSES = Object.values(OPTIONAL_PARTS).map((part) => part.className);

/** The words of an `animation` shorthand that are not its name (timing, iteration, direction, fill, play state). */
const KEYWORDS = new Set(["ease", "ease-in", "ease-out", "ease-in-out", "linear", "step-start", "step-end", "infinite", "normal", "reverse", "alternate", "alternate-reverse", "none", "forwards", "backwards", "both", "running", "paused"]);

/** Every rule of paint.css whose selector ends with an optional part's class, with its selectors and animation names. */
const PART_RULES = (() => {
  const rules: { selectors: string[]; animations: string[] }[] = [];
  PAINT.walkRules((rule) => {
    if (!rule.selectors.some((selector) => CLASSES.some((name) => selector.endsWith(`.${name}`)))) return;
    const animations: string[] = [];
    rule.walkDecls(/^animation(-name)?$/, (decl) => {
      animations.push(...decl.value.split(/[\s,]+/).filter((word) => /^-?[a-z_][\w-]*$/i.test(word) && !KEYWORDS.has(word)));
    });
    rules.push({ selectors: rule.selectors, animations });
  });
  return rules;
})();

const KEYFRAMES = (() => {
  const names = new Set<string>();
  PAINT.walkAtRules("keyframes", (rule) => {
    names.add(rule.params.trim());
  });
  return names;
})();

describe("the optional parts' CSS in paint.css", () => {
  it("knows the three parts of the validator", () => {
    expect(CLASSES).toEqual(["ch-turn", "ch-horn", "ch-tail"]);
  });

  it.each(CLASSES)("has a [data-anim=cast] .%s rule that names an animation", (name) => {
    const cast = PART_RULES.filter((rule) => rule.selectors.includes(`[data-anim=cast] .${name}`));
    expect(cast, `[data-anim=cast] .${name}`).toHaveLength(1);
    expect(cast[0]?.animations.length, `[data-anim=cast] .${name} animation`).toBeGreaterThan(0);
  });

  it("has the @keyframes of every animation those rules name", () => {
    const named = new Set(PART_RULES.flatMap((rule) => rule.animations));
    expect([...named]).toEqual(expect.arrayContaining(["ch-cast-turn", "ch-cast-horn", "ch-cast-horn-fly", "ch-idle-tail", "ch-walk-tail", "ch-cheer-tail", "ch-cast-tail"]));
    for (const animation of named) expect(KEYFRAMES.has(animation), `@keyframes ${animation}`).toBe(true);
  });
});
