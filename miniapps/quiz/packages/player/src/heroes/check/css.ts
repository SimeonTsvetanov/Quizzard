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
