// The heroes' stylesheets as the validator reads them: plain rules (`.s-f{fill:var(--qh-bear)}`), optionally in
// `@layer components { … }`, and custom properties (`--qh-bear: #c98b55;`). A small reader, not a CSS parser: the
// heroes' paint and palette are written in this shape (MASCOT-FORMAT.md), and a new mascot's additions must be too.

/** One rule: its selectors and its declarations' text. */
export interface CssRule {
  readonly selectors: readonly string[];
  readonly body: string;
}

/** A literal colour: hex, or a colour function. */
export const LITERAL_COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklch|oklab|color)\(/i;

/** The properties a paint class may set (MASCOT-FORMAT.md §3): colour, line and opacity, nothing that loads. */
export const PAINT_PROPERTIES: ReadonlySet<string> = new Set([
  "fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "fill-opacity", "stroke-opacity",
]);

/** A paint value: one token (`var(--qh-…)` or the team's `var(--c-hat)`/`var(--c-hatd)`), numbers, or a keyword. */
const PAINT_VALUE = /^(?:var\(--(?:qh-[a-z0-9]+(?:-[a-z0-9]+)*|c-hatd?)\)|(?:\d*\.?\d+)(?:[\s,]+\d*\.?\d+)*|none|round|butt|square|miter|bevel)$/;

/** A palette value: one hex colour. */
export const HEX_COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A palette token's name. */
export const TOKEN_NAME = /^--qh-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Reads paint declarations (`fill:var(--qh-x);stroke-width:3`): the ones of the paint format, and the rest.
 * @param body - one rule's declarations
 */
export function paintDeclarations(body: string): { accepted: [string, string][]; refused: string[] } {
  const accepted: [string, string][] = [];
  const refused: string[] = [];
  for (const part of body.split(";").map((text) => text.trim()).filter((text) => text !== "")) {
    const at = part.indexOf(":");
    const property = part.slice(0, Math.max(at, 0)).trim();
    const value = part.slice(at + 1).trim();
    if (at > 0 && PAINT_PROPERTIES.has(property) && PAINT_VALUE.test(value)) accepted.push([property, value]);
    else refused.push(part);
  }
  return { accepted, refused };
}

/**
 * What a stylesheet holds besides its plain rules and comments: at-rules, escapes, text outside any rule.
 * @param css - a new mascot's paint or palette
 * @returns the first stray text, or `null` when there is none
 */
export function strayText(css: string): string | null {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const special = /[@\\]/.exec(text);
  if (special !== null) return text.slice(special.index, special.index + 24);
  const rest = text.replace(/[^{}]+\{[^{}]*\}/g, "").trim();
  return rest === "" ? null : rest.slice(0, 24);
}

/** Drops comments and the at-rules' openers (`@layer components {`, `@media … {`): their closing braces only separate rules. */
function plain(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[^{};]*\{/g, "");
}

/**
 * Reads the rules of a stylesheet: the innermost `selector{…}` blocks (a rule inside `@layer` or `@media` counts as a rule).
 * @param css - the stylesheet
 */
export function readRules(css: string): CssRule[] {
  return [...plain(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors = "", body = ""]) => ({
    selectors: selectors.split(",").map((selector) => selector.trim()).filter((selector) => selector !== ""),
    body: body.trim(),
  }));
}

/**
 * The classes a stylesheet styles on their own (`.s-f{…}`, `.a,.b{…}`), with the bodies that style them.
 * @param css - the stylesheet
 */
export function classRules(css: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const { selectors, body } of readRules(css)) {
    for (const selector of selectors) {
      const match = /^\.([a-z][\w-]*)$/.exec(selector);
      if (match?.[1] !== undefined) found.set(match[1], [...(found.get(match[1]) ?? []), body]);
    }
  }
  return found;
}

/**
 * Every class a stylesheet names anywhere in a selector (`.ch-fx-spark .ch-horn` names both).
 * @param css - the stylesheet
 */
export function namedClasses(css: string): Set<string> {
  return new Set(readRules(css).flatMap(({ selectors }) => selectors.flatMap((selector) => [...selector.matchAll(/\.([a-z][\w-]*)/g)].map((match) => match[1] ?? ""))));
}

/**
 * The custom properties a stylesheet declares, each with every value it is given.
 * @param css - the stylesheet
 */
export function customProperties(css: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const { body } of readRules(css)) {
    for (const [, name = "", value = ""] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) found.set(name, [...(found.get(name) ?? []), value.trim()]);
  }
  return found;
}

/**
 * The custom properties a declaration block reads with `var()`.
 * @param body - declarations
 */
export function readsTokens(body: string): string[] {
  return [...body.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1] ?? "");
}
