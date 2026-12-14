// What the mascot validator reports: one finding per broken rule, worded as what to fix (MASCOT-FORMAT.md §6).

/** The rules, one id each (MASCOT-FORMAT.md §6 lists them with what each checks). */
export const RULES = {
  markup: "the SVG subset of art/subset.ts: elements, attributes, one <svg> root, no text, comments or entities",
  root: 'the root is <svg class="ch" viewBox="0 0 200 240">',
  colour: "no fill or stroke attribute and no literal colour in the art: colours are paint classes",
  style: "inline styles hold only transform-origin and a spark's --sx/--sy/--ss",
  part: "every rig part, the right number of times, and no unknown .ch-* class",
  place: "every rig part inside the part that moves it",
  spark: "five .ch-fx-spark shapes or groups right after the .ch-fx-flash in one group, each drawn and with its --sx, --sy and --ss",
  pivot: "every part the animations turn has its transform-origin",
  optional: "the optional parts (turn, horn, tail) are exactly the entry's parts, in their places, a tail once",
  path: "path data is well formed (an arc's flags are single 0s or 1s)",
  size: "the drawing stays within the size of the ten",
  class: "every paint class the art uses is defined",
  token: "every token the paint reads is defined; new paint and palette hold no stray literal or unused token",
  sheet: "new paint is plain .class{…} rules of paint properties reading tokens or numbers; new palette is :root{--qh-…: #hex}",
  clash: "new classes and tokens do not redefine another mascot's",
  entry: "the registry entry: id, family, name and options",
  words: "a new family brings its magic words in English and Bulgarian",
} as const;

/** One rule's id. */
export type RuleId = keyof typeof RULES;

/** How bad a finding is: an error fails the check, a warning does not. */
export type Severity = "error" | "warning";

/** One broken rule. */
export interface Finding {
  readonly rule: RuleId;
  readonly severity: Severity;
  /** What is wrong and how to fix it. */
  readonly message: string;
}

/**
 * An error finding.
 * @param rule - the rule broken
 * @param message - what is wrong and how to fix it
 */
export function error(rule: RuleId, message: string): Finding {
  return { rule, severity: "error", message };
}

/**
 * A warning finding.
 * @param rule - the rule broken
 * @param message - what is wrong and how to fix it
 */
export function warning(rule: RuleId, message: string): Finding {
  return { rule, severity: "warning", message };
}

/**
 * Tells whether findings hold an error.
 * @param findings - the findings
 */
export function hasErrors(findings: readonly Finding[]): boolean {
  return findings.some((finding) => finding.severity === "error");
}
