// The quiz creator's own translator (PLAN §1.2: a mini-app translates its own subtree with its own
// dictionaries). Resolves keys, `_one`/`_other` plurals and `{{placeholders}}` the way the
// standalone app's i18next setup does (escapeValue off: every text goes in through textContent).
// English comes with the creator — all of it but the texts of the AI windows, which those add when they are
// fetched (`addEnglish`); another language is loaded when it is the one on show (`loadLanguage`), so nobody's first
// open carries a dictionary they do not read.
import { LANGUAGES, type Lang } from "../contract.ts";
import type { Messages, en } from "./en.ts";
import { enFirst } from "./en-first.ts";

/** Dotted paths of every text in a dictionary, e.g. `"error.NAMES_EMPTY"`. */
type Paths<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Paths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** A plural pair `x_one` / `x_other` is asked for as `x` with a `count`. */
type PluralBase<K> = K extends `${infer Base}_${"one" | "other"}` ? Base : K;

/** Every key the body may translate. */
export type TextKey = PluralBase<Paths<typeof en>>;

/** Values for `{{placeholders}}`; `count` also picks the plural form. */
export type TextValues = Readonly<Record<string, string | number>>;

/** Returns the text of `key` in one language. */
export type Translate = (key: TextKey, values?: TextValues) => string;

/** English as far as it has arrived: the first open's texts, then what {@link addEnglish} was given. */
const english: Record<string, unknown> = { ...enFirst };

/** A group of texts by its name, when that name holds a group. */
function group(node: unknown): object {
  return typeof node === "object" && node !== null ? node : {};
}

/**
 * Adds English texts that did not come with the creator: a lazy part's own, handed over by its code before it draws.
 * Texts already there under the same group are kept beside the new ones.
 * @param part - whole groups of the dictionary, or the rest of a group the creator has the start of
 */
export function addEnglish(part: { readonly [K in keyof Messages]?: Partial<Messages[K]> }): void {
  for (const [name, texts] of Object.entries(part)) english[name] = typeof texts === "string" ? texts : { ...group(english[name]), ...texts };
}

const DICTIONARIES: Partial<Record<Exclude<Lang, "en">, Messages>> = {};

/** How each language other than English (which comes with the creator) is fetched. */
const LOADERS: Readonly<Record<Exclude<Lang, "en">, () => Promise<Messages>>> = {
  bg: () => import("./bg.ts").then((module) => module.bg),
  de: () => import("./de.ts").then((module) => module.de),
};

/**
 * Tells whether a code is one of the creator's languages (contract `LANGUAGES`).
 * @param code - a language code, e.g. a quiz's `language`
 */
export function isLang(code: string): code is Lang {
  return (LANGUAGES as readonly string[]).includes(code);
}

/**
 * Makes a language's dictionary ready for {@link createTranslator}. Until it is — and if it cannot
 * be loaded — that language's texts are shown in English.
 * @param lang - the language the host shows
 */
export async function loadLanguage(lang: Lang): Promise<void> {
  if (lang === "en" || DICTIONARIES[lang] !== undefined) return;
  try {
    DICTIONARIES[lang] = await LOADERS[lang]();
  } catch {
    // Offline before the language was ever cached: English is shown.
  }
}

/** Reads a dotted path; undefined when any part is missing. */
function lookup(messages: object, path: string): string | undefined {
  let node: unknown = messages;
  for (const part of path.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = Reflect.get(node, part);
  }
  return typeof node === "string" ? node : undefined;
}

/** The plural form first (`x_one`), then `x_other`, then the plain key. */
function candidates(lang: Lang, key: string, values: TextValues | undefined): readonly string[] {
  const count = values?.["count"];
  if (typeof count !== "number") return [key];
  return [`${key}_${new Intl.PluralRules(lang).select(count)}`, `${key}_other`, key];
}

function interpolate(text: string, values: TextValues | undefined): string {
  if (values === undefined) return text;
  return text.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}

/**
 * Creates the translator of one language; a key missing there falls back to English.
 * @param lang - the language the host shows
 * @returns a function that resolves a key, its plural form and its placeholders
 */
export function createTranslator(lang: Lang): Translate {
  return (key, values) => {
    for (const messages of [lang === "en" ? english : (DICTIONARIES[lang] ?? english), english]) {
      for (const candidate of candidates(lang, key, values)) {
        const text = lookup(messages, candidate);
        if (text !== undefined) return interpolate(text, values);
      }
    }
    // A missing key is a bug in this package; show the key like i18next does, never throw in the UI.
    return key;
  };
}

/**
 * The words of a quiz's own language — what new rounds are named in and their rules written in: the
 * quiz's language when the creator has a dictionary for it, else the one on show.
 * @param language - the quiz's language code
 * @param shown - the language the creator shows
 */
export async function quizWords(language: string, shown: Lang): Promise<{ readonly lang: Lang; readonly words: Translate }> {
  const lang = isLang(language) ? language : shown;
  await loadLanguage(lang);
  return { lang, words: createTranslator(lang) };
}
