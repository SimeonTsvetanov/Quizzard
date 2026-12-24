// The answer to "Add a round with AI" (DECISIONS 2026-12-13): one round, read with the rules of its kind as a whole
// quiz's rounds are (convert.ts), and the new tiebreak questions after it. An answer with more rounds gives the first
// of the kind asked for and says how many were left out; the others are not read, so a problem in one of them stops
// nothing. No round of that kind is a problem for the assistant: nothing is added (code review 2026-12-13). A standard
// round keeps at most the questions asked for. Whether the tiebreak questions are as many as asked is the creator's to say.
import * as limits from "../limits.ts";
import type { Question, Quiz, Round } from "../model.ts";
import { type Env, defaultEnv } from "../ops.ts";
import { playedRounds } from "../rounds/apart.ts";
import { wantedFiles } from "../wanted.ts";
import type { PendingClip } from "./clips.ts";
import { type DraftFiles, type DraftOptions, hasError, newFiles, noteTooManyClips, readRound } from "./convert.ts";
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
  /** Questions the round had in the answer (a standard round keeps at most the number asked for). */
  readonly found: number;
  readonly issues: readonly DraftIssue[];
  readonly pictures: readonly PendingPicture[];
  readonly clips: readonly PendingClip[];
}

/** What the answer is read for: the kind asked for and how many tiebreak questions. */
export interface RoundAsk {
  readonly kind: RoundChoice;
  /** New tiebreak questions asked for; 0 = none (the tiebreak is full: any that come are left out, said). */
  readonly tiebreak: number;
  /** Questions asked for in a standard round: more are cut to it; none = as many as came. */
  readonly questions?: number;
}

/** The kind a round of the draft says it is: a missing or empty `type` is a standard round. */
function typeOf(value: unknown): string {
  return isRaw(value) && typeof value["type"] === "string" && value["type"].trim() !== "" ? value["type"].trim() : "standard";
}

/** The rounds the answer has (its tiebreak items left out), and the first of the kind asked for (`undefined` when none). */
function chosenPlace(given: readonly unknown[], apart: readonly ApartDraft[], kind: RoundChoice): { readonly index?: number; readonly played: number } {
  const skipped = new Set(apart.map((one) => one.index));
  const played = given.flatMap((_value, index) => (skipped.has(index) ? [] : [index]));
  const index = played.find((place) => typeOf(given[place]) === kind);
  return index === undefined ? { played: played.length } : { index, played: played.length };
}

/** Why no round can be read, as an error on the reading: none at all, none of the kind asked for, or no room. */
function noteNoRound(reader: Reader, place: { readonly index?: number; readonly played: number }, kind: RoundChoice, played: number): void {
  if (place.played === 0) note(reader, "error", "rounds", "no-rounds");
  else if (place.index === undefined) note(reader, "error", "rounds", "round-wrong-kind", { kind });
  else if (played >= limits.MAX_ROUNDS) note(reader, "error", "rounds", "rounds-room", { max: limits.MAX_ROUNDS, room: 0, found: 1 });
}

/** A standard round cut to the questions asked for, with only the files of the questions kept. */
function cutRound(round: Round, { pictures, clips }: DraftFiles, most: number | undefined): Pick<RoundResult, "pictures" | "clips"> & { readonly round: Round } {
  if (round.kind !== "standard" || most === undefined || round.questions.length <= most) return { round, pictures, clips };
  const questions = round.questions.slice(0, most);
  const kept = new Set(questions.flatMap((question) => [question.media?.id, question.answerMedia?.id]));
  const ids = new Set(questions.map((question) => question.id));
  return { round: { ...round, questions }, pictures: pictures.filter((picture) => kept.has(picture.id)), clips: clips.filter((clip) => ids.has(clip.questionId)) };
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
 * when it has no name) and the new tiebreak questions — a list's item of type "tiebreak", or a `tiebreak` list. A round
 * whose clips, with the files the quiz waits for already, are more than a quiz may wait for is not added.
 * @param input - the draft as parsed JSON (`readPasted` gives a list of rounds as `{ rounds }`)
 * @param quiz - the quiz the round is for
 * @param ask - the kind asked for and how many tiebreak questions
 * @param options - the words for what the draft leaves out
 * @param env - gives the ids and the registries
 */
export function roundFromDraft(input: unknown, quiz: Quiz, ask: RoundAsk, options: DraftOptions, env: Env = defaultEnv): RoundResult {
  const reader: Reader = { issues: [], place: {} };
  const none = { tiebreak: [], leftOut: 0, found: 0, pictures: [], clips: [] };
  if (!isRaw(input)) {
    note(reader, "error", "", "not-object");
    return { ...none, issues: reader.issues };
  }
  const given = listOf(reader, input["rounds"], "rounds");
  const apart = apartDrafts(given, env);
  const place = chosenPlace(given, apart, ask.kind);
  const played = playedRounds(quiz, env.registries.rounds).length;
  noteNoRound(reader, place, ask.kind, played);
  const files = newFiles();
  const index = hasError(reader.issues) ? undefined : place.index;
  const read = index === undefined ? undefined : readRound(reader, given[index], index, played + 1, options, env, files);
  const tiebreak = newTiebreak(reader, input, apart, ask, env);
  if (!read || hasError(reader.issues)) return { ...none, issues: reader.issues };
  const cut = cutRound(read, files, ask.questions);
  // Counted after the cut: the files of questions that are not kept ask for nothing.
  noteTooManyClips(reader, "rounds", cut.clips.length, wantedFiles(quiz, env.registries).length);
  if (hasError(reader.issues)) return { ...none, issues: reader.issues };
  return { ...cut, tiebreak, leftOut: place.played - 1, found: read.questions.length, issues: reader.issues };
}
