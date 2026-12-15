// The phone page's languages (online ARCHITECTURE §7, decision D3): one address for all three, one language loaded at a
// time as a chunk of its own — the room's (`lobby.lang`, the host's game), and before a room is known the browser's.
import { type Lang, ONLINE_LANGUAGES } from "@simeonts/quizzard-quiz-online-core";
import type { PhoneTextKey, PhoneTexts } from "./en.ts";

export type { PhoneTextKey, PhoneTexts };

/** Each language's texts, fetched when it is first needed. */
const LOADERS: Readonly<Record<Lang, () => Promise<PhoneTexts>>> = {
  en: async () => (await import("./en.ts")).en,
  bg: async () => (await import("./bg.ts")).bg,
  de: async () => (await import("./de.ts")).de,
};

/**
 * Loads one language's texts.
 * @param lang - the language
 */
export function loadTexts(lang: Lang): Promise<PhoneTexts> {
  return LOADERS[lang]();
}

/**
 * Returns the first of the browser's languages the page speaks, by its main part (`bg-BG` → `bg`); English when none.
 * @param preferred - the browser's languages, most wanted first (`navigator.languages`)
 */
export function browserLang(preferred: readonly string[]): Lang {
  for (const tag of preferred) {
    const main = tag.toLowerCase().split("-")[0];
    const found = ONLINE_LANGUAGES.find((lang) => lang === main);
    if (found !== undefined) return found;
  }
  return "en";
}

/**
 * Returns a text with its `{name}` marks filled in; a mark without a value stays as it is.
 * @param text - a text of the dictionary
 * @param values - the values by mark name
 */
export function fill(text: string, values: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (mark, name: string) => {
    const value = values[name];
    return value === undefined ? mark : String(value);
  });
}
