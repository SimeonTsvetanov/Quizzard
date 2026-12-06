// The answers an AI prompt asks not to use again (variety.ts): the short answers of the questions the creator took
// from an assistant are kept on the device (miniapp storage/ai-avoid.ts), and the next prompt lists the newest of
// them in the room the prompt leaves under the smaller assistants' box.
import { isChoiceAnswer, isNumberAnswer, isOpenAnswer } from "../answers/shapes.ts";
import type { Question } from "../model.ts";

/** About the most the smaller assistants take in their box (Copilot, 2026-12-05): every prompt stays under it. */
export const PROMPT_BUDGET = 10_000;
/** Most characters of the line of answers to avoid. */
export const AVOID_LINE_MAX = 600;
/** Longest answer kept: a longer one is no short fact, and would crowd out the others. */
export const AVOID_ANSWER_MAX = 60;

const AVOID_HEAD = "- Do not use these answers again (earlier quizzes): ";

/** A text on one line, cut to the longest kept answer; `""` when nothing is left. */
function short(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, AVOID_ANSWER_MAX).trim();
}

/** The answer of one question as short texts: an open answer, the right options, a number with its unit. */
function answerTexts(question: Question): readonly string[] {
  const { answer } = question;
  if (isOpenAnswer(answer)) return [answer.text];
  if (isChoiceAnswer(answer)) return answer.options.filter((option) => answer.correct.includes(option.id)).map((option) => option.text);
  if (isNumberAnswer(answer) && answer.value !== undefined) return [`${String(answer.value)}${answer.unit === undefined ? "" : ` ${answer.unit}`}`];
  // True / false, a digit, a list of many: no answer a later quiz would repeat by itself.
  return [];
}

/**
 * Returns the short answers of questions taken from an assistant, in order, without empty ones.
 * @param questions - the questions the answer brought (any round kind, the tiebreak's too)
 */
export function answersToAvoid(questions: readonly Question[]): readonly string[] {
  return questions.flatMap(answerTexts).map(short).filter((text) => text !== "");
}

/**
 * The line of answers not to use again, newest first, as many as fit in `room` characters (at most
 * {@link AVOID_LINE_MAX}); `""` when there are none or not even one fits.
 * @param answers - the kept answers, newest first
 * @param room - characters the prompt has left
 */
export function avoidLine(answers: readonly string[], room: number): string {
  const most = Math.min(room, AVOID_LINE_MAX);
  let line = "";
  for (const answer of answers) {
    const next = line === "" ? `${AVOID_HEAD}${answer}` : `${line}; ${answer}`;
    if (next.length > most) break;
    line = next;
  }
  return line;
}

/**
 * Builds a prompt with the line of answers to avoid fitted into what is left of {@link PROMPT_BUDGET}: built once
 * without it to measure, then with it.
 * @param answers - the kept answers, newest first
 * @param build - makes the prompt with the line (`""` = none)
 */
export function withAvoid(answers: readonly string[], build: (line: string) => string): string {
  const bare = build("");
  if (answers.length === 0) return bare;
  // The line is one more item of a list: its newline counts too.
  const line = avoidLine(answers, PROMPT_BUDGET - 1 - bare.length - 1);
  return line === "" ? bare : build(line);
}
