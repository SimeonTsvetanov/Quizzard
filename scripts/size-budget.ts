// What every check of `pnpm size` shares (scripts/size-check.ts, scripts/size-heroes.ts): a measured file,
// a verdict and its report line, the KB rounding and the name prefix of a mini-app's chunks. Counted like the
// forge perf-check: zlib's default gzip level, 1 KB = 1024 bytes.

/**
 * Returns the file name prefix of a mini-app's chunks inside `assets/` (app/build/miniapp-chunks.ts names
 * them so).
 * @param id - the mini-app's registry id
 */
export function miniAppChunkPrefix(id: string): string {
  return `miniapp-${id}-`;
}

/** One measured script and its gzip size. */
export interface ScriptSize {
  /** Path inside the build folder, e.g. `assets/index-abc.js`. */
  readonly file: string;
  readonly gzipBytes: number;
}

/** The verdict of one size check. */
export interface BudgetResult {
  readonly isWithinBudget: boolean;
  readonly totalKb: number;
  /** One line for the terminal: the total, the budget and each file. */
  readonly report: string;
}

/** Inputs of {@link budgetVerdict}. */
export interface BudgetInput {
  /** What is measured, as the report names it. */
  readonly label: string;
  readonly sizes: readonly ScriptSize[];
  readonly budgetKb: number;
}

/**
 * Adds up the sizes and compares the total with the budget.
 * @returns the verdict, its report naming every file
 */
export function budgetVerdict({ label, sizes, budgetKb }: BudgetInput): BudgetResult {
  const totalKb = toKb(sizes.reduce((sum, { gzipBytes }) => sum + gzipBytes, 0));
  const isWithinBudget = totalKb <= budgetKb;
  const files = sizes.map(({ file, gzipBytes }) => `${file} ${String(toKb(gzipBytes))} KB`).join(" · ");
  const verdict = isWithinBudget ? "PASS" : "FAIL";
  return { isWithinBudget, totalKb, report: `size-check ${verdict}: ${label} ${String(totalKb)} KB gzip (budget ${String(budgetKb)} KB) — ${files}` };
}

/**
 * Converts bytes to KB with one decimal (perf-check's rounding).
 * @param bytes - a size in bytes
 */
export function toKb(bytes: number): number {
  return Math.round(bytes / 102.4) / 10;
}
