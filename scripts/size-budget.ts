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

/** A built chunk's name ends in its 8-character content hash (rolldown's `[hash]`: letters, digits, `_`, `-`). */
const HASHED_JS = /^(?<name>.+)-[\w-]{8}\.js$/;

/**
 * Returns the language a built chunk is loaded for, read from its name: a chunk whose name ends in `-<lang>`
 * (`miniapp-sheet-de-…`, `miniapp-sheet-help-de-…`) holds that language's words and loads only while it is on show
 * (languages PLAN G-07).
 * @param file - the chunk's path inside the build, e.g. `assets/miniapp-sheet-help-de-AbC_12-x.js`
 * @param languages - the app's languages
 * @returns the language, or null for a chunk every language loads
 */
export function chunkLanguage<L extends string>(file: string, languages: readonly L[]): L | null {
  const name = HASHED_JS.exec(file.slice(file.lastIndexOf("/") + 1))?.groups?.["name"] ?? "";
  return languages.find((lang) => name === lang || name.endsWith(`-${lang}`)) ?? null;
}

/** The scripts one language loads, and which language (null: the mini-app has no language chunks). */
export interface LanguageLoad<L extends string> {
  readonly lang: L | null;
  readonly sizes: readonly ScriptSize[];
}

/**
 * Returns what the heaviest language loads: every chunk not named for a language, plus that language's own
 * ({@link chunkLanguage}). Without language chunks it is every chunk, and no language.
 * @param sizes - the measured chunks of one mini-app
 * @param languages - the app's languages
 */
export function heaviestLanguageLoad<L extends string>(sizes: readonly ScriptSize[], languages: readonly L[]): LanguageLoad<L> {
  const bytes = (load: LanguageLoad<L>): number => load.sizes.reduce((sum, { gzipBytes }) => sum + gzipBytes, 0);
  const everyLanguage: LanguageLoad<L> = { lang: null, sizes: sizes.filter(({ file }) => chunkLanguage(file, languages) === null) };
  if (everyLanguage.sizes.length === sizes.length) return { lang: null, sizes };
  return languages
    .map((lang): LanguageLoad<L> => ({ lang, sizes: sizes.filter(({ file }) => [null, lang].includes(chunkLanguage(file, languages))) }))
    .reduce((heaviest, load) => (bytes(load) > bytes(heaviest) ? load : heaviest), everyLanguage);
}
