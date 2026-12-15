// The module grid of a symbol: function patterns, codeword placement and format information
// (ISO/IEC 18004:2015 §6.3, §7.7, §7.9). Used by the encoder; versions 1–6 need no version information.

import type { VersionSpec } from "./versions.js";

/** A grid under construction: which modules are dark and which belong to function patterns or format areas. */
export interface Grid {
  readonly size: number;
  /** `dark[y][x]`, true = dark module. */
  readonly dark: boolean[][];
  /** `reserved[y][x]`, true = a function pattern or format area: no data, never masked. */
  readonly reserved: boolean[][];
}

/** Level M's two error correction bits, 00 (ISO/IEC 18004:2015 Table 12). */
const LEVEL_M_BITS = 0b00;
/** BCH (15, 5) generator x¹⁰ + x⁸ + x⁵ + x⁴ + x² + x + 1 (Annex C). */
const FORMAT_GENERATOR = 0b10100110111;
/** XOR applied so the format information is never all zero (§7.9.1). */
const FORMAT_MASK = 0b101010000010010;

/**
 * Returns a grid of the version's size with every function pattern drawn and the format areas reserved.
 * @param spec - the version
 */
export function createTemplate(spec: VersionSpec): Grid {
  const size = spec.size;
  const grid: Grid = {
    size,
    dark: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)),
    reserved: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)),
  };
  for (let index = 0; index < size; index++) {
    setFunction(grid, 6, index, index % 2 === 0);
    setFunction(grid, index, 6, index % 2 === 0);
  }
  drawFinder(grid, 3, 3);
  drawFinder(grid, size - 4, 3);
  drawFinder(grid, 3, size - 4);
  // Versions 2–6 have one alignment pattern (Annex E): the others would overlap the finders.
  if (spec.version > 1) drawAlignment(grid, size - 7, size - 7);
  // Reserve the format areas now; drawFormat fills them once the mask is known.
  drawFormat(grid, 0);
  return grid;
}

/**
 * Places the codewords in the two-module-wide zigzag from the bottom-right corner, skipping reserved modules
 * (§7.7.3). Modules left over (remainder bits) stay light.
 * @param grid - a template from {@link createTemplate}; changed in place
 * @param codewords - the interleaved codeword sequence
 */
export function placeCodewords(grid: Grid, codewords: readonly number[]): void {
  const total = codewords.length * 8;
  let bitIndex = 0;
  for (const [x, y] of zigzagOrder(grid.size)) {
    if (grid.reserved[y]?.[x] === true || bitIndex >= total) continue;
    setModule(grid, x, y, (((codewords[bitIndex >>> 3] ?? 0) >>> (7 - (bitIndex & 7))) & 1) === 1);
    bitIndex++;
  }
}

/** Every module in placement order: column pairs from the right, upwards then downwards in turn. */
function zigzagOrder(size: number): (readonly [number, number])[] {
  const order: (readonly [number, number])[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    // The vertical timing pattern takes column 6, so the pair to its left starts at column 5.
    if (right === 6) right = 5;
    const isUpward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const y = isUpward ? size - 1 - step : step;
      order.push([right, y], [right - 1, y]);
    }
  }
  return order;
}

/**
 * Returns the 15 format information bits for level M and a mask: 5 data bits, 10 BCH bits, XOR 101010000010010.
 * @param mask - mask pattern 0–7
 */
export function formatBits(mask: number): number {
  const data = (LEVEL_M_BITS << 3) | mask;
  let remainder = data;
  for (let step = 0; step < 10; step++) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * FORMAT_GENERATOR);
  }
  return ((data << 10) | remainder) ^ FORMAT_MASK;
}

/**
 * Draws both copies of the format information and the dark module (§7.9.1, Figure 25). Bit 0 is the least
 * significant bit of {@link formatBits}.
 * @param grid - changed in place
 * @param mask - mask pattern 0–7
 */
export function drawFormat(grid: Grid, mask: number): void {
  const bits = formatBits(mask);
  const size = grid.size;
  for (let index = 0; index < 15; index++) {
    const isDark = ((bits >>> index) & 1) === 1;
    const [x, y] = firstCopyPosition(index);
    setFunction(grid, x, y, isDark);
    if (index < 8) setFunction(grid, size - 1 - index, 8, isDark);
    else setFunction(grid, 8, size - 15 + index, isDark);
  }
  setFunction(grid, 8, size - 8, true);
}

/** Position of format bit `index` around the top-left finder: up column 8, then left along row 8, skipping timing. */
function firstCopyPosition(index: number): readonly [number, number] {
  if (index < 6) return [8, index];
  if (index < 8) return [8, index + 1];
  if (index === 8) return [7, 8];
  return [14 - index, 8];
}

/** Draws a finder pattern with its light separator, clipped at the symbol's edges. */
function drawFinder(grid: Grid, centerX: number, centerY: number): void {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      setFunction(grid, centerX + dx, centerY + dy, distance !== 2 && distance !== 4);
    }
  }
}

/** Draws a 5×5 alignment pattern: dark ring, light ring, dark centre. */
function drawAlignment(grid: Grid, centerX: number, centerY: number): void {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      setFunction(grid, centerX + dx, centerY + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
}

function setFunction(grid: Grid, x: number, y: number, isDark: boolean): void {
  const reservedRow = grid.reserved[y];
  if (reservedRow === undefined || x < 0 || x >= grid.size) return;
  reservedRow[x] = true;
  setModule(grid, x, y, isDark);
}

function setModule(grid: Grid, x: number, y: number, isDark: boolean): void {
  const row = grid.dark[y];
  if (row !== undefined) row[x] = isDark;
}
