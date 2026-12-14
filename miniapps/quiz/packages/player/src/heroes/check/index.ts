// The mascot validator (docs/quiz-creator/MASCOT-FORMAT.md): checks a mascot — its drawing on the shared rig, its
// paint and palette additions, its registry entry and a new family's words — against the rules of the format, and
// every registered mascot at once. Pure and browser-safe: no DOM, no Node; scripts/mascot-check.ts reads the files
// for `pnpm mascot:check`, and the /mascots playground hands it a pasted drawing.
import { PLAYER_LANGUAGES } from "../../hero-types.ts";
import type { Mascot } from "../../mascots.ts";
import { error, hasErrors, warning, type Finding } from "./findings.ts";
import { checkEntry, checkSelectors, checkWords, type FamilyWords, type MascotEntry } from "./rules-entry.ts";
import { checkColours, checkParts, checkPaths, checkPivots, checkPlaces, checkRoot, checkSize, checkSparks, checkStyles } from "./rules-art.ts";
import { checkOptional, type OptionalPart } from "./rules-optional.ts";
import { checkAdditions, checkPaint, checkSheets, type PaintAdditions, type PaintSheets } from "./rules-paint.ts";
import { descendants, parseArt, type ArtNode } from "./tree.ts";

export { RULES, hasErrors, type Finding, type RuleId, type Severity } from "./findings.ts";
export { HEX_COLOUR, TOKEN_NAME, classRules, customProperties, paintDeclarations } from "./css.ts";
export { ROOT_PROPERTIES } from "./rig.ts";
export { parseEntry, type FamilyWords, type MascotEntry } from "./rules-entry.ts";
export type { PaintAdditions, PaintSheets } from "./rules-paint.ts";

/** What a mascot is checked against: the registry, its families' words and the heroes' stylesheets. */
export interface MascotBase extends PaintSheets {
  /** mascots.ts `MASCOTS`. */
  readonly mascots: readonly Mascot[];
  /** heroes/words `en.magic` and `bg.magic`. */
  readonly words: FamilyWords;
}

/** One mascot to check. */
export interface MascotInput extends PaintAdditions {
  /** The drawing's SVG text. */
  readonly svg: string;
  /** Its file name (`<id>.svg`), when it comes from a file. */
  readonly file?: string | undefined;
  /**
   * Its registry entry as read by `parseEntry` (or a registered mascot). Left out: the registered mascot named by
   * `file`, else none (then the entry rules are skipped with a warning).
   */
  readonly entry?: unknown;
}

/** The result for one mascot. */
export interface MascotReport {
  /** Its id, when the entry gave one. */
  readonly id: string | null;
  readonly findings: readonly Finding[];
  /** The drawing's elements and characters (line breaks dropped), when it read. */
  readonly size: { readonly elements: number; readonly characters: number } | null;
}

/**
 * The seven drawings imported from the approved prototypes before the format: their literal fill/stroke attributes are
 * warnings, not errors (DECISIONS 2026-12-01). Every mascot since (Stichy on) follows the format in full.
 */
export const IMPORTED_BEFORE_FORMAT: ReadonlySet<string> = new Set(["wizard", "banana-nerd", "banana-grump", "banana-goof", "alien", "duck", "unicorn"]);

/** The entry to check: the given one, or the registered mascot the file name names. */
function entryOf(input: MascotInput, base: MascotBase): unknown {
  if (input.entry !== undefined) return input.entry;
  return base.mascots.find((mascot) => input.file === `${mascot.id}.svg`);
}

/** The drawing's own rules. */
function checkArt(root: ArtNode, input: MascotInput, entry: MascotEntry | null, base: MascotBase): Finding[] {
  const nodes = [root, ...descendants(root)];
  // Only the registered file itself: a pasted drawing (or one with an entry of its own) never borrows the exception.
  const isImported = entry !== null && input.entry === undefined && input.file === `${entry.id}.svg` && IMPORTED_BEFORE_FORMAT.has(entry.id);
  const parts: readonly OptionalPart[] | null = entry === null ? null : (entry.parts ?? []);
  return [
    ...checkRoot(root), ...checkColours(nodes, isImported), ...checkStyles(nodes), ...checkParts(root), ...checkPlaces(root), ...checkSparks(root),
    ...checkPivots(root), ...checkOptional(root, parts), ...checkPaths(nodes), ...checkSize(input.svg, nodes.length - 1), ...checkPaint(nodes, base, input),
  ];
}

