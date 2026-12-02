// "Try a new mascot" of the /mascots playground, the checking half: a pasted drawing is checked by the mascot
// validator — the same rules as `pnpm mascot:check` (docs/quiz-creator/MASCOT-FORMAT.md §6) — with the pasted entry,
// paint and palette; a drawing that reads as the SVG subset is then parsed with DOMParser as a second gate (one
// well-formed SVG document, never put in the page). Only a drawing without errors is drawn, and then from its text by
// the rig's own strict reader. Nothing is saved or sent. The subset reader runs first because a browser's error
// document for broken XML carries an inline style, which the page's CSP refuses (and reports).
import {
  HEX_COLOUR, ROOT_PROPERTIES, TOKEN_NAME, checkMascot, customProperties, hasErrors, paintDeclarations, parseEntry, type Finding, type MascotBase, type MascotReport,
} from "@simeonts/quizzard-quiz-player/mascot-check";

/** What the person pasted. */
export interface TryInput {
  readonly svg: string;
  /** The registry entry, as JSON or as the TypeScript object of mascots.ts; "" = none. */
  readonly entry: string;
  /** New paint classes; "" = none. */
  readonly paint: string;
  /** New palette tokens; "" = none. */
  readonly palette: string;
}

/** The verdict: the findings, and the drawing to show when nothing is an error. */
export interface TryResult {
  readonly findings: readonly Finding[];
  /** The drawing without line breaks, when it may be drawn; `null` on any error. */
  readonly svg: string | null;
  /** The entry as read, when it read. */
  readonly entry: unknown;
}

/**
 * Parses the drawing as an SVG document: an error finding when it is not well-formed XML or not an `<svg>`.
 * @param svg - the drawing, already read as the SVG subset (so the parser meets no broken markup)
 */
export function parseFinding(svg: string): Finding | null {
  // The parsed document shares the page's CSP: a `style` attribute would be refused there (and reported). Only the
  // structure is read here, so styles are parsed under another name; the rig's reader handles the real ones.
  const document = new DOMParser().parseFromString(svg.replace(/\sstyle="/g, ' data-style="'), "image/svg+xml");
  const problem = document.querySelector("parsererror");
  if (problem !== null) return { rule: "markup", severity: "error", message: `not well-formed XML: ${(problem.textContent || "the parser stopped").trim().split("\n")[0] ?? ""}` };
  if (document.documentElement.localName !== "svg") return { rule: "markup", severity: "error", message: `the root is <${document.documentElement.localName}>, not <svg>` };
  return null;
}

/** The finding for an empty drawing. */
const EMPTY: Finding = { rule: "markup", severity: "error", message: 'paste the drawing: one <svg class="ch" viewBox="0 0 200 240"> … </svg>' };

/** Reads the entry text; a finding when it does not read. */
function readEntry(text: string): { entry: unknown; finding: Finding | null } {
  if (text.trim() === "") return { entry: undefined, finding: null };
  try {
    return { entry: parseEntry(text), finding: null };
  } catch (problem) {
    return { entry: undefined, finding: { rule: "entry", severity: "error", message: `the entry does not read as JSON or as a mascots.ts object: ${problem instanceof Error ? problem.message : String(problem)}` } };
  }
}

/**
 * Checks a pasted mascot.
 * @param input - the drawing and its optional entry, paint and palette
 * @param base - the registry and the heroes' stylesheets
 */
export function checkTry(input: TryInput, base: MascotBase): TryResult {
  const { entry, finding } = readEntry(input.entry);
  if (input.svg.trim() === "") return { findings: [EMPTY, ...(finding === null ? [] : [finding])], svg: null, entry };
  const svg = input.svg.replace(/\r?\n/g, "");
  const report: MascotReport = checkMascot({ svg, paint: input.paint, palette: input.palette, entry }, base);
  const isRead = report.size !== null;
  const parsed = isRead ? parseFinding(svg) : null;
  const findings = [...(finding === null ? [] : [finding]), ...(parsed === null ? [] : [parsed]), ...report.findings];
  return { findings, svg: hasErrors(findings) ? null : svg, entry };
}

/**
 * Reads a checked entry's root properties (`--fx-ox` …), to set on the drawn art: only the per-mascot lengths.
 * @param entry - the entry as read
 */
export function rootOf(entry: unknown): [string, string][] {
  const root: unknown = typeof entry === "object" && entry !== null ? Reflect.get(entry, "root") : undefined;
  if (typeof root !== "object" || root === null) return [];
  return Object.entries(root).filter((pair): pair is [string, string] => ROOT_PROPERTIES.has(pair[0]) && typeof pair[1] === "string" && /^-?\d+(?:\.\d+)?px$/.test(pair[1]));
}

/**
 * Reads paint declarations ("fill:var(--qh-x);stroke-width:3") into pairs: only the validator's paint format
 * (its properties, each with a token, numbers or none) — nothing that loads or runs.
 * @param body - one rule's declarations
 */
export function declarations(body: string): [string, string][] {
  return paintDeclarations(body).accepted;
}

/**
 * Reads the palette's tokens to set: `--qh-…` names with one hex colour each, the last value of each.
 * @param palette - the pasted palette
 */
export function paletteTokens(palette: string): [string, string][] {
  return [...customProperties(palette)].flatMap(([name, values]) => {
    const value = values.at(-1) ?? "";
    return TOKEN_NAME.test(name) && HEX_COLOUR.test(value) ? [[name, value] as [string, string]] : [];
  });
}
