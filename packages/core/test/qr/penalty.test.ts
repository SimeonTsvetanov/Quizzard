import { describe, expect, it } from "vitest";
import { penaltyScore } from "../../src/qr/penalty.js";

/** A size × size checkerboard, dark where x + y is even: no runs, no blocks, no finder-like patterns. */
function checkerboard(size: number): boolean[][] {
  return Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => (x + y) % 2 === 0),
  );
}

/** The checkerboard with row 0 replaced. */
function withFirstRow(size: number, row: readonly boolean[]): boolean[][] {
  const grid = checkerboard(size);
  grid[0] = [...row];
  return grid;
}

const bits = (pattern: string): boolean[] =>
  Array.from({ length: pattern.length }, (_, index) => pattern.charAt(index) === "1");

// Rules and weights: ISO/IEC 18004:2015 Table 11; thonky.com/qr-code-tutorial/data-masking (read 2026-12-15).
describe("penaltyScore", () => {
  it("scores a checkerboard 0", () => {
    expect(penaltyScore(checkerboard(11))).toBe(0);
  });

  it("scores an all-light 5 × 5 square: 10 runs of 5, 16 blocks and 0 % dark", () => {
    const light = Array.from({ length: 5 }, () => new Array<boolean>(5).fill(false));
    // N1 10 × 3 + N2 16 × 3 + N4 10 × 9 (0 % is nine steps of 5 % beyond 45 %).
    expect(penaltyScore(light)).toBe(30 + 48 + 90);
  });

  it("scores a run of 7 as 3 + 2 (and 57 % dark as one step)", () => {
    expect(penaltyScore(withFirstRow(7, new Array<boolean>(7).fill(true)))).toBe(5 + 10);
  });

  it.each(["10111010000", "00001011101"])("scores the finder-like row %s 40", (pattern) => {
    expect(penaltyScore(withFirstRow(11, bits(pattern)))).toBe(40);
  });

  it("does not count 1011101 without four light modules beside it", () => {
    expect(penaltyScore(withFirstRow(11, bits("10111010100")))).toBe(0);
  });

  it("counts a finder-like column like a row", () => {
    const grid = checkerboard(11);
    bits("10111010000").forEach((isDark, y) => {
      const row = grid[y];
      if (row !== undefined) row[0] = isDark;
    });
    expect(penaltyScore(grid)).toBe(40);
  });
});
