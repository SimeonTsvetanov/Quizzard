import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { FOLLOWERS, MAX_NAMES, MAX_NAME_LENGTH, expandFollowers, parseNames, repeatedNames, splitNames } from "../src/index.js";

describe("parseNames", () => {
  it("one name per line, trimmed, blank lines ignored, duplicates kept", () => {
    expect(parseNames("  Ana \n\nBoris\n   \nAna\r\nVesko")).toEqual({ ok: true, value: ["Ana", "Boris", "Ana", "Vesko"] });
  });
  it("NAMES_EMPTY for nothing but spaces", () => {
    expect(parseNames(" \n \n")).toMatchObject({ ok: false, error: { code: "NAMES_EMPTY" } });
  });
  it(`NAMES_TOO_MANY above ${String(MAX_NAMES)}`, () => {
    expect(parseNames(Array.from({ length: MAX_NAMES + 1 }, (_, i) => `N${String(i)}`).join("\n"))).toMatchObject({ ok: false, error: { code: "NAMES_TOO_MANY" } });
  });
  it("NAME_TOO_LONG above 100 characters", () => {
    expect(parseNames(`Ana\n${"x".repeat(101)}`)).toMatchObject({ ok: false, error: { code: "NAME_TOO_LONG" } });
  });
  it("never throws on any text (property)", () => {
    fc.assert(fc.property(fc.string({ maxLength: 2000 }), (s) => typeof parseNames(s).ok === "boolean"));
  });
  it("typed commas and semicolons separate names, as a pasted list does (audit F-17)", () => {
    expect(parseNames("Ana, Boris, Cveti")).toEqual({ ok: true, value: ["Ana", "Boris", "Cveti"] });
    expect(parseNames("Ana; Boris\nVesko,,  ,Dani,")).toEqual({ ok: true, value: ["Ana", "Boris", "Vesko", "Dani"] });
  });
  it("a cheat line still expands next to comma lists", () => {
    expect(parseNames("Ana, Boris\nthe followers")).toEqual({ ok: true, value: ["Ana", "Boris", ...FOLLOWERS] });
  });
});

describe("splitNames", () => {
  it("lists the names even when a limit is broken, so the count stays on screen (audit F-17)", () => {
    expect(splitNames(`Ana\n${"x".repeat(MAX_NAME_LENGTH + 1)}, Boris`)).toEqual(["Ana", "x".repeat(MAX_NAME_LENGTH + 1), "Boris"]);
  });
  it("is what parseNames returns whenever the list is valid; every name is trimmed, non-empty and free of separators (property)", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 500 }), (text) => {
        const names = splitNames(text);
        const parsed = parseNames(text);
        const clean = names.every((name) => name.length > 0 && name === name.trim() && !/[,;\r\n]/.test(name));
        return clean && (!parsed.ok || parsed.value.join("\n") === names.join("\n"));
      }),
    );
  });
});

describe("repeatedNames", () => {
  it("names each repeated name once, in its first spelling, ignoring case and inner spaces", () => {
    expect(repeatedNames(["Ana", "Boris", "ana", "Mitaka  G", "ANA", "mitaka g", "Vesko"])).toEqual(["Ana", "Mitaka  G"]);
  });
  it("is empty for a list without repeats", () => {
    expect(repeatedNames(["Ana", "Boris"])).toEqual([]);
  });
  it("returns names of the list, each once, and only when the list has fewer distinct names than entries (property)", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("Ana", "ana", "Boris", "Vesko", "Ива", "ИВА"), { maxLength: 30 }), (names) => {
        const repeated = repeatedNames(names);
        const distinct = new Set(names.map((name) => name.toLowerCase())).size;
        return repeated.every((name) => names.includes(name)) && new Set(repeated).size === repeated.length && (repeated.length === 0) === (distinct === names.length);
      }),
    );
  });
});

describe("the followers cheat (SPEC F6, AC5)", () => {
  it("has the 18 names (original order + Keti after Dinkata)", () => {
    expect(FOLLOWERS).toEqual(["Moni", "Iliyana", "George", "Viki", "Eli", "Asen", "Lubomir", "Ralica", "Venci", "Slavi", "Joni", "Apapa", "Mitaka G", "Tonkata", "Dinkata", "Keti", "Raiko", "Tancheto"]);
  });
  it.each(["the followers", "THE FOLLOWERS", "  The Followers  ", "tHe fOlLoWeRs"])("expands %j", (line) => {
    expect(parseNames(line)).toEqual({ ok: true, value: [...FOLLOWERS] });
  });
  it("expands in place among other names", () => {
    expect(expandFollowers("Ana\nthe followers\nBoris")).toBe(["Ana", ...FOLLOWERS, "Boris"].join("\n"));
  });
  it("two cheat lines → the friends twice", () => {
    expect(parseNames("the followers\nthe followers")).toMatchObject({ ok: true, value: [...FOLLOWERS, ...FOLLOWERS] });
  });
  it("only a whole line triggers it", () => {
    expect(parseNames("the followers club\nnot the followers")).toEqual({ ok: true, value: ["the followers club", "not the followers"] });
  });
  it("text without the cheat is returned unchanged (same string)", () => {
    const s = "Ana\n Boris ";
    expect(expandFollowers(s)).toBe(s);
  });
});
