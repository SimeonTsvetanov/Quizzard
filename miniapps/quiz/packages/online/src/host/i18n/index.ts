// The host's online words by language, and how a value is put into one (views/*.ts read them through `hostWords`).
import type { Lang } from "@simeonts/quizzard-quiz-online-core";
import { BG } from "./bg.ts";
import { DE } from "./de.ts";
import { EN } from "./en.ts";
import type { HostWords } from "./words.ts";

export type { HostWords } from "./words.ts";

/** The words in every language a game is played in; the same keys in each (test/host-words.test.ts). */
export const HOST_WORDS: Readonly<Record<Lang, HostWords>> = { en: EN, bg: BG, de: DE };

/**
 * Returns the words of a language; English for one the online game does not speak.
 * @param lang - the game's language
 */
export function hostWords(lang: string): HostWords {
  return lang === "bg" || lang === "de" ? HOST_WORDS[lang] : HOST_WORDS.en;
}

/**
 * Returns a text with its `{name}` marks replaced by the values; a mark without a value stays as it is.
 * @param text - the words
 * @param values - by mark name
 */
export function fill(text: string, values: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (mark, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : mark));
}
