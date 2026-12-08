// Playing alone (SOLO-SPEC S3–S5): what one person gave on the slide, whether it is right, and the round's
// points from the marks. Pure and free of Zod: the player and the exported one-file quiz import it through
// `play.ts`. The game keeps the answers and marks; these functions only read them.
import { effectivePoints } from "./effective.ts";
import type { Question, Round } from "./model.ts";
import { normalizeNumber, parseNumber } from "./answers/number-text.ts";
import { isChoiceAnswer, isOpenAnswer, isTrueFalseAnswer, numberValue } from "./answers/shapes.ts";
import { digitOf } from "./answers/special-shapes.ts";
import type { Registry } from "./registry.ts";
import type { RoundKind } from "./rounds/round-kind.ts";
import { scoreEntryOf } from "./round-points.ts";

/** What the person gave for one question, by its answer type. A typed number is kept as typed. */
export type Given =
  | { readonly type: "choice"; readonly picked: readonly string[] }
  | { readonly type: "trueFalse"; readonly value: boolean }
  | { readonly type: "open"; readonly text: string }
  | { readonly type: "number"; readonly text: string }
  | { readonly type: "digit"; readonly digit: number };

/** A question's mark. */
export type Mark = "right" | "wrong";

/**
 * The app's verdict on one answer: fixed for a tapped answer and for a typed one left empty (S3); else a
 * proposal for the person, who decides (S4) — "right" on a perfect match, never "wrong".
 */
export type Judgement =
  | { readonly fixed: true; readonly mark: Mark }
  | { readonly fixed: false; readonly proposed: "right" | undefined };

/** What judging needs besides the answers: the quiz's language (a typed number is read in it) and the round kinds. */
export interface SoloRules {
  readonly lang: string;
  /** The round kinds; left out = the built-in ones. */
  readonly rounds?: Pick<Registry<RoundKind>, "get">;
}

/** The answers given, by question id. */
export type GivenAnswers = Readonly<Record<string, Given>>;
/** The person's own marks of typed answers (`true` = right), by question id. */
export type OwnMarks = Readonly<Record<string, boolean>>;

const ANSWERABLE: ReadonlySet<string> = new Set<Given["type"]>(["choice", "trueFalse", "open", "number", "digit"]);
const WRONG: Judgement = { fixed: true, mark: "wrong" };

/**
 * Whether the person answers the question on the slide: its answer type is one of {@link Given}'s.
 * @param question - any question
 */
export function isAnswerable(question: Question): boolean {
  return ANSWERABLE.has(question.answer.type);
}

/**
 * A record's own value: a question id such as "constructor" never reads an inherited one (records come from saved games).
 * @param record - answers or marks by question id; left out = none
 * @param id - the question
 */
export function ownValue<T>(record: Readonly<Record<string, T>> | undefined, id: string): T | undefined {
  return record !== undefined && Object.hasOwn(record, id) ? record[id] : undefined;
}

