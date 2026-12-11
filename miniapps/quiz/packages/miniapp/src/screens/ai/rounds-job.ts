// "Write rounds with AI" (screens/ai/window.ts is its window): new rounds after the quiz's played rounds, above
// its tiebreak — and, while the quiz has fewer than 5 tiebreak questions it can play, the ones it lacks, which
// fill its tiebreak (DECISIONS 2026-12-02). Read (core draft/), checked, pictures fetched, then added with Undo.
// A job whose window was closed, or whose quiz is gone meanwhile, changes nothing.
import { MAX_QUESTIONS_PER_ROUND, MAX_ROUNDS, type Quiz, insertRound, missingTiebreak, playedRounds, tiebreakOf, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
import { type QuizWishes, type RoundsResult, addRoundsPrompt, quizLang, roundsFromDraft } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import type { Asked } from "../../storage/ai-prefs.ts";
import { keepAdjusted } from "../adjusted-note.ts";
import { offerUndo } from "../common.ts";
import { withRules } from "../round-rules.ts";
import { adjustedText } from "./adjusted.ts";
import { wishForm } from "./form.ts";
import { askedFrom, draftOptions, keepFiles, newTiebreakShortfall, nothingChosen, pasted, pictureShortfall, pictures, stillOpen, tiebreakName, withFetched, withNewTiebreak, withTiebreakBack } from "./take.ts";
import type { StatusLine } from "./status.ts";
import { drawFor, rememberTaken } from "./variety.ts";
import type { AiJob, AiWindow } from "./window.ts";

/** What the person said to the problems so far: an answer short of pictures or of tiebreak questions is taken "as it is" (each its own). */
interface AsIs {
  pictures: boolean;
  tiebreak: boolean;
}

/** Whether a wish of the instructions is not met (pictures first, then the tiebreak): the window then lists it with "as it is". */
function isShort(app: App, window: AiWindow, quiz: Quiz, result: RoundsResult, asked: Asked | undefined, asIs: AsIs): boolean {
  const short = asIs.pictures ? undefined : pictureShortfall(asked, "rounds", result.pictures.length);
  if (short) {
    window.showProblems([short], () => { asIs.pictures = true; });
    return true;
  }
  const few = asIs.tiebreak ? undefined : newTiebreakShortfall(asked, missingTiebreak(quiz, app.env.registries), result.tiebreak ?? []);
  if (few) window.showProblems([few], () => { asIs.tiebreak = true; });
  return few !== undefined;
}

/** Takes the answer: the rounds after the played ones, the tiebreak questions into the tiebreak, then Undo. */
async function takeRounds(app: App, window: AiWindow, quizId: string, asked: Asked | undefined, asIs: AsIs): Promise<void> {
  const { t } = app;
  const now = stillOpen(app, window, quizId);
  const draft = now && pasted(app, window);
  if (!now || !draft) return;
  const result = roundsFromDraft(draft, now.quiz, draftOptions(app), app.env);
  if (!result.rounds) {
    window.showProblems(result.issues);
    return;
  }
  if (isShort(app, window, now.quiz, result, asked, asIs)) return;
  const fetched = await pictures(app, window, result.pictures, usedMediaBytes(now.quiz, now.media));
  if (!fetched) return;
  if (fetched.issues.length > 0) {
    window.showProblems(fetched.issues);
    return;
  }
  const added = await withRules(app, result.rounds, now.quiz.language);
  const name = await tiebreakName(app, now.quiz.language);
  if (!stillOpen(app, window, quizId)) return;
  await keepFiles(app, quizId, fetched.files);
  const latest = stillOpen(app, window, quizId);
  if (!latest) return;
  const before = tiebreakOf(latest.quiz, app.env.registries.rounds);
  const inserted = added.reduce((made, round) => insertRound(made, round, app.env.registries), latest.quiz);
  const next = withNewTiebreak(inserted, result.tiebreak ?? [], name, asIs.tiebreak, app.env);
  app.change(next, withFetched(latest.media, fetched, withMedia));
  rememberTaken(app, latest.quiz.language, [...added.flatMap((round) => round.questions), ...(result.tiebreak ?? [])]);
  await window.close();
  keepAdjusted(app, quizId, adjustedText(t, result.issues));
  const ids = new Set(added.map((round) => round.id));
  const isTiebreakChanged = tiebreakOf(next, app.env.registries.rounds) !== tiebreakOf(inserted, app.env.registries.rounds);
  const restore = (quiz: Quiz): Quiz => {
    const rounds = { ...quiz, rounds: quiz.rounds.filter((round) => !ids.has(round.id)) };
    return isTiebreakChanged ? withTiebreakBack(rounds, before, app.env.registries) : rounds;
  };
  app.draw(`[data-focus="round:${added[0]?.id ?? ""}"]`);
  const tiebreakCount = result.tiebreak?.length ?? 0;
  const message = `${t("ai.roundsAdded", { count: added.length })}${tiebreakCount > 0 ? `. ${t("ai.tiebreakAdded", { count: tiebreakCount })}` : ""}`;
  offerUndo(app, message, restore, () => { app.draw("[data-add-round]"); });
}

/**
 * "Write rounds with AI": new rounds after the quiz's played rounds (above its tiebreak) and the tiebreak
 * questions it lacks, with Undo.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param note - the status line of the job's form
 * @param previous - what instructions given earlier asked, for an answer shared back to this job
 */
export function addRoundsJob(app: App, quiz: Quiz, note: StatusLine, previous?: Asked): AiJob {
  const { t } = app;
  const language = quizLang(quiz.language);
  const current = (): Quiz => app.current?.quiz ?? quiz;
  // Room counts the played rounds: the tiebreak is never one of the 20.
  const room = (): number => MAX_ROUNDS - playedRounds(current(), app.env.registries.rounds).length;
  const form = wishForm(app, { target: "rounds", language, room: { rounds: room(), questions: MAX_QUESTIONS_PER_ROUND }, note });
  let asked: Asked | undefined = previous;
  const asIs: AsIs = { pictures: false, tiebreak: false };
  return {
    title: t("ai.addRounds"),
    intro: t("ai.introRounds", { name: quiz.name }),
    target: "rounds",
    form,
    prompt: () => {
      const wishes: QuizWishes = { ...form.wishes(), language };
      // The prompt asks for the tiebreak questions the quiz lacks (core addRoundsPrompt): their number is counted when the answer comes.
      asked = askedFrom(wishes, missingTiebreak(current(), app.env.registries) > 0);
      return addRoundsPrompt(current(), wishes, drawFor(app, language, wishes.rounds));
    },
    refusal: () => {
      const wishes = form.wishes();
      const left = room();
      if (left <= 0) return t("ai.quizFull", { max: MAX_ROUNDS });
      return wishes.rounds + wishes.specials.length > left ? t("ai.fewerRounds", { count: left }) : nothingChosen(app, wishes);
    },
    last: () => ({ kind: "rounds", quizId: quiz.id, ...(asked ? { asked } : {}) }),
    make: t("ai.makeRounds"),
    take: (_text, window) => takeRounds(app, window, quiz.id, asked, asIs),
  };
}

