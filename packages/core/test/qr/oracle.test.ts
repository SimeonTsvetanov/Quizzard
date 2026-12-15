// Our encoder against an independent one: `qr` 0.7.2 by paulmillr (MIT OR Apache-2.0, dev-only; online STACK §7).
//
// Where the two differ: the mask choice only. `qr` scores the eight masks on a "test form" whose format cells and
// dark module are all light (its source says "python-qrcode compatible"); ISO/IEC 18004:2015 §7.8.3.1 evaluates
// the complete symbol, format information included, which is what we score (as Nayuki's and ZXing's encoders
// do). So for about half of all texts the masks differ. The tests therefore hold, for every text:
// the same version as the oracle; with the oracle pinned to our mask, the same matrix module for module (data,
// error correction, placement, masking and format bits); our mask = the lowest complete-symbol penalty over
// the oracle's eight symbols; and the oracle's decoder reads our matrix back to the text.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { encodeQR } from "qr";
import { encodeQr, type QrMatrix } from "../../src/qr/index.js";
import { penaltyScore } from "../../src/qr/penalty.js";
import { decodeModules, oracleModules } from "./support.ts";

/** Unwraps an `ok` result; fails the test otherwise. */
function matrixOf(text: string): QrMatrix {
  const result = encodeQr(text);
  if (!result.ok) {
    throw new Error(`expected a matrix for ${JSON.stringify(text)}: ${result.error.code}`);
  }
  return result.value;
}

/** The oracle's version for the text: its symbol's side is 17 + 4 × version. */
function oracleVersion(text: string): number {
  return (oracleModules(text).length - 17) / 4;
}

/** The mask with the lowest complete-symbol penalty among the oracle's eight symbols (first on a tie). */
function lowestPenaltyMask(text: string): number {
  const scores = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => penaltyScore(oracleModules(text, mask)));
  return scores.indexOf(Math.min(...scores));
}

/** The python-qrcode "test form" the oracle scores: format cells and the dark module set light. */
function testForm(modules: readonly (readonly boolean[])[]): boolean[][] {
  const size = modules.length;
  const isFormatCell = (x: number, y: number): boolean =>
    (y === 8 && (x <= 8 || x >= size - 8)) || (x === 8 && (y <= 8 || y >= size - 8));
  return modules.map((row, y) =>
    row.map((isDark, x) => (x !== 6 && y !== 6 && isFormatCell(x, y) ? false : isDark)),
  );
}

/** UTF-8 texts of 1–106 bytes, any code point (lone surrogates included: both sides encode them as U+FFFD). */
const fittingText = fc
  .string({ unit: "binary", minLength: 1, maxLength: 106 })
  .filter((text) => new TextEncoder().encode(text).length <= 106);

function expectAgreement(text: string): void {
  const ours = matrixOf(text);
  expect(ours.version).toBe(oracleVersion(text));
  expect(ours.modules).toEqual(oracleModules(text, ours.mask));
  expect(ours.mask).toBe(lowestPenaltyMask(text));
  expect(decodeModules(ours.modules)).toBe(text.toWellFormed());
}

describe("against the qr oracle", () => {
  it.each([
    ["the lobby address", "https://quizmage.com/join#482913"],
    ["Bulgarian text", "Добре дошли в Quizmage! Отборът „Сините“ е готов."],
    ["one byte", "a"],
    ["a full version 6", "x".repeat(106)],
    ["emoji", "🎉 Quiz night 🏆"],
  ])("agrees on %s and reads back", (_name, text) => {
    expectAgreement(text);
  });

  // Property: for random UTF-8 texts of 1–106 bytes the encoders agree as described at the top. On failure
  // fast-check prints { seed, path }: replay with fc.assert(property, { seed, path, endOnFailure: true }).
  it("agrees for random texts", () => {
    fc.assert(fc.property(fittingText, expectAgreement), { numRuns: 150 });
  });

  // A text where the masks differ, kept as an example of why: the oracle's choice is the lowest penalty of the
  // test form, ours the lowest of the complete symbol.
  it("explains a mask disagreement by the oracle's test form", () => {
    const text = "https://quizmage.com/join#482913";
    const oracleAuto = encodeQR(text, "raw", { ecc: "medium", encoding: "byte", border: 1 })
      .slice(1, -1)
      .map((row) => row.slice(1, -1));
    const testScores = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) =>
      penaltyScore(testForm(oracleModules(text, mask))),
    );
    const oracleMask = testScores.indexOf(Math.min(...testScores));
    expect(oracleAuto).toEqual(oracleModules(text, oracleMask));
    expect(oracleMask).not.toBe(matrixOf(text).mask);
  });
});
