// The tiebreak questions of a draft (TIEBREAK-PLAN §3.3): the quiz's `tiebreak` list — or a round of type
// "tiebreak" an assistant put in `rounds` — read into the tiebreak round (convert.ts calls it), and the answer
// of "Write tiebreak questions with AI" (`tiebreakFromDraft`). It never stops a quiz: a question that cannot be
// played is left out with a `fixed` note; whether there are enough is the creator's check (the person asked
// for them), not the reader's.
import { normalizeNumber } from "../answers/number-text.ts";
import type { IdSource } from "../ids.ts";
import * as limits from "../limits.ts";
import type { Answer, Question, Quiz, Round } from "../model.ts";
import type { Env } from "../ops.ts";
import { tiebreakOf } from "../rounds/apart.ts";
import { TIEBREAK_KIND, TIEBREAK_SECONDS } from "../rounds/tiebreak.ts";
import { isBlankTiebreakQuestion } from "../tiebreak-ops.ts";
import { standardAnswer } from "./answers.ts";
import type { DraftIssue } from "./issue.ts";
import { ANSWER_PICTURE_NAMES, PICTURE_NAMES, PROMPT_NAMES, type Raw, type Reader, isRaw, listOf, note, pick, textOf } from "./reader.ts";

/** The tiebreak's name when the caller gives none (the creator renames it in the quiz's language). */
export const TIEBREAK_DRAFT_NAME = "Tiebreak";

/** The names a tiebreak question's number may have: the documented `number` first. */
const NUMBER_NAMES = ["number", "a", "answer"];
/** The one way a draft writes a number in a text: digits with a dot for decimals ("8848.86"). */
const DOT_DECIMAL = /^-?\d+(?:\.\d+)?$/;
/**
 * A text that is meant as a number — a sign, then digits and separators (`\s` takes no-break and thin spaces
 * too) with one digit at least (`hasDigit`) — and so is not an open answer. One class with `+`, never two
 * around a `\d`: that pattern backtracks for seconds on a long run of digits (a paste may be 1,000,000 characters).
 */
const NUMBER_LIKE = /^[-+\u2212]?[\d\s.,]+$/;
const HAS_DIGIT = /\d/;
/** Longer than this, a text is no number a person types (the creator's field takes 32 characters). */
const NUMBER_TEXT_MAX = 32;
/** Fields a tiebreak question does not use (their names, the field said): no pictures, no audio or video, no points, the shootout's own time. */
const UNUSED: readonly (readonly [readonly string[], string])[] = [[PICTURE_NAMES, "picture"], [ANSWER_PICTURE_NAMES, "answerPicture"], [["audio"], "audio"], [["video"], "video"], [["seconds"], "seconds"], [["points"], "points"], [["pointsNote"], "pointsNote"]];

/** A round of the draft's `rounds` whose type stands apart, and where it was. */
export interface ApartDraft {
  readonly value: Raw;
  readonly index: number;
}

/**
 * The rounds of a draft's `rounds` whose type stands apart (a tiebreak), with their places: the played rounds
 * are counted without them, and the caller decides what becomes of them.
 * @param given - the draft's `rounds`
 * @param env - gives the round kinds
 */
export function apartDrafts(given: readonly unknown[], env: Env): readonly ApartDraft[] {
  return given.flatMap((value, index) => (isRaw(value) && typeof value["type"] === "string" && env.registries.rounds.get(value["type"].trim())?.apart === true ? [{ value, index }] : []));
}

/**
 * Runs a reading whose problems never stop the quiz: everything it notes is reported as `fixed` (the
 * question it was about is left out).
 */
function quietly<T>(reader: Reader, read: (inner: Reader) => T): T {
  const inner: Reader = { issues: [], place: reader.place };
  const made = read(inner);
  for (const issue of inner.issues) reader.issues.push({ ...issue, level: "fixed" });
  return made;
}

/** A number as a draft writes it: a JSON number, or a text with a dot for decimals; `null` otherwise. */
function readNumber(given: unknown): number | null {
  if (typeof given === "number") return Number.isFinite(given) ? given : null;
  if (typeof given !== "string" || !DOT_DECIMAL.test(given.trim())) return null;
  const value = Number(given.trim());
  return Number.isFinite(value) ? value : null;
}

/** A Number answer: the number brought into range and to 3 decimals (said when it changed), and its unit. */
function numberAnswer(reader: Reader, raw: Raw, given: unknown, path: string, field: string): Answer | undefined {
  const read = readNumber(given);
  if (read === null) {
    note(reader, "error", `${path}.${field}`, "number-invalid");
    return undefined;
  }
  const value = normalizeNumber(read);
  if (value !== read) note(reader, "fixed", `${path}.${field}`, "number-out-of-range", { value: read, min: -limits.NUMBER_MAX_ABS, max: limits.NUMBER_MAX_ABS, decimals: limits.NUMBER_DECIMALS, used: value });
  const unit = textOf(reader, raw["unit"], `${path}.unit`, limits.NUMBER_UNIT_MAX);
  return { type: "number", value, ...(unit === "" ? {} : { unit }) };
}

