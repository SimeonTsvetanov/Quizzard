// Whether a question, or a whole quiz, waits for an audio or video file (agents media SPEC §4): the one small test the
// quiz screen and the editor carry themselves. The list of what is waited for, and everything done with it, is lazy
// (core `./wanted`, wanted/); test/waiting.test.ts holds this to the core's own rule.
import type { Question, Quiz, Registries, WaitedFile } from "@simeonts/quizzard-quiz-core";

/**
 * The file a question waits for at a place. One for its own file counts only while its kind plays that type: an older
 * Quizmage changes the kind and keeps the field. One of a type a newer Quizmage added is kept, and waited for nowhere.
 * @param question - the question
 * @param place - its own file, or the one shown with its answer
 * @param registries - which question kinds play which type
 */
export function waitedFor(question: Question, place: "question" | "answer", registries: Registries): WaitedFile | undefined {
  const wanted = place === "answer" ? question.answerWanted : question.wanted;
  if (!wanted || !/^(audio|video)$/.test(wanted.type)) return undefined;
  return place === "answer" || wanted.type === registries.kinds.get(question.kind)?.mediaType ? (wanted as WaitedFile) : undefined;
}

/**
 * Whether the quiz waits for any file.
 * @param quiz - the quiz
 * @param registries - which question kinds play which type
 */
export function waitsForFiles(quiz: Quiz, registries: Registries): boolean {
  return quiz.rounds.some((round) => round.questions.some((question) => waitedFor(question, "question", registries) ?? waitedFor(question, "answer", registries)));
}