/**
 * Checks one mascot: a new one (with its additions and entry) or a registered one (by its file name).
 * @param input - the drawing, its additions and its entry
 * @param base - the registry and the stylesheets it is checked against
 */
export function checkMascot(input: MascotInput, base: MascotBase): MascotReport {
  const value = entryOf(input, base);
  const findings: Finding[] = [];
  let entry: MascotEntry | null = null;
  if (value === undefined) findings.push(warning("entry", "no registry entry: the id, the name, the optional parts and the words are not checked (pass the entry)"));
  else {
    const id: unknown = typeof value === "object" && value !== null ? Reflect.get(value, "id") : undefined;
    const checked = checkEntry(value, base.mascots.filter((mascot) => mascot.id !== id), input.file);
    entry = checked.entry;
    findings.push(...checked.findings);
    const isRegistered = base.mascots.some((mascot) => mascot.id === id && mascot !== value);
    if (isRegistered && typeof id === "string") findings.push(warning("entry", `id "${id}" is registered: checked as a change of that mascot (a new mascot needs a new id)`));
  }
  if (entry !== null) findings.push(...checkWords(entry, base.words));
  findings.push(...checkAdditions(base, input));
  let root: ArtNode;
  try {
    root = parseArt(input.svg.replace(/\n/g, ""));
  } catch (problem) {
    findings.push(error("markup", `${problem instanceof Error ? problem.message : String(problem)} — the art allows only svg, g, path, circle, ellipse, rect with geometry, class and style attributes`));
    return { id: entry?.id ?? null, findings, size: null };
  }
  findings.push(...checkArt(root, input, entry, base));
  if (entry !== null) findings.push(...checkSelectors(entry, root));
  return { id: entry?.id ?? null, findings, size: { elements: descendants(root).length, characters: input.svg.replace(/\n/g, "").length } };
}

/**
 * Checks every registered mascot, and the registry as a whole: one drawing per mascot and back, unique ids and names,
 * every family's words, each paint class and token defined once.
 * @param base - the registry and the stylesheets
 * @param arts - every drawing of heroes/art by file name (`duck.svg`)
 */
export function checkRegistry(base: MascotBase, arts: Readonly<Record<string, string>>): MascotReport[] {
  const reports = base.mascots.map((mascot) => {
    const svg = arts[`${mascot.id}.svg`];
    if (svg === undefined) return { id: mascot.id, findings: [error("markup", `heroes/art/${mascot.id}.svg is missing: every mascot needs its drawing`)], size: null };
    return checkMascot({ svg, file: `${mascot.id}.svg` }, base);
  });
  const findings: Finding[] = [...checkSheets(base)];
  for (const file of Object.keys(arts)) if (!base.mascots.some((mascot) => `${mascot.id}.svg` === file)) findings.push(error("entry", `heroes/art/${file} is no mascot's: register it in mascots.ts or delete it`));
  const ids = base.mascots.map((mascot) => mascot.id);
  for (const id of new Set(ids.filter((value, index) => ids.indexOf(value) !== index))) findings.push(error("entry", `id "${id}" is registered twice`));
  for (const family of new Set(base.mascots.map((mascot) => mascot.family))) {
    for (const lang of PLAYER_LANGUAGES) if (!Object.hasOwn(base.words[lang], family)) findings.push(error("words", `family "${family}" has no magic words in ${lang}`));
  }
  return [...reports, { id: null, findings, size: null }];
}

/**
 * Tells whether reports hold an error.
 * @param reports - from {@link checkMascot} or {@link checkRegistry}
 */
export function reportsHaveErrors(reports: readonly MascotReport[]): boolean {
  return reports.some((report) => hasErrors(report.findings));
}

/**
 * Writes reports as text lines: one line per mascot, then its findings.
 * @param reports - from {@link checkMascot} or {@link checkRegistry}
 */
export function formatReports(reports: readonly MascotReport[]): string[] {
  return reports.flatMap((report) => {
    const errors = report.findings.filter((finding) => finding.severity === "error").length;
    const label = report.id ?? (report.size === null ? "registry" : "mascot");
    const size = report.size === null ? "" : ` (${String(report.size.elements)} elements, ${String(report.size.characters)} characters)`;
    const head = `${errors > 0 ? "FAIL" : "OK  "} ${label}${size}`;
    if (report.id === null && report.size === null && report.findings.length === 0) return [];
    return [head, ...report.findings.map((finding) => `     ${finding.severity} [${finding.rule}] ${finding.message}`)];
  });
}
