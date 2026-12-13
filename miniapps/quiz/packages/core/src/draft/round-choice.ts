// "Add a round with AI" (DECISIONS 2026-12-13): the one round a person asks for — its kind and that kind's settings,
// whose first values are the round kind's own (the ones "Add round" gives a new round by hand) — and, once the
// assistant's round is read, those settings put on it in code: whatever the assistant wrote for a time, a prize or a
// bonus, the round gets what the person chose.
import * as limits from "../limits.ts";
import type { Round } from "../model.ts";
import { cleanSeconds, without } from "../ops.ts";
import type { Registries } from "../registries.ts";
import { LAUGH_FIRST_DEFAULT, LAUGH_SECOND_DEFAULT, TASK_POINTS_DEFAULT } from "../rounds/tasks.ts";
import type { SpecialChoice } from "./guide.ts";

/** The kinds of round "Add a round with AI" writes: the standard round and every special one. */
export type RoundChoice = "standard" | SpecialChoice;

/** The kinds in the order "Add round" lists them, the standard round first. */
export const ROUND_CHOICES: readonly RoundChoice[] = ["standard", "pyramid", "safe", "laugh", "task"];

/** Questions of a new standard round until the person chooses another number (the AI forms' first choice). */
export const ROUND_QUESTIONS_DEFAULT = 6;

/** The settings of the one new round, by its kind: only what its own editor has. */
export type RoundSettings =
  | { readonly kind: "standard"; readonly questions: number; readonly seconds: number; readonly points: number }
  | { readonly kind: "pyramid"; readonly seconds: number }
  | { readonly kind: "safe"; readonly seconds: number; readonly bonus: number }
  | { readonly kind: "laugh"; readonly seconds: number; readonly first: number; readonly second: number }
  | { readonly kind: "task"; readonly seconds: number; readonly points: number };

/**
 * Whether a value is one of the kinds "Add a round with AI" writes.
 * @param value - a stored or chosen value
 */
export function isRoundChoice(value: unknown): value is RoundChoice {
  return ROUND_CHOICES.some((one) => one === value);
}

/**
 * The settings a new round of a kind starts with: its kind's time and own numbers, as "Add round" gives them.
 * @param kind - the kind of round
 * @param registries - the round kinds
 */
export function roundDefaults(kind: RoundChoice, registries: Registries): RoundSettings {
  const shape = registries.rounds.get(kind)?.shape;
  const seconds = shape?.seconds ?? limits.DEFAULT_SECONDS;
  const data = shape?.defaultData?.() ?? {};
  const value = (key: string, fallback: number): number => (typeof data[key] === "number" ? data[key] : fallback);
  switch (kind) {
    case "standard":
      return { kind, questions: ROUND_QUESTIONS_DEFAULT, seconds: limits.DEFAULT_SECONDS, points: limits.DEFAULT_POINTS };
    case "pyramid":
      return { kind, seconds };
    case "safe":
      return { kind, seconds, bonus: value("bonus", limits.SAFE_BONUS_DEFAULT) };
    case "laugh":
      return { kind, seconds, first: value("first", LAUGH_FIRST_DEFAULT), second: value("second", LAUGH_SECOND_DEFAULT) };
    case "task":
      return { kind, seconds, points: value("points", TASK_POINTS_DEFAULT) };
    default:
      return kind satisfies never;
  }
}

/** The numbers a special round keeps in its own data, from its settings (whole, 0–20). */
function dataOf(settings: RoundSettings): Readonly<Record<string, number>> {
  const whole = (value: number): number => limits.clamp(Math.round(value), limits.ROUND_VALUE_MIN, limits.ROUND_VALUE_MAX);
  switch (settings.kind) {
    case "safe":
      return { bonus: limits.clamp(Math.round(settings.bonus), limits.SAFE_BONUS_MIN, limits.SAFE_BONUS_MAX) };
    case "laugh":
      return { first: whole(settings.first), second: whole(settings.second) };
    case "task":
      return { points: whole(settings.points) };
    case "standard":
    case "pyramid":
      return {};
    default:
      return settings satisfies never;
  }
}

/**
 * The round with the settings the person chose: its time (and a standard round's points per question) as its
 * defaults — a standard round's questions keep no time or points of their own — a special round's own numbers in its data and — where its points follow them — in its question. A question of
 * a special round keeps no time of its own: the time chosen is each question's. The same round when it is of another
 * kind than the settings (the assistant wrote another kind: its own values stay).
 * @param round - the round as read from the assistant's answer
 * @param settings - what the person chose
 * @param registries - the round kinds
 */
export function withRoundSettings(round: Round, settings: RoundSettings, registries: Registries): Round {
  if (round.kind !== settings.kind) return round;
  const seconds = cleanSeconds(settings.seconds);
  if (settings.kind === "standard") {
    // Every question plays with the chosen time and points: a "hard" one the assistant gave 2 points and 45 s would
    // be worth less than the easy ones when 3 were chosen (code review 2026-12-13).
    const points = { ...round.defaults.points, value: limits.clamp(Math.round(settings.points), 0, limits.MAX_POINTS) };
    const questions = round.questions.map((question) => without(without(question, "seconds"), "points"));
    return { ...round, defaults: { ...round.defaults, seconds, points }, questions };
  }
  const kind = registries.rounds.get(round.kind);
  const data = dataOf(settings);
  const questions = round.questions.map((question) => without(question, "seconds"));
  const next: Round = { ...round, defaults: { ...round.defaults, seconds }, questions, ...(Object.keys(data).length > 0 ? { data: { ...round.data, ...data } } : {}) };
  if (kind?.shape?.pointsFollowRound !== true || !kind.maxPoints) return next;
  const points = { value: kind.maxPoints(next) };
  return { ...next, questions: next.questions.map((question) => ({ ...question, points })) };
}