/** A typed answer as compared: Unicode NFC, case folded the same in every locale, spaces trimmed and collapsed. */
function folded(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** A tapped answer's fixed mark. */
function fixedMark(isRight: boolean): Judgement {
  return isRight ? { fixed: true, mark: "right" } : WRONG;
}

/** All or nothing (S3): the picked options are exactly the right ones; nothing picked is wrong. */
function isRightChoice(question: Question, picked: readonly string[]): boolean {
  const { answer } = question;
  if (!isChoiceAnswer(answer) || picked.length === 0) return false;
  const chosen = new Set(picked);
  return chosen.size === answer.correct.length && answer.correct.every((id) => chosen.has(id));
}

/** Whether a typed text matches the question's answer perfectly; `false` also when there is nothing to match. */
function isPerfectMatch(question: Question, text: string, lang: string): boolean {
  const { answer } = question;
  if (isOpenAnswer(answer)) return folded(text) === folded(answer.text) && folded(answer.text) !== "";
  const right = numberValue(answer);
  const typed = parseNumber(text, lang);
  return right !== null && typed !== null && normalizeNumber(typed) === normalizeNumber(right);
}

/**
 * Judges what the person gave for a question (S3, S4). Tapped answers (`choice`, `trueFalse`, `digit`) are
 * fixed; a Safe question without a digit is never right. A typed answer (`open`, `number`) missing or empty
 * is fixed wrong; with text it is the person's to mark, with "right" proposed only on a perfect match.
 * Nothing given, or a given of another type, counts as nothing given.
 * @param question - the question
 * @param given - what the person gave, if anything
 * @param rules - the quiz's language
 * @returns for a question that is not answerable: not fixed, nothing proposed
 */
export function judge(question: Question, given: Given | undefined, rules: SoloRules): Judgement {
  const type = question.answer.type;
  if (!isAnswerable(question)) return { fixed: false, proposed: undefined };
  if (given?.type !== type) return WRONG;
  switch (given.type) {
    case "choice":
      return fixedMark(isRightChoice(question, given.picked));
    case "trueFalse":
      return fixedMark(isTrueFalseAnswer(question.answer) && question.answer.correct === given.value);
    case "digit":
      return fixedMark(digitOf(question.answer) === given.digit);
    case "open":
    case "number":
      if (given.text.trim() === "") return WRONG;
      return { fixed: false, proposed: isPerfectMatch(question, given.text, rules.lang) ? "right" : undefined };
  }
}

/**
 * The mark that counts: the app's fixed mark, else the person's own, else the app's proposal.
 * @param question - the question
 * @param given - what the person gave, if anything
 * @param own - the person's own mark (`true` = right), if any
 * @param rules - the quiz's language
 * @returns `undefined` while a typed answer still needs the person's mark
 */
export function finalMark(question: Question, given: Given | undefined, own: boolean | undefined, rules: SoloRules): Mark | undefined {
  const judgement = judge(question, given, rules);
  if (judgement.fixed) return judgement.mark;
  if (own !== undefined) return own ? "right" : "wrong";
  return judgement.proposed;
}

/**
 * The round's questions that still need a mark (S6), in the round's order.
 * @param round - the round
 * @param answers - what the person gave, by question id
 * @param marks - the person's own marks, by question id
 * @param rules - the quiz's language
 * @returns none for a round with a question not answered on the slide: its points are entered by hand, as
 * {@link soloRoundPoints} says, so nothing in it waits for a mark
 */
export function unmarked(round: Round, answers: GivenAnswers, marks: OwnMarks, rules: SoloRules): readonly string[] {
  if (!round.questions.every(isAnswerable)) return [];
  return round.questions
    .filter((question) => finalMark(question, ownValue(answers, question.id), ownValue(marks, question.id), rules) === undefined)
    .map((question) => question.id);
}

/**
 * The round's points of a solo game (S5): the points of the questions marked right (the question's own, else
 * the round's); a round kind with its own score entry gets the count of right answers through it (the Safe:
 * digits right, plus its bonus when all are). An answer not marked yet gives nothing.
 * @param round - the round
 * @param answers - what the person gave, by question id
 * @param marks - the person's own marks, by question id
 * @param rules - the quiz's language and the round kinds
 * @returns `undefined` when a question of the round is not answered on the slide (S9: its points are entered by hand)
 */
export function soloRoundPoints(round: Round, answers: GivenAnswers, marks: OwnMarks, rules: SoloRules): number | undefined {
  if (!round.questions.every(isAnswerable)) return undefined;
  const right = round.questions.filter((question) => finalMark(question, ownValue(answers, question.id), ownValue(marks, question.id), rules) === "right");
  const entry = scoreEntryOf(round, rules.rounds);
  if (entry) return entry.toPoints(round, right.length);
  return right.reduce((sum, question) => sum + effectivePoints(round, question).value, 0);
}
