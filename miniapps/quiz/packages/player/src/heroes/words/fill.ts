// Fills the heroes' texts (words/en.ts, bg.ts, de.ts): `{{x}}` values, team names, ordinals, lists, and a scene's
// caption from its key and the teams it names (director/captions.ts). A filled text is a list of parts —
// plain text and team names — so the stage can set names in bold with text nodes only (no markup is ever
// parsed) and the status line can read the same text plain. A small copy of the player's own filler: the
// heroes are a bundle of their own and may not import the player's i18n/.
import type { HeroFamily, HeroId, Lang } from "../../hero-types.ts";
import { mascotOf } from "../../mascots.ts";
import type { Caption } from "../director/captions.ts";
import { bg } from "./bg.ts";
import { de } from "./de.ts";
import { en, type HeroWords } from "./en.ts";

/** A piece of a filled text: plain text, or a team's name (bold in a caption; quoted in Bulgarian and German). */
export type Part = string | { readonly name: string };

/** A value for a `{{x}}`: text, a number, or parts already filled. */
export type Value = string | number | readonly Part[];

const WORDS: Readonly<Record<Lang, HeroWords>> = { en, bg, de };

/**
 * Returns the heroes' texts in a language.
 * @param lang - the quiz's language
 */
export function wordsOf(lang: Lang): HeroWords {
  return WORDS[lang];
}

/** Adds a part, joining it to plain text before it. */
function push(parts: Part[], part: Part): void {
  const last = parts.at(-1);
  if (typeof part === "string" && typeof last === "string") parts[parts.length - 1] = last + part;
  else if (part !== "") parts.push(part);
}

/**
 * Fills a text's `{{x}}` with values; a placeholder without a value stays as it is (a bug shows, nothing throws).
 * @param template - a text of the heroes' words
 * @param values - the values by name
 */
export function fill(template: string, values: Readonly<Record<string, Value>> = {}): Part[] {
  const parts: Part[] = [];
  let at = 0;
  for (const match of template.matchAll(/\{\{(\w+)\}\}/g)) {
    push(parts, template.slice(at, match.index));
    const value = values[match[1] ?? ""];
    if (value === undefined) push(parts, match[0]);
    else if (typeof value === "object") for (const part of value) push(parts, part);
    else push(parts, String(value));
    at = match.index + match[0].length;
  }
  push(parts, template.slice(at));
  return parts;
}

/**
 * Returns a filled text as plain text (names without bold, quotes kept).
 * @param parts - from fill()
 */
export function textOf(parts: readonly Part[]): string {
  return parts.map((part) => (typeof part === "string" ? part : part.name)).join("");
}

/** The Bulgarian neuter ordinal ending of a whole number, with its dash (1-во, 2-ро, 3-то, 7-мо, 5-о …). */
function bulgarianEnding(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 19) return "-о";
  const endings: Readonly<Record<number, string>> = { 1: "-во", 2: "-ро", 3: "-то", 4: "-то", 7: "-мо", 8: "-мо" };
  return endings[n % 10] ?? "-о";
}

/** The English ordinal suffix of a whole number (1st, 2nd, 3rd, 11th, 21st …). */
function englishSuffix(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return "th";
  const suffixes: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };
  return suffixes[n % 10] ?? "th";
}

/** How each language writes a team's name in a caption: bare in English, in low-high quotes („…“) in Bulgarian and German. */
const NAMES: Readonly<Record<Lang, (name: string) => string>> = { en: (name) => name, bg: (name) => `„${name}“`, de: (name) => `„${name}“` };

/** What each language writes after the number of a place: German an ordinal dot for every number ("1.", "21."). */
const ORDINAL_ENDINGS: Readonly<Record<Lang, (n: number) => string>> = { en: englishSuffix, bg: bulgarianEnding, de: () => "." };

/**
 * Returns a team's name as a part: bare in English, in quotes („…“) in Bulgarian and German.
 * @param lang - the quiz's language
 * @param name - the team's name as typed
 */
export function teamName(lang: Lang, name: string): Part[] {
  return [{ name: NAMES[lang](name) }];
}

/**
 * Returns the ordinal of a place: "1st", "2nd" … in English, "1-во", "2-ро" … in Bulgarian (as "място" needs), "1." in German.
 * @param lang - the quiz's language
 * @param n - a place, a whole number ≥ 1
 */
export function ordinal(lang: Lang, n: number): string {
  return `${String(n)}${ORDINAL_ENDINGS[lang](n)}`;
}

