// The names the player's menu offers its languages by ("Deutsch (Beta)"), and the same choices as words of one
// language for a text that lists them (the quiz creator's Help, "Language while playing"): one list, so a language
// added to the menu needs no text change. Plain data and Intl only — the Help imports it without the player.
import { MENU_BETA_LANGUAGES, MENU_LANGUAGES, type Lang } from "./hero-types.ts";

/** Each language's own name on its button: never translated, a host finds their language by it. */
const LANGUAGE_NAMES: Readonly<Record<Lang, string>> = { en: "English", bg: "Български", de: "Deutsch" };
/** Each language's word for "beta", after the name of a language still marked so ("Deutsch (Beta)"). */
const BETA_WORDS: Readonly<Record<Lang, string>> = { en: "beta", bg: "бета", de: "Beta" };
/** The app's English writes lists without the serial comma ("English, Български or Deutsch"), as en-GB does. */
const LIST_LOCALES: Readonly<Partial<Record<Lang, string>>> = { en: "en-GB" };

/**
 * Returns the name a language is picked by in the menu: its own name, "(Beta)" after it while it is marked.
 * @param lang - a language of the menu
 */
export function menuLanguageName(lang: Lang): string {
  return MENU_BETA_LANGUAGES.includes(lang) ? `${LANGUAGE_NAMES[lang]} (${BETA_WORDS[lang]})` : LANGUAGE_NAMES[lang];
}

/**
 * Returns the menu's languages as one choice written in `lang`, each by its menu name: "English, Български or
 * Deutsch (Beta)", "English, Български или Deutsch (Beta)".
 * @param lang - the language of the text the list goes into
 */
export function menuLanguageChoices(lang: Lang): string {
  return new Intl.ListFormat(LIST_LOCALES[lang] ?? lang, { type: "disjunction" }).format(MENU_LANGUAGES.map(menuLanguageName));
}
