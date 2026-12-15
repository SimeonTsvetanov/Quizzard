// The four mask penalty rules (ISO/IEC 18004:2015 §7.8.3.1, Table 11), scored on the complete symbol — function
// patterns and the candidate's own format information included — as the standard asks. The encoder keeps
// the mask with the lowest score.

/** Rule weights N1–N4 (Table 11). */
const N1 = 3;
const N2 = 3;
const N3 = 40;
const N4 = 10;
/** 1:1:3:1:1 finder-like run with four light modules after it, and the same run read the other way. */
const FINDER_LIKE = [
  [true, false, true, true, true, false, true, false, false, false, false],
  [false, false, false, false, true, false, true, true, true, false, true],
] as const;

/**
 * Returns the total penalty of a symbol: runs (N1), 2×2 blocks (N2), finder-like patterns (N3), dark balance (N4).
 * @param dark - the complete symbol, `dark[y][x]`, without quiet zone
 * @remarks Rule 3 looks only inside the symbol: the quiet zone is not part of the evaluated area.
 */
export function penaltyScore(dark: readonly (readonly boolean[])[]): number {
  const columns = dark.map((_, x) => dark.map((row) => row[x] === true));
  const lines = [...dark, ...columns];
  const runs = lines.reduce((sum, line) => sum + runPenalty(line), 0);
  const finders = lines.reduce((sum, line) => sum + finderLikeCount(line), 0);
  return runs + N2 * blockCount(dark) + N3 * finders + N4 * balanceSteps(dark);
}

/** N1: each run of five or more same-coloured modules scores 3 + (length − 5). */
function runPenalty(line: readonly boolean[]): number {
  let score = 0;
  let runLength = 0;
  line.forEach((isDark, index) => {
    runLength = index > 0 && isDark === line[index - 1] ? runLength + 1 : 1;
    if (runLength === 5) score += N1;
    else if (runLength > 5) score += 1;
  });
  return score;
}

/** N2: every 2×2 block of one colour, overlapping blocks counted each (thonky.com's reading of m × n blocks). */
function blockCount(dark: readonly (readonly boolean[])[]): number {
  let count = 0;
  for (let y = 0; y + 1 < dark.length; y++) {
    const top = dark[y] ?? [];
    const bottom = dark[y + 1] ?? [];
    for (let x = 0; x + 1 < top.length; x++) {
      const colour = top[x];
      if (top[x + 1] === colour && bottom[x] === colour && bottom[x + 1] === colour) count++;
    }
  }
  return count;
}

/** N3: occurrences of 1011101 with four light modules before or after it, in one row or column. */
function finderLikeCount(line: readonly boolean[]): number {
  let count = 0;
  for (let start = 0; start + 11 <= line.length; start++) {
    for (const pattern of FINDER_LIKE) {
      if (pattern.every((isDark, offset) => line[start + offset] === isDark)) count++;
    }
  }
  return count;
}

/** N4: k, the deviation of the dark share from 50 % in whole steps of 5 % (45–55 % → 0, 40–45 % → 1 …). */
function balanceSteps(dark: readonly (readonly boolean[])[]): number {
  const total = dark.length * dark.length;
  const darkCount = dark.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  // Integer form of ceil(|dark% − 50| / 5) − 1, clamped at 0: |20·dark − 10·total| / total.
  return Math.max(0, Math.ceil(Math.abs(20 * darkCount - 10 * total) / total) - 1);
}
