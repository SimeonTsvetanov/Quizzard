// Numbers as people type them and as a `number` answer keeps them — no Zod here: the player (a host
// typing a team's guess) reaches this file through `play.ts`, and the creator's editor uses it too.
import { QUIZ_LANGUAGES, type QuizLang } from "../languages.ts";
import { NUMBER_DECIMALS, NUMBER_MAX_ABS } from "../limits.ts";

/** Every kind of space a digit group may be set apart with: space, no-break space, thin and narrow no-break space. */
const GROUP_SPACES = /[\u0020\u00A0\u2009\u202F]/g;

/** How a language writes a number: the whole pattern and which of its groups holds the decimals. */
interface NumberRule {
  readonly pattern: RegExp;
  readonly decimals: number;
}

/**
 * Each quiz language's rule. English: `.` is the decimal mark; a space or a `,` (the same one throughout) only groups
 * by three. Bulgarian: one `,` or `.` is the decimal mark; only a space groups by three. German, English mirrored: `,`
 * is the decimal mark; a space or a `.` (the same one throughout) only groups by three, so `1.5` is refused, not 15.
 */
const NUMBER_RULES: Readonly<Record<QuizLang, NumberRule>> = {
  en: { pattern: /^(-?)(\d{1,3}(?:([ ,])\d{3})(?:\3\d{3})*|\d+)(?:\.(\d+))?$/, decimals: 4 },
  bg: { pattern: /^(-?)(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d+))?$/, decimals: 3 },
  de: { pattern: /^(-?)(\d{1,3}(?:([ .])\d{3})(?:\3\d{3})*|\d+)(?:,(\d+))?$/, decimals: 4 },
};

/**
 * Reads a number as typed in a language; `null` for anything else. In English `1,000` and `1 000`
 * are a thousand and `1,5` is refused (a comma only groups by three); in Bulgarian `8849,86` and
 * `8849.86` are the same and only a space groups; in German `1.000,5` is a thousand and a half and
 * `1.5` is refused (a dot only groups by three). A leading minus is allowed.
 * @param text - what was typed
 * @param lang - the language it was typed in (`bg…` = Bulgarian rules, `de…` German; a language without rules of its own English)
 * @returns the number as read, not yet clamped or rounded (see {@link normalizeNumber})
 */
export function parseNumber(text: string, lang: string): number | null {
  const typed = text.trim().replace(GROUP_SPACES, " ").replace(/^\u2212/, "-");
  // `bg-BG` reads as Bulgarian: a language is its code's first letters; anything unlisted is English.
  const rule = NUMBER_RULES[QUIZ_LANGUAGES.find((code) => lang.toLowerCase().startsWith(code)) ?? "en"];
  const match = rule.pattern.exec(typed);
  if (!match) return null;
  const [, sign = "", whole = ""] = match;
  const decimals = match[rule.decimals] ?? "";
  const value = Number(`${sign}${whole.replace(/[ ,.]/g, "")}${decimals === "" ? "" : `.${decimals}`}`);
  if (!Number.isFinite(value)) return null;
  return value === 0 ? 0 : value;
}

/**
 * The number as a `number` answer or a guess keeps it: within ±{@link NUMBER_MAX_ABS}, rounded to
 * {@link NUMBER_DECIMALS} decimals by `Math.round` on the scaled value (1.005 stays 1.005).
 * @param value - any number; one that is not finite becomes 0
 */
export function normalizeNumber(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const scale = 10 ** NUMBER_DECIMALS;
  const rounded = Math.round(Math.min(NUMBER_MAX_ABS, Math.max(-NUMBER_MAX_ABS, value)) * scale) / scale;
  // `Math.round(-0.0001 * 1000)` is -0, which a number format writes as "-0".
  return rounded === 0 ? 0 : rounded;
}
