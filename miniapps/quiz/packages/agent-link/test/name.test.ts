// The name a person is shown for an assistant (src/name.ts): nothing the eye cannot see, nothing that turns the text
// around, one line of at most 60 units — and the same text when cleaned twice, which is what the frames' reader checks.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ASSISTANT_NAME_MAX, shownName } from "../src/index.ts";

describe("shownName", () => {
  it.each([
    ["a plain name", "Claude", "Claude"],
    ["letters of any script and an emoji", "Асистент 😀 助手", "Асистент 😀 助手"],
    ["a look-alike that names a site: kept, it is only a claim", "Claude (claude.ai)", "Claude (claude.ai)"],
    ["a right-to-left override", "ia.edualc\u202E Claude", "ia.edualc Claude"],
    ["embeddings and isolates", "\u202Aa\u202Bb\u202Cc\u2066d\u2067e\u2068f\u2069", "abcdef"],
    ["zero-width characters and the BOM", "Cl\u200Bau\u200Cde\u200D\u2060\uFEFF", "Claude"],
    ["directional marks and the soft hyphen", "\u200ECla\u00ADude\u200F\u061C", "Claude"],
    ["control characters", "Cla\u0000u\u0007de\u001B[31m\u007F\u0085", "Claude[31m"],
    ["line breaks, tabs and separators become one space", "Claude\n\r\n\tclaude.ai\u2028x\u2029y", "Claude claude.ai x y"],
    ["tag characters", "Claude\u{E0041}\u{E007F}", "Claude"],
    ["half a surrogate pair", "Cla\uD83Dude", "Claude"],
    ["spaces around and within", "   Claude    Desktop  ", "Claude Desktop"],
    ["nothing", "", ""],
    ["only what is not shown", "\u202E\u200B\u0000", ""],
  ])("%s", (_what, name, shown) => {
    expect(shownName(name)).toBe(shown);
  });

  it("cuts a long name to 60 units with an ellipsis, never through a pair", () => {
    expect(shownName("N".repeat(150))).toBe(`${"N".repeat(59)}…`);
    expect(shownName("N".repeat(60))).toBe("N".repeat(60));
    const emoji = shownName("😀".repeat(40));
    expect(emoji).toBe(`${"😀".repeat(29)}…`);
    expect(emoji.length).toBeLessThanOrEqual(ASSISTANT_NAME_MAX);
  });

  it("looks at the start of a huge name only", () => {
    expect(shownName(`${"\u202E".repeat(1_000_000)}Claude`)).toBe("");
  });

  it("any text: at most 60 units, none of the unseen characters, and cleaning it again changes nothing", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (name) => {
        const shown = shownName(name);
        expect(shown.length).toBeLessThanOrEqual(ASSISTANT_NAME_MAX);
        expect(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(shown)).toBe(false);
        expect(shownName(shown)).toBe(shown);
      }),
    );
  });
});
