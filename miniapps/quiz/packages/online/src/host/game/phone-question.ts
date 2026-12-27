// A question of the host's quiz as the phones see it: its place in its round and, when a phone can answer it, its words
// and how it is answered — never its answer. Used by what the phones are shown (show.ts, show-round.ts) and by the lock.
import { type PhoneQuestion, phoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { type PlacedQuestion, type SoloQuiz, answersOf } from "@simeonts/quizzard-quiz-player/kit";

/**
 * A question's place as a phone says it ("Question 3 of 8"): its number in its own round and how many the round has — the
 * numbers the big screen shows (Moni 2026-12-17). The results keep the number in the quiz (results.ts), which says which
 * round's points screen lists them.
 */
export function placeOf(placed: PlacedQuestion): { readonly no: number; readonly of: number } {
  const { questions } = placed.round;
  const no = Math.max(1, questions.findIndex((question) => question.id === placed.question.id) + 1);
  return { no, of: Math.max(no, questions.length) };
}

/**
 * Returns a question of the quiz as a phone sees it: its number in its round, its text and how it is answered — never
 * its answer (online-core `phoneQuestion`).
 * @param quiz - the quiz
 * @param questionId - the question
 * @returns `null` for a question a phone cannot answer (or one the quiz does not have)
 */
export function phoneQuestionOf(quiz: SoloQuiz, questionId: string): PhoneQuestion | null {
  const placed = quiz.questions.get(questionId);
  if (placed === undefined) return null;
  return phoneQuestion({ question: placed.question, ...placeOf(placed) }, answersOf(placed, quiz));
}