/**
 * Returns a place's name: "1st place", "1-во място", "1. Platz".
 * @param lang - the quiz's language
 * @param place - a place, a whole number ≥ 1
 */
export function placeName(lang: Lang, place: number): Part[] {
  return fill(wordsOf(lang).place, { nth: ordinal(lang, place) });
}

/**
 * Joins filled items as a list: "A", "A and B", "A, B and C" ("и" in Bulgarian, "und" in German).
 * @param lang - the quiz's language
 * @param items - each item's parts
 */
export function andList(lang: Lang, items: readonly (readonly Part[])[]): Part[] {
  const parts: Part[] = [];
  items.forEach((item, index) => {
    if (index > 0) push(parts, index === items.length - 1 ? wordsOf(lang).and : ", ");
    for (const part of item) push(parts, part);
  });
  return parts;
}

/** The scene words of each caption key. */
const SCENE_WORDS: Readonly<Record<Caption["key"], keyof HeroWords["scene"]>> = {
  "scene.enter": "enter",
  "scene.off": "off",
  "scene.edge": "edge",
  "scene.getup": "getup",
  "scene.sulk": "sulk",
  "scene.exit": "exit",
  "scene.push": "push",
  "scene.magic": "magic",
  "scene.toPlace": "toPlace",
  "scene.stepIn": "stepIn",
  "scene.landOn": "landOn",
  "scene.fist": "fist",
};

/**
 * Returns whose magic a hero casts: the three bananas share theirs.
 * @param hero - the hero
 */
export function magicOf(hero: HeroId): HeroFamily {
  return mascotOf(hero).family;
}

/** What a caption needs to know of the teams it names. */
export interface CaptionTeams {
  /** A team's name as typed. */
  name(team: string): string;
  /** A team's hero (its magic). */
  hero(team: string): HeroId;
}

/**
 * Returns a scene caption's text: its key's words with the teams' names, the place and the attacker's magic.
 * @param lang - the quiz's language
 * @param caption - from the schedule (director/captions.ts)
 * @param teams - the names and heroes of the teams on the stage
 */
export function captionParts(lang: Lang, caption: Caption, teams: CaptionTeams): Part[] {
  const words = wordsOf(lang);
  const name = (team: string): Part[] => teamName(lang, teams.name(team));
  const values: Record<string, Value> = { a: name(caption.a) };
  if ("b" in caption) values["b"] = name(caption.b);
  if ("place" in caption) values["place"] = placeName(lang, caption.place);
  if (caption.key === "scene.magic") values["magic"] = fill(words.magic[magicOf(teams.hero(caption.a))], values);
  return fill(words.scene[SCENE_WORDS[caption.key]], values);
}

/**
 * Returns the caption of a settled stage: "Standings: 1. A · 2. B · 3. C" (the podium, fewer with fewer teams;
 * shared places as the list shows them: "1. A · 1. B · 3. C").
 * @param lang - the quiz's language
 * @param names - the teams' names as typed, best first
 * @param ranks - the rank of each (none = its place)
 */
export function standingsParts(lang: Lang, names: readonly string[], ranks: readonly number[] = []): Part[] {
  const list: Part[] = [];
  names.slice(0, 3).forEach((name, index) => {
    if (index > 0) push(list, " · ");
    push(list, `${String(ranks[index] ?? index + 1)}. `);
    for (const part of teamName(lang, name)) push(list, part);
  });
  const more = moreOnPodium(ranks);
  if (more > 0) push(list, ` · ${textOf(fill(wordsOf(lang).more, { n: more }))}`);
  return fill(wordsOf(lang).scene.standings, { list });
}

/**
 * Returns how many teams past the third share a podium place (6 level on 1st → 3): the standings name three.
 * @param ranks - the rank of each team, best first
 */
export function moreOnPodium(ranks: readonly number[]): number {
  return ranks.slice(3).filter((rank) => rank <= 3).length;
}

/**
 * Returns a number as the quiz's language writes it: a decimal comma in Bulgarian, up to 2 decimals (points come
 * in halves), thousands grouped — as the player's lists write it.
 * @param lang - the quiz's language
 * @param value - the number
 */
export function numberOf(lang: Lang, value: number): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
}

/**
 * Returns the word after a number of points: "point" for one, "points" for any other (the language's plural rule).
 * @param lang - the quiz's language
 * @param value - the points
 */
export function pointsWord(lang: Lang, value: number): string {
  const { points } = wordsOf(lang);
  return new Intl.PluralRules(lang).select(value) === "one" ? points.one : points.other;
}
