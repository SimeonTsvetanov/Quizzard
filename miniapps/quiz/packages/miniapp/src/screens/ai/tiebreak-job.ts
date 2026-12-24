// "Write tiebreak questions with AI" (DECISIONS 2026-12-02; screens/ai/window.ts is its window): the questions
// the quiz lacks to have 5 its shootout can play — or, when it has them, 1–5 more — written in the quiz's
// language, without pictures. They fill the tiebreak's empty questions first, then follow its others; a quiz
// without a tiebreak gets one. With Undo; a job whose window was closed, or whose quiz is gone, changes nothing.
import "./texts.ts";
import { MAX_QUESTIONS_PER_ROUND, type Quiz, TIEBREAK_AI, isBlankTiebreakQuestion, missingTiebreak, tiebreakOf } from "@simeonts/quizzard-quiz-core";
import { type QuizWishes, addTiebreakPrompt, quizLang, tiebreakFromDraft } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import type { Asked } from "../../storage/ai-prefs.ts";
import { keepAdjusted } from "../adjusted-note.ts";
import { offerUndo } from "../common.ts";
import { openRound } from "../round-moves.ts";
import { adjustedText } from "./adjusted.ts";
import { wishForm } from "./form.ts";
import { askedFrom, newTiebreakShortfall, pasted, stillOpen, tiebreakName, withNewTiebreak, withTiebreakBack } from "./take.ts";
import type { StatusLine } from "./status.ts";
import { drawFor, rememberTaken } from "./variety.ts";
import type { AiJob, AiWindow } from "./window.ts";

/** Most questions one prompt asks for. */
const MOST = 5;
/** What is asked for when the quiz already has its 5. */
const MORE = 3;

/** Questions the tiebreak can still take: its empty ones are places to fill, not taken room. */
function room(app: App, quiz: Quiz): number {
  const written = tiebreakOf(quiz, app.env.registries.rounds)?.questions.filter((question) => !isBlankTiebreakQuestion(question)).length ?? 0;
  return MAX_QUESTIONS_PER_ROUND - written;
}

/** Takes the answer: the questions into the tiebreak (opened), then Undo. */
async function takeTiebreak(app: App, window: AiWindow, quizId: string, asked: Asked | undefined, asIs: { isTaken: boolean }): Promise<void> {
  const { t } = app;
  const now = stillOpen(app, window, quizId);
  const draft = now && pasted(app, window);
  if (!now || !draft) return;
  const result = tiebreakFromDraft(draft, now.quiz, app.env);
  if (!result.questions) {
    window.showProblems(result.issues);
    return;
  }
  const few = asIs.isTaken ? undefined : newTiebreakShortfall(asked, asked?.perRound ?? 0, result.questions);
  if (few) {
    window.showProblems([few], () => { asIs.isTaken = true; });
    return;
  }
  const name = await tiebreakName(app, now.quiz.language);
  const latest = stillOpen(app, window, quizId);
  if (!latest) return;
  const before = tiebreakOf(latest.quiz, app.env.registries.rounds);
  const next = withNewTiebreak(latest.quiz, result.questions, name, asIs.isTaken, app.env);
  const round = tiebreakOf(next, app.env.registries.rounds);
  if (!round || !app.change(next)) return;
  rememberTaken(app, latest.quiz.language, result.questions);
  await window.close();
  keepAdjusted(app, quizId, adjustedText(t, result.issues));
  const first = result.questions[0]?.id ?? "";
  openRound(app, round.id, `[data-focus="question:${first}"]`);
  offerUndo(app, t("ai.tiebreakAdded", { count: result.questions.length }), (quiz) => withTiebreakBack(quiz, before, app.env.registries), () => { app.draw("[data-add-question], [data-add-tiebreak]"); });
}

/**
 * "Write tiebreak questions with AI".
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param note - the status line of the job's form
 * @param previous - what instructions given earlier asked, for an answer shared back to this job
 */
export function tiebreakJob(app: App, quiz: Quiz, note: StatusLine, previous?: Asked): AiJob {
  const { t } = app;
  const language = quizLang(quiz.language);
  const current = (): Quiz => app.current?.quiz ?? quiz;
  const missing = missingTiebreak(quiz, app.env.registries);
  const most = Math.min(MOST, room(app, quiz));
  const form = wishForm(app, { target: "tiebreak", language, room: { questions: most, start: missing > 0 ? missing : MORE }, note });
  let asked: Asked | undefined = previous;
  const asIs = { isTaken: false };
  return {
    title: t("ai.addTiebreak"),
    intro: missing > 0 ? t("ai.introTiebreak", { count: missing, have: TIEBREAK_AI - missing, total: TIEBREAK_AI }) : t("ai.introTiebreakMore"),
    target: "questions",
    form,
    prompt: () => {
      const wishes: QuizWishes = { ...form.wishes(), language, rounds: 0, pictures: false };
      asked = askedFrom(wishes, true);
      return addTiebreakPrompt(current(), wishes, drawFor(app, language, wishes.perRound, { isNumeric: true }));
    },
    refusal: () => (room(app, current()) <= 0 ? t("ai.roundFull", { max: MAX_QUESTIONS_PER_ROUND }) : null),
    last: () => ({ kind: "tiebreak", quizId: quiz.id, ...(asked ? { asked } : {}) }),
    make: t("ai.makeQuestions"),
    take: (_text, window) => takeTiebreak(app, window, quiz.id, asked, asIs),
  };
}
