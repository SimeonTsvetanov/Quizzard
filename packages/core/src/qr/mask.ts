// The eight data mask patterns (ISO/IEC 18004:2015 §7.8.2, Table 10), applied by the encoder to every
// candidate before the penalty rules pick one.

import type { Grid } from "./layout.js";

/** A mask pattern reference, 0–7. */
export type QrMask = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** All eight masks in reference order; the encoder keeps the first of equal penalties. */
export const MASKS: readonly QrMask[] = [0, 1, 2, 3, 4, 5, 6, 7];

/**
 * Returns whether the mask inverts the module in column `x`, row `y` (Table 10: i = row, j = column).
 * @param mask - mask pattern 0–7
 */
export function isMaskedModule(mask: QrMask, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (y + x) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (y + x) % 3 === 0;
    case 4:
      return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5:
      return ((y * x) % 2) + ((y * x) % 3) === 0;
    case 6:
      return (((y * x) % 2) + ((y * x) % 3)) % 2 === 0;
    case 7:
      return (((y + x) % 2) + ((y * x) % 3)) % 2 === 0;
    default:
      return mask satisfies never;
  }
}

/**
 * Returns a copy of the grid with the mask applied to every module that is not reserved.
 * @param grid - the grid with codewords placed; not changed
 * @param mask - mask pattern 0–7
 */
export function applyMask(grid: Grid, mask: QrMask): Grid {
  const dark = grid.dark.map((row, y) =>
    row.map((isDark, x) =>
      grid.reserved[y]?.[x] === true ? isDark : isDark !== isMaskedModule(mask, x, y),
    ),
  );
  return { size: grid.size, dark, reserved: grid.reserved };
}
