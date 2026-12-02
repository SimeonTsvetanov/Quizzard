// The validator's rules for a mascot's colours: every paint class the art uses is defined, every token that paint
// reads is defined, and a new mascot's paint and palette additions are tokens only and redefine nothing of
// another mascot (MASCOT-FORMAT.md §3, §6).
import { LITERAL_COLOUR, classRules, customProperties, namedClasses, readsTokens } from "./css.ts";
import { error, warning, type Finding } from "./findings.ts";
import { ROOT, TEAM_TOKENS } from "./rig.ts";
import type { ArtNode } from "./tree.ts";

/** The heroes' stylesheets the art is painted with. */
export interface PaintSheets {
  /** heroes/styles/paint.css */
  readonly paint: string;
  /** heroes/styles/palette.css */
  readonly palette: string;
  /** heroes/styles/rig.css (the figure's defaults on `.ch`, the rig's own classes) */
  readonly rig: string;
}

/** A new mascot's additions to paint.css and palette.css (left out when it reuses the existing ones). */
export interface PaintAdditions {
  readonly paint?: string | undefined;
  readonly palette?: string | undefined;
}

/**
 * Every paint class the art uses is defined, and every token those classes read is defined.
 * @param nodes - every element of the drawing
 * @param sheets - the repo's stylesheets
 * @param added - the new mascot's additions
 */
export function checkPaint(nodes: readonly ArtNode[], sheets: PaintSheets, added: PaintAdditions): Finding[] {
  const rules = classRules(`${sheets.paint}\n${added.paint ?? ""}`);
  const rigClasses = namedClasses(sheets.rig);
  const tokens = new Set([...customProperties(sheets.palette).keys(), ...customProperties(added.palette ?? "").keys(), ...customProperties(sheets.rig).keys(), ...TEAM_TOKENS]);
  const used = new Set(nodes.flatMap((node) => node.classes.filter((name) => name !== ROOT.className && !name.startsWith("ch-"))));
  const found: Finding[] = [];
  for (const name of used) {
    const bodies = rules.get(name);
    if (bodies === undefined) {
      if (!rigClasses.has(name)) found.push(error("class", `.${name} is used by the art but no stylesheet defines it: add .${name}{fill:var(--qh-…)} to the paint (and its token to the palette)`));
      continue;
    }
    const missing = bodies.flatMap(readsTokens).filter((token) => !tokens.has(token));
    for (const token of new Set(missing)) found.push(error("token", `.${name} reads var(${token}), which no palette defines: add ${token}: #rrggbb; to the palette`));
  }
  return found;
}

/**
 * A new mascot's additions: tokens instead of literal colours, nothing unused, nothing that redefines a class or a
 * token of the repo.
 * @param sheets - the repo's stylesheets
 * @param added - the additions
 */
export function checkAdditions(sheets: PaintSheets, added: PaintAdditions): Finding[] {
  const found: Finding[] = [];
  const paint = added.paint ?? "";
  const palette = added.palette ?? "";
  const existingClasses = classRules(sheets.paint);
  for (const [name, bodies] of classRules(paint)) {
    if (existingClasses.has(name)) found.push(error("clash", `.${name} is already defined in paint.css (another mascot's colour): reuse it in the art and drop it here, or give yours a new prefix`));
    if (bodies.length > 1) found.push(error("clash", `.${name} is defined ${String(bodies.length)} times in the new paint: one rule per class`));
    if (name.startsWith("ch-") || name === ROOT.className) found.push(error("clash", `.${name} is a rig class: paint classes need their own prefix (like s- for Stichy)`));
  }
  if (LITERAL_COLOUR.test(paint)) found.push(error("token", "the new paint has a literal colour: put the colour in the palette as a --qh-… token and read it with var()"));
  const existingTokens = customProperties(sheets.palette);
  const addedTokens = customProperties(palette);
  for (const [token, values] of addedTokens) {
    if (existingTokens.has(token)) found.push(error("clash", `${token} is already defined in palette.css: pick a new name (like --qh-<family>-…)`));
    if (values.length > 1) found.push(error("clash", `${token} is defined ${String(values.length)} times in the new palette: one value each (the art does not follow the theme)`));
    if (!token.startsWith("--qh-")) found.push(error("token", `${token} must be named --qh-…: the heroes' tokens share that prefix`));
    if (!paint.includes(`var(${token})`)) found.push(warning("token", `${token} is defined in the new palette but the new paint never reads it: drop it`));
  }
  return found;
}

/**
 * The repo's own stylesheets define each paint class and each token once (a second rule would repaint another mascot).
 * @param sheets - the repo's stylesheets
 */
export function checkSheets(sheets: PaintSheets): Finding[] {
  const classes = [...classRules(sheets.paint)].filter(([, bodies]) => bodies.length > 1).map(([name]) => error("clash", `.${name} is defined more than once in paint.css: keep one rule`));
  const tokens = [...customProperties(sheets.palette)].filter(([, values]) => values.length > 1).map(([token]) => error("clash", `${token} is defined more than once in palette.css: keep one value`));
  return [...classes, ...tokens];
}
