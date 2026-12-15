// Playing alone (SOLO-SPEC S3–S5, §8 P4): what one person gave for a question on the slide and whether it is right —
// one answer, or each of the several a list asks for. Pure and free of Zod: the player and the exported one-file quiz
// import it through `play.ts`. The game keeps the answers and marks; these functions only read them. A round's
// unmarked answers and points: solo-round.ts.
import type { Question } from "./model.ts";
import { normalizeNumber, parseNumber } from "./answers/number-text.ts";
import { isChoiceAnswer, isOpenAnswer, isTrueFalseAnswer, numberValue } from "./answers/shapes.ts";
import { acceptedItems, digitOf } from "./answers/special-shapes.ts";
import type { Registry } from "./registry.ts";
import type { RoundKind } from "./rounds/round-kind.ts";

/**
 * What the person gave for one question, by its answer type. A typed number is kept as typed. A `list` (a Golden
 * pyramid's question, §8) holds one text per answer asked for, in its place; an empty text = that answer not given.
 */
export type Given =
  | { readonly type: "choice"; readonly picked: readonly string[] }
  | { readonly type: "trueFalse"; readonly value: boolean }
  | { readonly type: "open"; readonly text: string }
  | { readonly type: "number"; readonly text: string }
  | { readonly type: "digit"; readonly digit: number }
  | { readonly type: "list"; readonly items: readonly string[] };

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
/**
 * The person's own marks of the answers of a list (§8 P4), by question id: one per answer asked for, in its place —
 * `true` right, `false` wrong, `null` not marked.
 */
export type OwnItemMarks = Readonly<Record<string, readonly (boolean | null)[]>>;

const ANSWERABLE: ReadonlySet<string> = new Set<Given["type"]>(["choice", "trueFalse", "open", "number", "digit"]);
const WRONG: Judgement = { fixed: true, mark: "wrong" };

/**
 * Whether the person answers the question on the slide with one answer, in any round: its answer type is one of
 * {@link Given}'s but `list`. A list is answered on the slide only where its round kind says how many answers it asks
 * for (solo-round.ts `answersAsked`).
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

/**
 * Returns a typed answer as it is compared: Unicode NFC, case folded the same in every locale, spaces trimmed and
 * collapsed. The one rule for "the same answer": judging here, and grouping the teams' answers when playing online.
 * @param text - the answer as typed
 */
export function folded(text: string): string {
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
    case "list":
      // Not reached: a list is not answered alone (isAnswerable); its answers are judged by judgeItems.
      return { fixed: false, proposed: undefined };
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
 * Judges each answer of a list (§8 P4), in its place: an empty one, and one typed again after the same answer earlier
 * in the question (case and spaces folded: it counts once), are fixed wrong; one that matches an accepted answer
 * perfectly is proposed right; any other is the person's to mark. Texts beyond `asks` are not read; a given of
 * another type, or none, is every answer empty.
 * @param question - a question whose answer is a list (another shape accepts nothing)
 * @param given - what the person gave, if anything
 * @param asks - how many answers the question asks for
 * @returns one judgement per answer asked for
 */
export function judgeItems(question: Question, given: Given | undefined, asks: number): readonly Judgement[] {
  const texts = given?.type === "list" ? given.items : [];
  const accepted = new Set(acceptedItems(question.answer).map(folded));
  const seen = new Set<string>();
  return Array.from({ length: Math.max(0, asks) }, (_, index): Judgement => {
    const text = folded(texts[index] ?? "");
    if (text === "" || seen.has(text)) return WRONG;
    seen.add(text);
    return { fixed: false, proposed: accepted.has(text) ? "right" : undefined };
  });
}

/**
 * The marks that count for each answer of a list, as {@link finalMark} for one: the fixed mark, else the person's own,
 * else the proposal.
 * @param question - a question whose answer is a list
 * @param given - what the person gave, if anything
 * @param own - the person's own marks, one per answer (`null` or missing = none)
 * @param asks - how many answers the question asks for
 * @returns one per answer asked for; `undefined` where a typed answer still needs the person's mark
 */
export function finalItemMarks(question: Question, given: Given | undefined, own: readonly (boolean | null)[] | undefined, asks: number): readonly (Mark | undefined)[] {
  return judgeItems(question, given, asks).map((judgement, index) => {
    if (judgement.fixed) return judgement.mark;
    const mark = own?.[index];
    if (typeof mark === "boolean") return mark ? "right" : "wrong";
    return judgement.proposed;
  });
}