/** Whether a text is meant as a number (see {@link NUMBER_LIKE}); a long one never is, and is not scanned. */
function isNumberText(text: string): boolean {
  return text.length <= NUMBER_TEXT_MAX && NUMBER_LIKE.test(text) && HAS_DIGIT.test(text);
}

/**
 * A tiebreak question's answer: a Number when it gives one (`number`, or an `a` that is a number), else
 * any answer a standard round takes — by hand every answer type is allowed in the tiebreak too.
 */
function tiebreakAnswer(reader: Reader, raw: Raw, path: string, ids: IdSource): Answer | undefined {
  const given = pick(raw, NUMBER_NAMES);
  const hasNumber = raw["number"] !== undefined && raw["number"] !== null;
  const isNumber = typeof given === "number" || (typeof given === "string" && isNumberText(given.trim()));
  if (hasNumber || isNumber) return numberAnswer(reader, raw, given, path, hasNumber ? "number" : "a");
  return standardAnswer(reader, raw, path, ids);
}

/** Notes the fields a tiebreak question does not use: pictures and clips, its own time and points. */
function ignoreUnused(reader: Reader, raw: Raw, path: string): void {
  for (const [names, field] of UNUSED) {
    if (pick(raw, names) !== undefined) note(reader, "fixed", `${path}.${field}`, "field-ignored", { field, type: TIEBREAK_KIND });
  }
}

/** One tiebreak question; `undefined` (and the reason) when it cannot be played. */
function tiebreakQuestion(reader: Reader, value: unknown, path: string, ids: IdSource): Question | undefined {
  if (!isRaw(value)) {
    note(reader, "error", path, "wrong-type", { expected: "an object with \"q\" and \"number\"" });
    return undefined;
  }
  const prompt = textOf(reader, pick(value, PROMPT_NAMES), `${path}.q`, limits.PROMPT_MAX);
  if (prompt === "") note(reader, "error", `${path}.q`, "question-no-text");
  const answer = tiebreakAnswer(reader, value, path, ids);
  ignoreUnused(reader, value, path);
  if (prompt === "" || !answer) return undefined;
  const explanation = textOf(reader, value["explanation"], `${path}.explanation`, limits.EXPLANATION_MAX);
  const hostNote = textOf(reader, value["note"], `${path}.note`, limits.HOST_NOTE_MAX);
  return { id: ids(), kind: "text", prompt, answer, ...(explanation === "" ? {} : { explanation }), ...(hostNote === "" ? {} : { note: hostNote }) };
}

/**
 * Reads a list of tiebreak questions into the tiebreak round: questions past 50 and those that cannot
 * be played are left out (each said, `fixed`). `undefined` when nothing is left, the list is absent or
 * not a list, or the kind is not registered.
 * @param reader - the reading (its place is kept: a round of `rounds` names its number)
 * @param value - what the draft holds
 * @param path - where the list is: `tiebreak` or `rounds[2].questions`
 * @param name - the round's name
 * @param env - gives the ids and the registries
 */
export function readTiebreak(reader: Reader, value: unknown, path: string, name: string, env: Env): Round | undefined {
  if (value === undefined || value === null || !env.registries.rounds.get(TIEBREAK_KIND)) return undefined;
  if (!Array.isArray(value)) {
    note(reader, "fixed", path, "wrong-type", { expected: "a list" });
    return undefined;
  }
  const max = limits.MAX_QUESTIONS_PER_ROUND;
  if (value.length > max) note(reader, "fixed", path, "too-many-questions", { max, found: value.length });
  const questions = (value as readonly unknown[]).slice(0, max).flatMap((one, index) => {
    const inner: Reader = { issues: reader.issues, place: { ...reader.place, question: index + 1 } };
    return quietly(inner, (quiet) => tiebreakQuestion(quiet, one, `${path}[${String(index)}]`, env.ids)) ?? [];
  });
  if (questions.length === 0) return undefined;
  const defaults = { seconds: TIEBREAK_SECONDS, points: { value: limits.DEFAULT_POINTS }, questionKind: "text", answerType: "open" };
  return { id: env.ids(), kind: TIEBREAK_KIND, name: limits.cut(name, limits.ROUND_NAME_MAX), defaults, questions };
}

