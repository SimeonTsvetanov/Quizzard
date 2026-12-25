// The words of the credits list (credits/index.ts) in each language: one place for the player's menu, the exported page
// and the quiz creator, which all show the same list.
import type { Lang } from "../hero-types.ts";

/** The list's words. */
export interface CreditsWords {
  /** The button that opens the list, and the list's own title. */
  readonly title: string;
  /** What the list is. */
  readonly hint: string;
  /** Around a work's title, before and after it. */
  readonly quotes: readonly [string, string];
  /** Between a work's title and its author. */
  readonly by: string;
  /** Which part of a longer file is played, both ends as "0:20". */
  readonly cutTo: (from: string, to: string) => string;
}

/** The credits list in each language of the stage. */
export const CREDITS_WORDS: Readonly<Record<Lang, CreditsWords>> = {
  en: {
    title: "Credits",
    hint: "The free pictures and sounds in this quiz, who made them and under which licence.",
    quotes: ["“", "”"],
    by: "by",
    cutTo: (from, to) => `cut to ${from}–${to}`,
  },
  bg: {
    title: "Автори и лицензи",
    hint: "Свободните снимки и звуци в този куиз, кой ги е направил и с какъв лиценз.",
    quotes: ["„", "“"],
    by: "от",
    cutTo: (from, to) => `изрязано ${from}–${to}`,
  },
  de: {
    title: "Urheber und Lizenzen",
    hint: "Die freien Bilder und Töne in diesem Quiz, von wem sie stammen und unter welcher Lizenz.",
    quotes: ["„", "“"],
    by: "von",
    cutTo: (from, to) => `zugeschnitten auf ${from}–${to}`,
  },
};
