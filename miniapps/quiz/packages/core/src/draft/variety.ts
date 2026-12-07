// What makes AI quizzes on the same topic differ from press to press (Moni 2026-12-06: five runs in one assistant
// gave almost the same questions). An assistant does not randomise well by itself, so Quizmage draws for it: an
// angle per round (a way into the topic, never a new topic), how many web searches to run, and — kept on the device
// by the creator — answers of earlier AI quizzes not to use again (avoid.ts). The prompts put them in
// "Write good questions" (guide.ts, tiebreak-prompt.ts); the check of the answers keeps its own rules.
import { withAvoid } from "./avoid.ts";

/** A source of random numbers in [0, 1): the browser's crypto by default, a seeded one in tests. */
export type Random = () => number;

// Core has no DOM types; browsers, workers and Node all have `crypto.getRandomValues`.
declare const crypto: { getRandomValues: (array: Uint32Array) => Uint32Array };

/** Random numbers from `crypto.getRandomValues`: an assistant gets a fresh draw on every press. */
export const cryptoRandom: Random = () => {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return value / 2 ** 32;
};

/** One way into a topic; `isNumeric`: it gives answers that are numbers, so it suits a tiebreak question. */
export interface Angle {
  readonly text: string;
  readonly isNumeric: boolean;
}

/** The angles Quizmage draws from: each a short line, each a different side of any topic. */
export const ANGLES: readonly Angle[] = [
  { text: "records and extremes", isNumeric: true },
  { text: "where names and words come from", isNumeric: false },
  { text: "firsts and inventions", isNumeric: true },
  { text: "numbers, dates and sizes", isNumeric: true },
  { text: "common misconceptions", isNumeric: false },
  { text: "surprising connections", isNumeric: false },
  { text: "the people behind it", isNumeric: false },
  { text: "little-known and local corners", isNumeric: false },
  { text: "the last few years", isNumeric: true },
  { text: "how things work", isNumeric: false },
  { text: "famous mistakes and accidents", isNumeric: false },
  { text: "its animals and nature", isNumeric: true },
  { text: "odd rules, laws and customs", isNumeric: false },
  { text: "money, trade and prices", isNumeric: true },
  { text: "films, songs and books about it", isNumeric: false },
  { text: "food and everyday life", isNumeric: false },
];

/** Fewest web searches a prompt asks for. */
export const SEARCHES_MIN = 1;
/** Most web searches a prompt asks for: more slow the answer and add little. */
export const SEARCHES_MAX = 5;

/** What Quizmage drew for one press, and the answers it remembers. */
export interface Variety {
  /** One angle per round (or per tiebreak question), none repeated until every one was used. */
  readonly angles: readonly string[];
  /** How many web searches the assistant is asked to run. */
  readonly searches: number;
  /** Answers of earlier AI quizzes in the same language, newest first. */
  readonly avoid: readonly string[];
}

/** A whole number from 0 to `size - 1`; a source that returns 1 or more still stays inside. */
function pick(size: number, random: Random): number {
  return Math.min(size - 1, Math.floor(random() * size));
}

/**
 * Draws angles without repeats: a shuffled pass over the list, then another pass when more are needed (more new rounds than angles).
 * @param count - how many angles (0 or more)
 * @param random - the source of random numbers
 * @param pool - the angles to draw from; all of them by default
 */
export function drawAngles(count: number, random: Random, pool: readonly string[] = ANGLES.map((angle) => angle.text)): readonly string[] {
  const drawn: string[] = [];
  while (drawn.length < count && pool.length > 0) {
    const left = [...pool];
    while (left.length > 0 && drawn.length < count) drawn.push(...left.splice(pick(left.length, random), 1));
  }
  return drawn;
}

/**
 * Draws how many web searches to ask for: 1 to 5.
 * @param random - the source of random numbers
 */
export function drawSearches(random: Random): number {
  return SEARCHES_MIN + pick(SEARCHES_MAX - SEARCHES_MIN + 1, random);
}

/** What the draw is for: how many angles, and whether they must suit answers that are numbers. */
export interface VarietyAsk {
  readonly count: number;
  readonly isNumeric?: boolean;
  /** Answers to avoid, newest first. */
  readonly avoid: readonly string[];
  readonly random: Random;
}

/**
 * Draws everything a press gets: the angles and the number of searches.
 * @param ask - how many angles, of which kind, the answers to avoid and the source of random numbers
 */
export function drawVariety(ask: VarietyAsk): Variety {
  const pool = ANGLES.filter((angle) => ask.isNumeric !== true || angle.isNumeric).map((angle) => angle.text);
  return { angles: drawAngles(ask.count, ask.random, pool), searches: drawSearches(ask.random), avoid: ask.avoid };
}

/** What the angles are for: whole rounds (a quiz, new rounds), new questions of one round, tiebreak questions. */
export type AngleTarget = "rounds" | "questions" | "tiebreak";

/** The line that hands the assistant the angles; `""` when there are none. */
function angleLine(angles: readonly string[], target: AngleTarget, topic: string): string {
  if (angles.length === 0) return "";
  const about = topic.trim() === "" ? "a subject of your choice" : topic.trim();
  if (target === "questions") {
    const ways = angles.length === 1 ? "a way" : "ways";
    return `- Quizmage drew ${angles.length === 1 ? "an angle" : "angles"}: ${angles.join("; ")} — ${ways} into the round's subject, never a new one.`;
  }
  const each = target === "rounds" ? "round" : "question";
  const list = angles.map((angle, index) => `${String(index + 1)}. ${angle}`).join("; ");
  return `- Angles Quizmage drew, one a ${each}: ${list}. Each ${each} stays about ${about}, seen through its angle, never a new topic; a ${each} the person described keeps their words.`;
}

/**
 * The lines a press adds to "Write good questions": the searches and the angles (the answers to avoid follow, fitted to the room left).
 * @param variety - what Quizmage drew
 * @param target - what the angles are for
 * @param topic - the person's topic; `""` = the assistant chooses
 */
export function varietyLines(variety: Variety, target: AngleTarget, topic: string): readonly string[] {
  const searches = variety.searches === 1 ? "1 search" : `${String(variety.searches)} searches`;
  const angles = angleLine(variety.angles, target, topic);
  return [
    `- If you can search the web, do ${searches} for fresh, less-known facts on the topic before writing; if you cannot, skip this.`,
    ...(angles === "" ? [] : [angles]),
  ];
}

/**
 * Builds a prompt with a press's lines in "Write good questions": the searches, the angles and the answers to avoid
 * (as many as the prompt's room allows). Without a draw (the site's guide) the prompt has none of them.
 * @param variety - what Quizmage drew, or `undefined`
 * @param target - what the angles are for
 * @param topic - the person's topic; `""` = the assistant chooses
 * @param build - makes the prompt with the lines for "Write good questions"
 */
export function withVariety(variety: Variety | undefined, target: AngleTarget, topic: string, build: (more: readonly string[]) => string): string {
  if (!variety) return build([]);
  const lines = varietyLines(variety, target, topic);
  return withAvoid(variety.avoid, (avoid) => build(avoid === "" ? lines : [...lines, avoid]));
}
