/**
 * The languages on show as words of one language — "English, Bulgarian and German (beta)" — filled in at generate and
 * build time wherever a text writes `{languages}` (`{Languages}` at the start of a sentence or a table cell): the FAQ
 * answers of app.config and the tool pages' facts. The list and its beta marks follow `app.languages` and
 * `betaLanguages` as data. Build only (generate.ts, app/vite.config.ts, tool-page-html.ts): never in the browser.
 */
import { APP_LANGUAGES, BETA_WORDS, isBetaLanguage, textsOf, type AppConfig, type AppLang, type AppText } from "../app.config.ts";
import { fillNames } from "./name-tokens.ts";

/** Where a text names the languages on show, mid-sentence. */
export const LANGUAGES_TOKEN = "{languages}";
/** Where a text names the languages on show at its start: the first letter upper case ("Английски, …"). */
export const LANGUAGES_TOKEN_START = "{Languages}";

// The app's English writes lists without the serial comma ("English, Bulgarian and German"), as en-GB does; its dates
// on the pages are en-GB too (tool-page-html.ts).
const LIST_LOCALES: Readonly<Partial<Record<AppLang, string>>> = { en: "en-GB" };

/**
 * Returns the names of the languages on show, in the order of `languages`, written in one language: each name as the
 * platform gives it (`Intl.DisplayNames`), a beta language followed by the word for beta in it ("German (beta)").
 * Also the names of llms.txt's "## Languages" list (scripts/llms.ts).
 * @param config - the app
 * @param lang - the language the names are written in
 */
export function languageNames(config: AppConfig, lang: AppLang): readonly { readonly lang: AppLang; readonly name: string }[] {
  const names = new Intl.DisplayNames([lang], { type: "language" });
  return config.languages.map((each) => {
    const name = names.of(each) ?? each;
    return { lang: each, name: isBetaLanguage(config, each) ? `${name} (${BETA_WORDS[lang]})` : name };
  });
}

/**
 * Returns the languages on show, in the order of `languages`, as a list in one language ({@link languageNames}).
 * @param config - the app
 * @param lang - the language the list is written in
 */
export function languagesPhrase(config: AppConfig, lang: AppLang): string {
  const items = languageNames(config, lang).map((each) => each.name);
  return new Intl.ListFormat(LIST_LOCALES[lang] ?? lang, { type: "conjunction" }).format(items);
}

/**
 * Returns a text with its language-list tokens filled in one language.
 * @param text - a text that may hold {@link LANGUAGES_TOKEN} or {@link LANGUAGES_TOKEN_START}
 * @param config - the app
 * @param lang - the language of the text
 */
export function fillLanguages(text: string, config: AppConfig, lang: AppLang): string {
  if (!text.includes(LANGUAGES_TOKEN) && !text.includes(LANGUAGES_TOKEN_START)) return text;
  const phrase = languagesPhrase(config, lang);
  const start = `${phrase.charAt(0).toLocaleUpperCase(lang)}${phrase.slice(1)}`;
  return text.replaceAll(LANGUAGES_TOKEN, phrase).replaceAll(LANGUAGES_TOKEN_START, start);
}

/** Returns one language's app texts with every string's tokens filled: the language lists and the names (scripts/name-tokens.ts). */
function filledText(text: AppText, config: AppConfig, lang: AppLang): AppText {
  const fill = (value: string): string => fillNames(fillLanguages(value, config, lang), config, lang);
  return {
    tagline: fill(text.tagline),
    titleTail: fill(text.titleTail),
    description: fill(text.description),
    about: fill(text.about),
    help: { steps: text.help.steps.map(fill), features: text.help.features.map((f) => ({ ...f, name: fill(f.name), text: fill(f.text) })) },
    faq: text.faq.map((f) => ({ q: fill(f.q), a: fill(f.a) })),
  };
}

/**
 * Returns the config with the language lists and the name tokens of its texts filled, English and every `l10n` language
 * in its own words: what the generator and the build write from (the shell's generated config, the pages, the JSON-LD, llms-full.txt).
 * @param config - the app as app.config.ts writes it
 */
export function withLanguagesFilled(config: AppConfig): AppConfig {
  const l10n: Partial<Record<Exclude<AppLang, "en">, AppText>> = {};
  for (const lang of APP_LANGUAGES) {
    if (lang === "en") continue;
    const text = config.l10n?.[lang];
    if (text !== undefined) l10n[lang] = filledText(text, config, lang);
  }
  const english = filledText(textsOf(config, "en"), config, "en");
  return { ...config, ...english, l10n };
}

/**
 * Returns how many times texts name the languages on show by a token: every language's version of a tool page must
 * name them as often (tool-pages.ts `checkToolPages`).
 * @param texts - the texts of one page
 */
export function languagesTokenCount(texts: readonly string[]): number {
  return texts.reduce((sum, text) => sum + text.split(LANGUAGES_TOKEN).length + text.split(LANGUAGES_TOKEN_START).length - 2, 0);
}
