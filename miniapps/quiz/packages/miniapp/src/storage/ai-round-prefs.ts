// What "Add a round with AI" remembers (screens/ai/round-form.ts): the kind of round chosen last and, for each kind,
// the settings chosen for it — read back through a check, so an odd or hand-made value never reaches the form. Loaded
// with the AI window (it reads the draft door); the many-rounds choices an older form kept stay where they were, for
// "Make a quiz with AI" (storage/ai-prefs.ts), and are never read here.
import { MAX_SECONDS, ROUND_VALUE_MAX, ROUND_VALUE_MIN } from "@simeonts/quizzard-quiz-core";
import { ROUND_CHOICES, type RoundChoice, type RoundSettings, isRoundChoice } from "@simeonts/quizzard-quiz-core/draft";
import { PER_ROUND, POINTS, SECONDS, isQuestionTime } from "./ai-prefs.ts";

/** The mini-app's own small preferences (contract `storage.prefs`). */
interface Prefs {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): boolean;
}

const ROUND = "ai.round";

/** Times of a round that is one screen with one long timer (Make the quizmaster laugh, a free game), in seconds; any other
 * half minute up to 10 min is typed under "Custom…". */
export const ROUND_MINUTES: readonly number[] = [60, 90, 120, 180, 240, 300, 420, 600];
/** A one-screen round's time moves in half minutes (core: 30–600 in steps of 30). */
export const ROUND_TIME_STEP = 30;

/** Kinds whose time is the whole round's, in half minutes; the others' is each question's, in seconds. */
const ROUND_TIMED: ReadonlySet<RoundChoice> = new Set(["laugh", "task"]);

/**
 * Whether a kind's time is the whole round's (typed in minutes) rather than each question's (typed in seconds).
 * @param kind - the kind of round
 */
export const isRoundTimed = (kind: RoundChoice): boolean => ROUND_TIMED.has(kind);

/**
 * A time a kind's form keeps: listed or typed, within the quiz's limits.
 * @param kind - the kind of round
 * @param value - the kept value
 */
export function timeFits(kind: RoundChoice, value: unknown): value is number {
  if (!isRoundTimed(kind)) return isQuestionTime(value);
  return typeof value === "number" && Number.isInteger(value) && value >= ROUND_TIME_STEP && value <= MAX_SECONDS && value % ROUND_TIME_STEP === 0;
}
/** A prize, a bonus or the most points a team can get: the whole numbers a special round keeps. */
export const ROUND_VALUES: readonly number[] = Array.from({ length: ROUND_VALUE_MAX - ROUND_VALUE_MIN + 1 }, (_unused, index) => ROUND_VALUE_MIN + index);

/** The choices of each setting of a kind, in the order the form shows them. */
export const ROUND_FIELDS: Readonly<Record<RoundChoice, Readonly<Record<string, readonly number[]>>>> = {
  standard: { questions: PER_ROUND, seconds: SECONDS, points: POINTS },
  pyramid: { seconds: SECONDS },
  safe: { seconds: SECONDS, bonus: ROUND_VALUES },
  laugh: { seconds: ROUND_MINUTES, first: ROUND_VALUES, second: ROUND_VALUES },
  task: { seconds: ROUND_MINUTES, points: ROUND_VALUES },
};

/** The kind chosen last and every kind's settings. */
export interface KeptRound {
  readonly kind: RoundChoice;
  readonly settings: Readonly<Record<RoundChoice, RoundSettings>>;
}

/** A kept number when it is one of a setting's choices, else the fallback. */
function numberIn(raw: Readonly<Record<string, unknown>>, key: string, list: readonly number[], fallback: number): number {
  const value = raw[key];
  return typeof value === "number" && list.includes(value) ? value : fallback;
}

/**
 * One kind's settings from kept or chosen values, each checked against its choices; anything missing or odd takes the
 * value of `start`.
 * @param kept - the values, by their names in the settings
 * @param start - the kind's settings to fall back on
 */
export function checkedSettings(kept: unknown, start: RoundSettings): RoundSettings {
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return start;
  const raw = kept as Readonly<Record<string, unknown>>;
  const fields = ROUND_FIELDS[start.kind];
  const pick = (key: string, fallback: number): number => {
    if (key !== "seconds") return numberIn(raw, key, fields[key] ?? [], fallback);
    const value = raw[key];
    return timeFits(start.kind, value) ? value : fallback;
  };
  switch (start.kind) {
    case "standard":
      return { kind: "standard", questions: pick("questions", start.questions), seconds: pick("seconds", start.seconds), points: pick("points", start.points) };
    case "pyramid":
      return { kind: "pyramid", seconds: pick("seconds", start.seconds) };
    case "safe":
      return { kind: "safe", seconds: pick("seconds", start.seconds), bonus: pick("bonus", start.bonus) };
    case "laugh":
      return { kind: "laugh", seconds: pick("seconds", start.seconds), first: pick("first", start.first), second: pick("second", start.second) };
    case "task":
      return { kind: "task", seconds: pick("seconds", start.seconds), points: pick("points", start.points) };
    default:
      return start satisfies never;
  }
}

/**
 * The kind chosen last (Standard when none) and each kind's settings as kept; what is missing or odd takes the kind's
 * first value.
 * @param prefs - the mini-app's preferences
 * @param defaults - a kind's first settings (core `roundDefaults`)
 */
export function readRoundPrefs(prefs: Prefs, defaults: (kind: RoundChoice) => RoundSettings): KeptRound {
  const kept = prefs.get<unknown>(ROUND, null);
  const raw = typeof kept === "object" && kept !== null && !Array.isArray(kept) ? (kept as Readonly<Record<string, unknown>>) : {};
  const stored = typeof raw["settings"] === "object" && raw["settings"] !== null ? (raw["settings"] as Readonly<Record<string, unknown>>) : {};
  const settings = Object.fromEntries(ROUND_CHOICES.map((kind) => [kind, checkedSettings(stored[kind], defaults(kind))])) as Record<RoundChoice, RoundSettings>; // because every kind of ROUND_CHOICES is a key
  return { kind: isRoundChoice(raw["kind"]) ? raw["kind"] : "standard", settings };
}

/**
 * Keeps the kind chosen and every kind's settings.
 * @param prefs - the mini-app's preferences
 * @param kept - what the form shows now
 */
export function writeRoundPrefs(prefs: Prefs, kept: KeptRound): void {
  prefs.set(ROUND, kept);
}
