// Team names from a phone (ARCHITECTURE §4, SPEC B7): cleaned and cut as the player cuts a name, never empty (the host
// names such a team), and numbered when taken — the player's own numbering of a hero's name used twice.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { heroTeamName } from "../../player/src/game/team-names.ts";
import { HERO_IDS, mascotOf } from "../../player/src/mascots.ts";
import { NAME_MAX, UNITS_PER_CHARACTER, cleanName, fitsCharacters, fitsText, readPhoneUp, uniqueName } from "../src/index.ts";

describe("cleanName", () => {
  it("trims, cuts to NAME_MAX whole characters and trims what the cut left", () => {
    expect(cleanName("  Lions ")).toBe("Lions");
    expect(cleanName("x".repeat(NAME_MAX + 3))).toBe("x".repeat(NAME_MAX));
    expect(cleanName(`${"x".repeat(NAME_MAX - 1)} y`)).toBe("x".repeat(NAME_MAX - 1));
    expect(cleanName("👨‍👩‍👧".repeat(NAME_MAX + 1))).toBe("👨‍👩‍👧".repeat(NAME_MAX));
  });

  it("is null for a name of nothing but spaces, so the host gives its default", () => {
    expect(cleanName("")).toBeNull();
    expect(cleanName(" \t\n ")).toBeNull();
  });

  it("any text gives a trimmed name within NAME_MAX, or null", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 60 }), (typed) => {
        const name = cleanName(typed);
        if (name === null) return;
        expect(name).toBe(name.trim());
        expect(name).not.toBe("");
        expect(fitsCharacters(name, NAME_MAX)).toBe(true);
        expect(fitsText(name, NAME_MAX)).toBe(true);
        expect(readPhoneUp({ t: "join", name, hero: "h" })).not.toBeNull();
      }),
    );
  });

  it("cuts a name of characters with many marks to the units a name may have, so the reader takes it", () => {
    // Property: whatever the marks, the cleaned name passes the frame reader (code review, 2026-12-15: "Zalgo" names).
    const marked = fc.array(fc.tuple(fc.constantFrom("a", "Z", "ж"), fc.array(fc.constantFrom("\u0301", "\u0336", "\u0489"), { maxLength: 60 })), { maxLength: 60 });
    fc.assert(
      fc.property(marked, (parts) => {
        const name = cleanName(parts.map(([base, marks]) => base + marks.join("")).join(""));
        if (name !== null) expect(readPhoneUp({ t: "join", name, hero: "h" })).not.toBeNull();
      }),
    );
  });
});

describe("the units of a name (Zalgo)", () => {
  const accented = "e\u0301".repeat(NAME_MAX);
  const zalgo = `Z${"\u0336".repeat(1_300)}`;

  it("a name of 40 characters with one combining mark each passes as it is", () => {
    expect(cleanName(accented)).toBe(accented);
    expect(readPhoneUp({ t: "join", name: accented, hero: "h" })).toEqual({ t: "join", name: accented, hero: "h" });
  });

  it("one letter with 1,300 marks is refused by the reader and cut away by cleanName", () => {
    expect(fitsCharacters(zalgo, NAME_MAX)).toBe(true);
    expect(fitsText(zalgo, NAME_MAX)).toBe(false);
    expect(readPhoneUp({ t: "join", name: zalgo, hero: "h" })).toBeNull();
    expect(cleanName(zalgo)).toBeNull();
    expect(cleanName(`Lions ${zalgo}`)).toBe("Lions");
    const family = "👨‍👩‍👧".repeat(NAME_MAX);
    expect(family).toHaveLength(NAME_MAX * UNITS_PER_CHARACTER);
    expect(readPhoneUp({ t: "join", name: uniqueName(family, [family]), hero: "h" })).not.toBeNull();
  });
});

describe("uniqueName", () => {
  it("keeps a free name and numbers a taken one from 2, skipping numbers taken too", () => {
    expect(uniqueName("Lions", ["Tigers"])).toBe("Lions");
    expect(uniqueName("Lions", ["Lions"])).toBe("Lions (2)");
    expect(uniqueName("Lions", ["Lions", "Lions (2)", "Lions (3)"])).toBe("Lions (4)");
    expect(uniqueName("Lions", ["lions"])).toBe("Lions");
  });

  it("cuts a long name so the number still fits NAME_MAX", () => {
    const long = "x".repeat(NAME_MAX);
    expect(uniqueName(long, [long])).toBe(`${"x".repeat(NAME_MAX - 4)} (2)`);
  });

  it("numbers a name as the player numbers a hero's name used twice", () => {
    for (const hero of HERO_IDS) {
      const base = mascotOf(hero).name;
      for (const taken of [[], [base], [base, `${base} (2)`], [base, `${base} (3)`]]) expect(uniqueName(base, taken)).toBe(heroTeamName(hero, taken));
    }
  });

  it("never gives a name that is taken, nor one longer than NAME_MAX", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: NAME_MAX }), fc.array(fc.string({ maxLength: NAME_MAX }), { maxLength: 12 }), (name, others) => {
        const taken = [name, ...others, `${name} (2)`];
        const unique = uniqueName(name, taken);
        expect(taken).not.toContain(unique);
        expect(fitsCharacters(unique, NAME_MAX)).toBe(true);
      }),
    );
  });
});
