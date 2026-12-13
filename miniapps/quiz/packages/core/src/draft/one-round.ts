// The answer to "Add a round with AI" (DECISIONS 2026-12-13): one round, read with the rules of its kind as a whole
// quiz's rounds are (convert.ts), and the new tiebreak questions after it. An answer with more rounds gives one — the
// first of the kind asked for, else its first — and says how many were left out; the others are not read, so a
// problem in one of them stops nothing. Whether the tiebreak questions are as many as asked is the creator's to say.
import * as limits from "../limits.ts";
import type { Question, Quiz, Round } from "../model.ts";
import { type Env, defaultEnv } from "../ops.ts";
import { playedRounds } from "../rounds/apart.ts";
import { type DraftOptions, hasError, newPictures, readRound } from "./convert.ts";
import type { DraftIssue } from "./issue.ts";
import type { PendingPicture } from "./pictures.ts";
import { type Raw, type Reader, isRaw, listOf, note } from "./reader.ts";
import type { RoundChoice } from "./round-choice.ts";
import { type ApartDraft, TIEBREAK_DRAFT_NAME, apartDrafts, ignoreTiebreak, quizTiebreak } from "./tiebreak.ts";

/** The result of {@link roundFromDraft}: the new round when nothing stops it, and what came with it. */
export interface RoundResult {
  readonly round?: Round;
  /** The new tiebreak questions, at most as many as were asked for. */
  readonly tiebreak: readonly Question[];
  /** Rounds of the answer that were left out: only one is added. */
  readonly leftOut: number;
  /** The round added is of another kind than the one asked for (no round of that kind came). */
  readonly isOtherKind: boolean;
  readonly issues: readonly DraftIssue[];
  readonly pictures: readonly PendingPicture[];
}

/** What the answer is read for: the kind asked for and how many tiebreak questions. */
export interface RoundAsk {
  readonly kind: RoundChoice;
  /** New tiebreak questions asked for; 0 = none (the tiebreak is full: any that come are left out, said). */
  readonly tiebreak: number;
}

/** The kind a round of the draft says it is: a missing or empty `type` is a standard round. */
function typeOf(value: unknown): string {
  return isRaw(value) && typeof value["type"] === "string" && value["type"].trim() !== "" ? value["type"].trim() : "standard";
}

/** The round to take: the first played one of the kind asked for, else the first played one; `undefined` when none. */
function chosenPlace(given: readonly unknown[], apart: readonly ApartDraft[], kind: RoundChoice): { readonly index: number; readonly played: number } | undefined {
  const skipped = new Set(apart.map((one) => one.index));
  const played = given.flatMap((_value, index) => (skipped.has(index) ? [] : [index]));
  const index = played.find((place) => typeOf(given[place]) === kind) ?? played[0];
  return index === undefined ? undefined : { index, played: played.length };
}

/** The new tiebreak questions: wherever the answer put them, no more than asked; all of them left out when none were. */
function newTiebreak(reader: Reader, input: Raw, apart: readonly ApartDraft[], ask: RoundAsk, env: Env): readonly Question[] {
  if (ask.tiebreak <= 0) {
    ignoreTiebreak(reader, input, apart);
    return [];
  }
  return (quizTiebreak(reader, input, apart, TIEBREAK_DRAFT_NAME, env, true)?.questions ?? []).slice(0, ask.tiebreak);
}

/**
 * Reads an assistant's answer to "Add a round with AI": one round for the quiz (named "Round n" after its played ones
 * when it has no name) and the new tiebreak questions — a list's item of type "tiebreak", or a `tiebreak` list.
 * @param input - the draft as parsed JSON (`readPasted` gives a list of rounds as `{ rounds }`)
 * @param quiz - the quiz the round is for
 * @param ask - the kind asked for and how many tiebreak questions
 * @param options - the words for what the draft leaves out
 * @param env - gives the ids and the registries
 */
export function roundFromDraft(input: unknown, quiz: Quiz, ask: RoundAsk, options: DraftOptions, env: Env = defaultEnv): RoundResult {
  const reader: Reader = { issues: [], place: {} };
  const none = { tiebreak: [], leftOut: 0, isOtherKind: false, pictures: [] };
  if (!isRaw(input)) {
    note(reader, "error", "", "not-object");
    return { ...none, issues: reader.issues };
  }
  const given = listOf(reader, input["rounds"], "rounds");
  const apart = apartDrafts(given, env);
  const place = chosenPlace(given, apart, ask.kind);
  const played = playedRounds(quiz, env.registries.rounds).length;
  if (!place) note(reader, "error", "rounds", "no-rounds");
  else if (played >= limits.MAX_ROUNDS) note(reader, "error", "rounds", "rounds-room", { max: limits.MAX_ROUNDS, room: 0, found: 1 });
  const pictures = newPictures();
  const round = place && !hasError(reader.issues) ? readRound(reader, given[place.index], place.index, played + 1, options, env, pictures) : undefined;
  const tiebreak = newTiebreak(reader, input, apart, ask, env);
  if (!round || !place || hasError(reader.issues)) return { ...none, issues: reader.issues };
  return { round, tiebreak, leftOut: place.played - 1, isOtherKind: round.kind !== ask.kind, issues: reader.issues, pictures: pictures.list };
}
