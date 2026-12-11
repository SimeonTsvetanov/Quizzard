// A round's name as the creator shows it: the name typed, or — while it is empty — "Round 2" (the tiebreak's
// "Tiebreak"), as an empty quiz name shows "Quiz without a name" (audit 2026-12-11, A-09). Only shown: the round keeps
// its empty name until the person types one.
import { type Quiz, type Round, isApart, playedRounds } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";

/**
 * The name a round stands for when it has none: "Round n" by its place among the played rounds, "Tiebreak" for the
 * tiebreak (its name in the app's language).
 * @param app - the mounted creator
 * @param quiz - the quiz the round is in
 * @param round - the round
 */
export function fallbackRoundName(app: App, quiz: Quiz, round: Round): string {
  if (isApart(round, app.env.registries.rounds)) return app.t("tiebreak.name");
  const index = playedRounds(quiz, app.env.registries.rounds).findIndex((one) => one.id === round.id);
  return app.t("round.defaultName", { n: Math.max(index, 0) + 1 });
}

/**
 * The round's name to show and to read out: its own, or {@link fallbackRoundName} while that is empty.
 * @param app - the mounted creator
 * @param quiz - the quiz the round is in
 * @param round - the round
 */
export function shownRoundName(app: App, quiz: Quiz, round: Round): string {
  return round.name.trim() === "" ? fallbackRoundName(app, quiz, round) : round.name;
}