/**
 * The quiz's tiebreak: its `tiebreak` list, else the first round of type "tiebreak" an assistant put in
 * `rounds` (moved, said — unless that is where it was asked for: new rounds bring theirs as the list's last
 * item); any other such round is left out (said) — never two.
 * @param reader - the reading
 * @param input - the draft
 * @param apart - the rounds of `rounds` whose type stands apart, in order
 * @param name - the tiebreak's name
 * @param env - gives the ids and the registries
 * @param isRoundAsked - a round of type "tiebreak" is the asked place (Add a round with AI): no "moved" note
 */
export function quizTiebreak(reader: Reader, input: Raw, apart: readonly ApartDraft[], name: string, env: Env, isRoundAsked = false): Round | undefined {
  const list = input["tiebreak"];
  const hasList = Array.isArray(list) && list.length > 0;
  // `[]` is no tiebreak, as no list is: a round in `rounds` may still bring one.
  let made = Array.isArray(list) && !hasList ? undefined : readTiebreak(reader, list, "tiebreak", name, env);
  apart.forEach((one, order) => {
    const inner: Reader = { issues: reader.issues, place: { round: one.index + 1 } };
    const path = `rounds[${String(one.index)}]`;
    if (hasList || order > 0) {
      note(inner, "fixed", path, "tiebreak-twice");
      return;
    }
    if (!isRoundAsked) note(inner, "fixed", path, "tiebreak-moved");
    made = readTiebreak(inner, one.value["questions"], `${path}.questions`, name, env);
  });
  return made;
}

/**
 * Leaves out the tiebreak questions an answer brings where none were asked (a new round for a quiz whose tiebreak is full): a
 * `tiebreak` list and every round of type "tiebreak", each said.
 * @param reader - the reading
 * @param input - the draft
 * @param apart - the rounds of `rounds` whose type stands apart
 */
export function ignoreTiebreak(reader: Reader, input: Raw, apart: readonly ApartDraft[]): void {
  const list = input["tiebreak"];
  if (Array.isArray(list) && list.length > 0) note(reader, "fixed", "tiebreak", "tiebreak-ignored");
  for (const one of apart) note({ issues: reader.issues, place: { round: one.index + 1 } }, "fixed", `rounds[${String(one.index)}]`, "tiebreak-ignored");
}

/** The result of {@link tiebreakFromDraft}: the new tiebreak questions when nothing stops them. */
export interface TiebreakResult {
  readonly questions?: readonly Question[];
  readonly issues: readonly DraftIssue[];
}

/** The tiebreak questions wherever the assistant put them: `questions` (asked), a `tiebreak` list, or the round or rounds it wrote. */
function tiebreakList(reader: Reader, input: Raw): readonly unknown[] {
  const list = input["tiebreak"];
  if (Array.isArray(list) && list.length > 0) return list;
  const holders = Array.isArray(input["questions"]) ? [input] : listOf(reader, input["rounds"], "rounds").filter(isRaw);
  return holders.flatMap((holder) => (Array.isArray(holder["questions"]) ? (holder["questions"] as readonly unknown[]) : []));
}

/**
 * Reads the questions an assistant wrote for a quiz's tiebreak ("Write tiebreak questions with AI"): each as a
 * whole quiz's are read (one that cannot be played is left out, said), and no more than the tiebreak has room
 * for — its empty questions are places to fill (core `fillTiebreak`), not taken room. Whether they are as many
 * as were asked is the creator's check.
 * @param input - the draft as parsed JSON (`readPasted` gives `{ "questions" }` as `{ rounds: [{ questions }] }`)
 * @param quiz - the quiz they are for
 * @param env - gives the ids and the registries
 */
export function tiebreakFromDraft(input: unknown, quiz: Quiz, env: Env): TiebreakResult {
  const reader: Reader = { issues: [], place: {} };
  if (!isRaw(input)) {
    note(reader, "error", "", "not-object");
    return { issues: reader.issues };
  }
  const list = tiebreakList(reader, input);
  const max = limits.MAX_QUESTIONS_PER_ROUND;
  const room = max - (tiebreakOf(quiz, env.registries.rounds)?.questions.filter((one) => !isBlankTiebreakQuestion(one)).length ?? 0);
  if (list.length === 0) note(reader, "error", "questions", "no-questions");
  if (list.length > room) note(reader, "error", "questions", "questions-room", { max, room, found: list.length });
  const made = readTiebreak(reader, list.slice(0, Math.max(0, room)), "questions", TIEBREAK_DRAFT_NAME, env);
  // Every one left out (each said, `fixed`): the assistant must write them again.
  if (!made && list.length > 0 && list.length <= room) note(reader, "error", "questions", "tiebreak-few", { expected: list.length, found: 0 });
  if (!made || reader.issues.some((issue) => issue.level === "error")) return { issues: reader.issues };
  return { questions: made.questions, issues: reader.issues };
}
