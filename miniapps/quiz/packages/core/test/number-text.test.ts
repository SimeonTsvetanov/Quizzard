// parseNumber (TIEBREAK-PLAN §1.1): a number as typed in the creator's or the game's language.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { NUMBER_MAX_ABS, QUIZ_LANGUAGES, normalizeNumber, parseNumber } from "../src/index.ts";

describe("parseNumber in English", () => {
  it.each([
    ["1969", 1969], ["8848.86", 8848.86], ["1,000", 1000], ["8,849", 8849], ["1,000,000.5", 1000000.5],
    ["1 969", 1969], ["1 969", 1969], ["-3", -3], ["  42  ", 42], ["0.5", 0.5], ["-0", 0],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text, "en")).toBe(value);
  });

  it.each(["1,5", "12,34", "1,0000", "1,000 000", "1.2.3", "abc", "", "  ", "-", "1e3", "+5", ".5", "5.", "1,000,00", "8848,86"])("%j → null", (text) => {
    expect(parseNumber(text, "en")).toBeNull();
  });
});

describe("parseNumber in Bulgarian", () => {
  it.each([
    ["8849,86", 8849.86], ["8849.86", 8849.86], ["1 969", 1969], ["1 969", 1969], ["1 969,5", 1969.5],
    ["-3", -3], ["−3,5", -3.5], ["1,000", 1], ["1969", 1969],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text, "bg")).toBe(value);
  });

  it.each(["1.2.3", "1,2,3", "1 000,000,5", "8 84", "abc", "", "1,5 м"])("%j → null", (text) => {
    expect(parseNumber(text, "bg")).toBeNull();
  });
});

describe("parseNumber in German", () => {
  it.each([
    ["1969", 1969], ["8848,86", 8848.86], ["1.000", 1000], ["8.849", 8849], ["1.000.000,5", 1000000.5], ["1.000,5", 1000.5],
    ["1 969", 1969], ["1 969", 1969], ["1 000,25", 1000.25], ["-3", -3], ["−3,5", -3.5], ["  42  ", 42], ["0,5", 0.5], ["-0", 0],
  ])("%s → %d", (text, value) => {
    expect(parseNumber(text, "de")).toBe(value);
    expect(parseNumber(text, "de-AT")).toBe(value);
  });

  // A dot only groups by three (the same mark throughout), so an English decimal is refused, never read as thousands.
  it.each(["1.5", "8848.86", "12.34", "1.0000", "1.000 000", "1,2,3", "1.000.00", "1,000.5", "abc", "", "  ", "-", "1e3", "+5", ",5", "5,", "1,5 m"])("%j → null", (text) => {
    expect(parseNumber(text, "de")).toBeNull();
  });

  it("reads the same text as each language writes it: a comma is decimal in German, a group in English", () => {
    expect(parseNumber("1,500", "de")).toBe(1.5);
    expect(parseNumber("1,500", "en")).toBe(1500);
    expect(parseNumber("1.500", "de")).toBe(1500);
    expect(parseNumber("1.500", "en")).toBe(1.5);
  });
});

describe("parseNumber: properties", () => {
  it("never throws; it gives null or a finite number for any text", () => {
    fc.assert(fc.property(fc.string(), fc.constantFrom(...QUIZ_LANGUAGES), (text, lang) => {
      const value = parseNumber(text, lang);
      expect(value === null || Number.isFinite(value)).toBe(true);
    }), { numRuns: 1000 });
  });

  it("reads back every number the language's own format writes", () => {
    const kept = fc.double({ min: -NUMBER_MAX_ABS, max: NUMBER_MAX_ABS, noNaN: true }).map(normalizeNumber);
    fc.assert(fc.property(kept, fc.constantFrom(...QUIZ_LANGUAGES), (value, lang) => {
      const written = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }).format(value);
      expect(parseNumber(written, lang)).toBe(value);
    }), { numRuns: 1000 });
  });

  it("German: a number written with dot groups and a decimal comma reads back, and never as the English reading", () => {
    const kept = fc.double({ min: -NUMBER_MAX_ABS, max: NUMBER_MAX_ABS, noNaN: true }).map(normalizeNumber);
    fc.assert(fc.property(kept, fc.boolean(), (value, grouped) => {
      const written = new Intl.NumberFormat("de", { maximumFractionDigits: 3, useGrouping: grouped }).format(value);
      expect(parseNumber(written, "de")).toBe(value);
      // A German number with both a group dot and a decimal comma is never a number in English.
      if (written.includes(".") && written.includes(",")) expect(parseNumber(written, "en")).toBeNull();
    }), { numRuns: 1000 });
  });
});
