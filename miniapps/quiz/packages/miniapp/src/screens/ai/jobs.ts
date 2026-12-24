// Two of the AI jobs (screens/ai/window.ts is their window; round-job.ts adds a round, tiebreak-job.ts tiebreak
// questions, check.ts checks the answers): make a quiz, add questions to a standard round. Each builds its prompt from the person's
// choices and the quiz as it is, and takes the assistant's answer: read (core draft/), checked, its pictures
// fetched (ai/pictures.ts) — then the quiz is made or changed, with Undo, or what must be fixed is listed.
// A job whose window was closed, or whose quiz or round is gone meanwhile, changes nothing.
import "./texts.ts";
import { MAX_QUESTIONS_PER_ROUND, type MediaEntry, type Question, type Quiz, type Round, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
import { type DraftIssue, type QuizWishes, addQuestionsPrompt, fromDraft, newQuizPrompt, questionsFromDraft, quizLang } from "@simeonts/quizzard-quiz-core/draft";
import { wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { freeName } from "../../app/library-load.ts";
import type { App } from "../../app/state.ts";
import { withRules } from "../round-rules.ts";
import { offerUndo } from "../common.ts";
import { keepAdjusted } from "../adjusted-note.ts";
import { adjustedText } from "./adjusted.ts";
import { wishForm, wishParts } from "./form.ts";
import type { Asked } from "../../storage/ai-prefs.ts";
import { askedFrom, draftOptions, keepFiles, nothingChosen, pasted, pictureShortfall, pictures, stillOpen, tiebreakName, tiebreakShortfall, withFetched, withTiebreakName, withTiebreakTopUp } from "./take.ts";
import type { StatusLine } from "./status.ts";
import { drawFor, questionAngles, rememberTaken } from "./variety.ts";
import type { AiJob, AiWindow } from "./window.ts";

/** Most questions in a round (core model limit). */
const MAX_QUESTIONS = MAX_QUESTIONS_PER_ROUND;

/** Stores a new quiz with its pictures and opens it. */
async function storeNew(app: App, window: AiWindow, quiz: Quiz, entries: readonly MediaEntry[], files: ReadonlyMap<string, Blob>, fixed: readonly DraftIssue[]): Promise<void> {
  const { t } = app;
  if (window.signal.aborted) return;
  try {
    if (entries.length > 0) await app.store.bring({ quiz, media: entries }, files);
    else await app.store.put(quiz);
  } catch {
    window.say(t("notSaved"), true);
    return;
  }
  if (app.signal.aborted) return;
  app.context.storage.notifySaved();
  rememberTaken(app, quiz.language, quiz.rounds.flatMap((round) => round.questions));
  await window.close();
  const adjusted = adjustedText(t, fixed);
  keepAdjusted(app, quiz.id, adjusted);
  app.context.shell.toast([t("ai.added", { name: quiz.name }), adjusted].filter((part) => part !== "").join(" "));
  app.go({ screen: "quiz", quiz: quiz.id }, "push", "[data-play-quiz]");
}

/**
 * A new quiz's rounds in the language it is played in: special rounds with their rules, the tiebreak named
 * there — and, when the person took the answer as it is although its tiebreak questions were short, topped
 * up to 5 with empty ones.
 */
async function quizRounds(app: App, quiz: Quiz, language: string, isTopUp: boolean): Promise<Round[]> {
  const name = await tiebreakName(app, language);
  const made = isTopUp ? withTiebreakTopUp(quiz, name, app.env) : quiz;
  return withTiebreakName(await withRules(app, made.rounds, language), name, app.env.registries);
}

/**
 * "Make a quiz with AI".
 * @param app - the mounted creator
 * @param note - the status line of the job's form
 * @param start - what instructions given earlier asked, for an answer shared back to this job; the topic to open with (a topic idea on Home)
 */
export function newQuizJob(app: App, note: StatusLine, start: { readonly asked?: Asked; readonly topic?: string } = {}): AiJob {
  const { t } = app;
  const form = wishParts(app, { target: "quiz", language: app.lang, room: { questions: MAX_QUESTIONS }, note, ...(start.topic === undefined ? {} : { topic: start.topic }) });
  // The choices the instructions went out with, once they did: their language wins over the answer's, and their
  // pictures and tiebreak questions are counted. "As it is" takes an answer short of either all the same (each
  // its own: the pictures are asked about first, then the tiebreak).
  let asked: Asked | undefined = start.asked;
  let isAsIs = false;
  let isTiebreakAsIs = false;
  return {
    title: t("ai.open"),
    intro: t("ai.intro"),
    target: "quiz",
    door: form,
    prompt: () => {
      const wishes = form.wishes();
      asked = askedFrom(wishes, true);
      return newQuizPrompt(wishes, drawFor(app, wishes.language, wishes.rounds));
    },
    refusal: () => nothingChosen(app, form.wishes()),
    last: () => ({ kind: "quiz", ...(asked ? { asked } : {}) }),
    make: t("ai.make"),
    async take(_text, window) {
      const draft = pasted(app, window);
      if (!draft) return;
      const result = fromDraft(draft, draftOptions(app), app.env);
      if (!result.quiz) {
        window.showProblems(result.issues);
        return;
      }
      const short = isAsIs ? undefined : pictureShortfall(asked, "quiz", result.pictures.length);
      if (short) {
        window.showProblems([short], () => { isAsIs = true; });
        return;
      }
      const fewTiebreak = isTiebreakAsIs ? undefined : tiebreakShortfall(asked, result.quiz, app.env.registries);
      if (fewTiebreak) {
        window.showProblems([fewTiebreak], () => { isTiebreakAsIs = true; });
        return;
      }
      const fetched = await pictures(app, window, result.pictures, 0);
      if (!fetched) return;
      if (fetched.issues.length > 0) {
        window.showProblems(fetched.issues);
        return;
      }
      // The language the instructions asked for wins over what the assistant wrote; an answer pasted without
      // them (shared, or from elsewhere) keeps its own.
      const language = asked?.language ?? result.quiz.language;
      const rounds = await quizRounds(app, result.quiz, language, isTiebreakAsIs);
      await storeNew(app, window, { ...result.quiz, language, rounds, name: freeName(app, result.quiz.name) }, fetched.entries, fetched.files, result.issues);
    },
  };
}

/**
 * "Write questions with AI": new questions at the end of a standard round, with Undo.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param round - the round they are for
 * @param note - the status line of the job's form
 * @param previous - what instructions given earlier asked, for an answer shared back to this job
 */
export function addQuestionsJob(app: App, quiz: Quiz, round: Round, note: StatusLine, previous?: Asked): AiJob {
  const { t } = app;
  const language = quizLang(quiz.language);
  const current = (): Round => app.current?.quiz.rounds.find((one) => one.id === round.id) ?? round;
  const form = wishForm(app, { target: "questions", language, room: { questions: MAX_QUESTIONS - round.questions.length }, note });
  let asked: Asked | undefined = previous;
  let isAsIs = false;
  return {
    title: t("ai.addQuestions"),
    intro: t("ai.introQuestions", { name: round.name }),
    target: "questions",
    form,
    prompt: () => {
      const wishes: QuizWishes = { ...form.wishes(), language, rounds: 1 };
      asked = askedFrom(wishes);
      return addQuestionsPrompt(app.current?.quiz ?? quiz, current(), wishes, drawFor(app, language, questionAngles(wishes.perRound)));
    },
    refusal: () => (current().questions.length >= MAX_QUESTIONS ? t("ai.roundFull", { max: MAX_QUESTIONS }) : null),
    last: () => ({ kind: "questions", quizId: quiz.id, roundId: round.id, ...(asked ? { asked } : {}) }),
    make: t("ai.makeQuestions"),
    async take(_text, window) {
      const now = stillOpen(app, window, quiz.id, round.id);
      const draft = now && pasted(app, window);
      if (!now || !draft) return;
      const result = questionsFromDraft(draft, current(), app.env, wantedFiles(now.quiz, app.env.registries).length);
      if (!result.questions) {
        window.showProblems(result.issues);
        return;
      }
      const short = isAsIs ? undefined : pictureShortfall(asked, "questions", result.pictures.length);
      if (short) {
        window.showProblems([short], () => { isAsIs = true; });
        return;
      }
      const fetched = await pictures(app, window, result.pictures, usedMediaBytes(now.quiz, now.media));
      if (!fetched) return;
      if (fetched.issues.length > 0) {
        window.showProblems(fetched.issues);
        return;
      }
      if (!stillOpen(app, window, quiz.id, round.id)) return;
      await keepFiles(app, quiz.id, fetched.files);
      const latest = stillOpen(app, window, quiz.id, round.id);
      if (!latest) return;
      const added: readonly Question[] = result.questions;
      const ids = new Set(added.map((question) => question.id));
      const rounds = latest.quiz.rounds.map((one) => (one.id === round.id ? { ...one, questions: [...one.questions, ...added] } : one));
      app.change({ ...latest.quiz, rounds }, withFetched(latest.media, fetched, withMedia));
      rememberTaken(app, language, added);
      await window.close();
      keepAdjusted(app, quiz.id, adjustedText(t, result.issues));
      app.draw(`[data-focus="question:${added[0]?.id ?? ""}"]`);
      const restore = (quizNow: Quiz): Quiz => ({ ...quizNow, rounds: quizNow.rounds.map((one) => ({ ...one, questions: one.questions.filter((question) => !ids.has(question.id)) })) });
      offerUndo(app, t("ai.questionsAdded", { count: added.length }), restore, () => { app.draw("[data-add-question]"); });
    },
  };
}
