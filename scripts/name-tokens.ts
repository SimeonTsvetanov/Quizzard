/**
 * The app's names as tokens of its texts — `{name}`, `{formerName}`, `{renamedOn}`, `{author}` — filled at generate and
 * build time (scripts/languages-phrase.ts `withLanguagesFilled`), so no text writes the current or a former name by hand:
 * a rename is one change in app.config.ts. Build only: never in the browser.
 */
import { authorNameOf, formerNamesOf, type AppConfig, type AppLang } from "../app.config.ts";
import { longDate } from "./long-date.ts";

/** The tokens a config text may write for the app's names, and what fills each. */
export const NAME_TOKENS = {
  /** The app's name (`name`). */
  name: "{name}",
  /** Its former names as one phrase ({@link formerNamesOf}). */
  formerName: "{formerName}",
  /** The day it took its name, written out in the text's language (`renamedOn`). */
  renamedOn: "{renamedOn}",
  /** The author's name as the text's language writes it ({@link authorNameOf}). */
  author: "{author}",
} as const;

/** Returns the value of each token in one language; undefined where the config has nothing for it. */
function tokenValues(config: AppConfig, lang: AppLang): Readonly<Record<keyof typeof NAME_TOKENS, string | undefined>> {
  return {
    name: config.name,
    formerName: config.formerNames.length > 0 ? formerNamesOf(config, lang) : undefined,
    renamedOn: config.renamedOn === undefined ? undefined : longDate(lang, config.renamedOn),
    author: authorNameOf(config, lang),
  };
}

/**
 * Returns a text with its name tokens filled in one language.
 * @param text - a text that may hold any of {@link NAME_TOKENS}
 * @param config - the app
 * @param lang - the language of the text
 * @throws {@link Error} `NAME_TOKEN` when the text writes a token the config has no value for (no `formerNames`, no `renamedOn`)
 */
export function fillNames(text: string, config: AppConfig, lang: AppLang): string {
  const values = tokenValues(config, lang);
  let filled = text;
  for (const [key, token] of Object.entries(NAME_TOKENS)) {
    if (!filled.includes(token)) continue;
    // because Object.entries loses the literal keys of NAME_TOKENS
    const value = values[key as keyof typeof NAME_TOKENS];
    if (value === undefined) throw new Error(`NAME_TOKEN: a ${lang} text writes ${token}, but app.config has no value for it ("${text.slice(0, 60)}…").`);
    filled = filled.replaceAll(token, () => value); // a replacer: "$&" in a name stays as it is
  }
  return filled;
}
