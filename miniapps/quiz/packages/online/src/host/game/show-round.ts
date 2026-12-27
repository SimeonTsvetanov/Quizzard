// What a question's show says of its round's sheet (docs/online/EARLIER-ANSWERS.md): its name, the round's other questions
// the phones may still answer, and that the clock is only shown. A game without a sheet gets the show back untouched.
import { EARLIER_MAX, EARLIER_SHOW_MAX_BYTES, type PhoneQuestion, type Show, utf8Length } from "@simeonts/quizzard-quiz-online-core";
import type { SoloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import type { Online } from "./model.ts";
import { phoneQuestionOf } from "./phone-question.ts";
import { liveSheet } from "./round-sheet.ts";

type QuestionShow = Extract<Show, { at: "question" }>;

/** The newest of the round's questions that fit the show's frame, by their number. */
function fitting(show: QuestionShow, questions: readonly PhoneQuestion[]): readonly PhoneQuestion[] {
  let earlier = questions.slice(-EARLIER_MAX);
  while (earlier.length > 0 && utf8Length(JSON.stringify({ ...show, earlier })) > EARLIER_SHOW_MAX_BYTES) earlier = earlier.slice(1);
  return earlier;
}

/**
 * Returns a question's show with its round declared, when the round keeps a sheet: `round`, the questions asked before
 * (`earlier`), and `soft` when it is asked one question at a time — a whole-round screen keeps its hard clock.
 * @param show - the question's show
 * @param online - the online part
 * @param quiz - the quiz
 */
export function withRound(show: QuestionShow, online: Online, quiz: SoloQuiz): QuestionShow {
  const sheet = liveSheet(online);
  if (sheet?.asked.includes(show.q.id) !== true) return show;
  const onScreen = new Set([show.q, ...(show.more ?? [])].map((question) => question.id));
  const asked = (quiz.rounds.get(sheet.round)?.questions ?? []).filter(({ id }) => sheet.asked.includes(id) && !onScreen.has(id));
  const declared: QuestionShow = { ...show, round: sheet.key, ...(sheet.whole === true ? {} : { soft: true as const }) };
  const earlier = fitting(declared, asked.flatMap(({ id }) => phoneQuestionOf(quiz, id) ?? []));
  return earlier.length === 0 ? declared : { ...declared, earlier };
}
