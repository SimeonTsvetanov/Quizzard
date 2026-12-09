// The screen's dictionaries and its Help in every language: the same keys and {{placeholders}} as English, the same
// number of Help items, and every button the Help names quoted exactly as the button says it.
import { describe, expect, it } from "vitest";
import { help } from "../src/help.ts";
import { bg } from "../src/i18n/bg.ts";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import type { Messages } from "../src/i18n/index.ts";

interface Tree { readonly [key: string]: string | Tree }

/** Every text of a dictionary by its dotted path. */
function flat(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out.set(prefix + key, value);
    else for (const [inner, text] of flat(value, `${prefix}${key}.`)) out.set(inner, text);
  }
  return out;
}

const placeholders = (text: string): string[] => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1] ?? "").sort();
const english = flat(en);

describe("dictionaries", () => {
  it.each([["bg", bg], ["de", de]] as const)("%s has the same keys and placeholders as English, none empty", (_lang, dictionary) => {
    const other = flat(dictionary);
    expect([...other.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of english) {
      expect((other.get(key) ?? "").trim(), key).not.toBe("");
      expect(placeholders(other.get(key) ?? ""), key).toEqual(placeholders(text));
    }
  });
});

describe("help", () => {
  it("has the same number of steps, features and questions in every language", () => {
    for (const lang of ["bg", "de"] as const) {
      for (const part of ["steps", "features", "faq"] as const) expect(help[lang][part], `${lang}.${part}`).toHaveLength(help.en[part].length);
    }
  });

  /** The buttons and cards the Help names. */
  const labels = (words: Messages): readonly string[] => [words.app.players.add, words.app.score.apply, words.app.score.title, words.app.leaderboard.title, words.app.leaderboard.share, words.app.leaderboard.reset];

  // English writes the labels bare ("tap Add"), Bulgarian and German quote them („Добави“, „Hinzufügen“).
  it.each([["en", en, "", ""], ["bg", bg, "„", "“"], ["de", de, "„", "“"]] as const)("%s names the buttons exactly", (lang, words, open, close) => {
    const all = JSON.stringify(help[lang]);
    for (const label of labels(words)) expect(all, `${lang}: ${label}`).toContain(`${open}${label}${close}`);
  });
});
