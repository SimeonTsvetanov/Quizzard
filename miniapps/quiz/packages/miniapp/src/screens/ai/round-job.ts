// "Add a round with AI" (DECISIONS 2026-12-13; screens/ai/window.ts is its window): one round of the kind chosen, after
// the quiz's played rounds (above its tiebreak), with the settings chosen for it — and, every time, 3 new tiebreak
// questions after the quiz's own (fewer when its tiebreak is nearly full; a tiebreak made when it has none). Read (core
// draft/), checked, pictures fetched, then added with Undo, which takes back the round and exactly those tiebreak
// questions. A job whose window was closed, or whose quiz is gone meanwhile, changes nothing.
import { MAX_QUESTIONS_PER_ROUND, MAX_ROUNDS, type Quiz, type Round, SAFE_QUESTIONS, TIEBREAK_AI_ROUND, insertRound, playedRounds, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
import { type RoundChoice, type RoundResult, type RoundWishes, type TiebreakTopUp, addRoundPrompt, quizLang, roundFromDraft, roundTakesPictures, takeBackTopUp, tiebreakAsk, topUpTiebreak, withRoundSettings } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { roundKindName } from "../../round-kinds-ui.ts";
import type { Asked } from "../../storage/ai-prefs.ts";
import { keepAdjusted } from "../adjusted-note.ts";
import { offerUndo } from "../common.ts";
import { withRules } from "../round-rules.ts";
import { adjustedText } from "./adjusted.ts";
import { type RoundForm, roundForm } from "./round-form.ts";
import { type Fetched, askedFrom, draftOptions, keepFiles, pasted, pictureShortfall, pictures, stillOpen, tiebreakName, withFetched } from "./take.ts";
import type { StatusLine } from "./status.ts";
import { drawFor, rememberTaken } from "./variety.ts";
import type { AiJob, AiWindow } from "./window.ts";

/** What a run took into the quiz: the round, the tiebreak top-up, and what was asked and read. */
interface Taken {
  readonly round: Round;
  readonly kind: RoundChoice;
  readonly topUp: TiebreakTopUp;
  /** New tiebreak questions asked for. */
  readonly asked: number;
  readonly result: RoundResult;
}

/** What the run asks for: its language, whether it requires pictures, its standard round's size (for the pictures' count). */
function askedOf(wishes: RoundWishes): Asked {
  const { round } = wishes;
  const hasPictures = wishes.pictures && roundTakesPictures(round.kind);
  return askedFrom({ language: wishes.language, pictures: hasPictures, rounds: round.kind === "standard" ? 1 : 0, perRound: round.kind === "standard" ? round.questions : SAFE_QUESTIONS });
}

/**
 * How the tiebreak questions went: "+3", fewer than asked (the answer had fewer), no more room (asked fewer than 3, or
 * fewer fitted than came), or none came.
 */
function tiebreakWords(app: App, taken: Taken): { readonly plus: string; readonly sentence: string } {
  const { t } = app;
  const count = taken.topUp.added.length;
  const came = taken.result.tiebreak.length;
  const full = { plus: t("ai.tiebreakFull", { count, max: MAX_QUESTIONS_PER_ROUND }), sentence: "" };
  if (taken.asked === 0 || count < came) return full;
  if (came === 0) return { plus: "", sentence: t("ai.tiebreakMissing") };
  if (count < taken.asked) return { plus: t("ai.tiebreakFewer", { count, asked: taken.asked }), sentence: "" };
  return taken.asked < TIEBREAK_AI_ROUND ? full : { plus: t("ai.tiebreakPlus", { count }), sentence: "" };
}

/** The note after a run: the round and its "+N tiebreak questions", then what else to know (rounds left out, another kind). */
function resultNote(app: App, taken: Taken): string {
  const { t } = app;
  const { plus, sentence } = tiebreakWords(app, taken);
  const head = [t("ai.roundAdded", { name: taken.round.name }), ...(plus === "" ? [] : [plus])].join(" · ");
  const other = taken.result.isOtherKind ? t("ai.roundOtherKind", { asked: roundKindName(app, taken.kind), kind: roundKindName(app, taken.round.kind) }) : "";
  const leftOut = taken.result.leftOut > 0 ? t("ai.roundsLeftOut", { count: taken.result.leftOut + 1 }) : "";
  return [`${head}.`, sentence, other, leftOut].filter((part) => part !== "").join(" ");
}

/** Puts the round and its tiebreak questions into the quiz, closes the window and offers Undo. */
async function store(app: App, window: AiWindow, quizId: string, made: { readonly round: Round; readonly result: RoundResult; readonly kind: RoundChoice; readonly fetched: Fetched; readonly language: string }): Promise<void> {
  const name = await tiebreakName(app, made.language);
  if (!stillOpen(app, window, quizId)) return;
  await keepFiles(app, quizId, made.fetched.files);
  const latest = stillOpen(app, window, quizId);
  if (!latest) return;
  const inserted = insertRound(latest.quiz, made.round, app.env.registries);
  if (inserted === latest.quiz) {
    window.say(app.t("ai.quizFull", { max: MAX_ROUNDS }), true);
    return;
  }
  const asked = tiebreakAsk(latest.quiz, app.env.registries);
  const topUp = topUpTiebreak(inserted, made.result.tiebreak, name, app.env);
  app.change(topUp.quiz, withFetched(latest.media, made.fetched, withMedia));
  rememberTaken(app, latest.quiz.language, [...made.round.questions, ...topUp.added]);
  await window.close();
  keepAdjusted(app, quizId, adjustedText(app.t, made.result.issues));
  app.draw(`[data-focus="round:${made.round.id}"]`);
  const restore = (quiz: Quiz): Quiz => takeBackTopUp({ ...quiz, rounds: quiz.rounds.filter((one) => one.id !== made.round.id) }, topUp, app.env.registries);
  offerUndo(app, resultNote(app, { round: made.round, kind: made.kind, topUp, asked, result: made.result }), restore, () => { app.draw("[data-add-round]"); });
}

/** Takes the answer: the round (with the settings chosen and its rules text) and its tiebreak questions, then Undo. */
async function takeRound(app: App, window: AiWindow, quizId: string, form: RoundForm, run: { asked: Asked | undefined; isPicturesAsIs: boolean }): Promise<void> {
  const now = stillOpen(app, window, quizId);
  const draft = now && pasted(app, window);
  if (!now || !draft) return;
  const { round: settings } = form.wishes();
  const result = roundFromDraft(draft, now.quiz, { kind: settings.kind, tiebreak: tiebreakAsk(now.quiz, app.env.registries) }, draftOptions(app), app.env);
  if (!result.round) {
    window.showProblems(result.issues);
    return;
  }
  const short = run.isPicturesAsIs ? undefined : pictureShortfall(run.asked, "rounds", result.pictures.length);
  if (short) {
    window.showProblems([short], () => { run.isPicturesAsIs = true; });
    return;
  }
  const fetched = await pictures(app, window, result.pictures, usedMediaBytes(now.quiz, now.media));
  if (!fetched) return;
  if (fetched.issues.length > 0) {
    window.showProblems(fetched.issues);
    return;
  }
  // The settings first: the rules text of a special round names its time, prizes and bonus.
  const settled = withRoundSettings(result.round, settings, app.env.registries);
  const [round = settled] = await withRules(app, [settled], now.quiz.language);
  await store(app, window, quizId, { round, result, kind: settings.kind, fetched, language: now.quiz.language });
}

/**
 * "Add a round with AI": one round of the kind chosen after the quiz's played rounds (above its tiebreak), and the new
 * tiebreak questions it brings every time, with Undo.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param note - the status line of the job's form
 * @param previous - what instructions given earlier asked, for an answer shared back to this job
 */
export function addRoundJob(app: App, quiz: Quiz, note: StatusLine, previous?: Asked): AiJob {
  const { t } = app;
  const language = quizLang(quiz.language);
  const current = (): Quiz => app.current?.quiz ?? quiz;
  // Room counts the played rounds: the tiebreak is never one of the 20.
  const room = (): number => MAX_ROUNDS - playedRounds(current(), app.env.registries.rounds).length;
  const form = roundForm(app, { language, note, tiebreak: tiebreakAsk(quiz, app.env.registries) });
  const run = { asked: previous, isPicturesAsIs: false };
  return {
    title: t("ai.addRound"),
    intro: t("ai.introRound", { name: quiz.name }),
    target: "round",
    form,
    prompt: () => {
      const wishes = form.wishes();
      run.asked = askedOf(wishes);
      return addRoundPrompt(current(), wishes, drawFor(app, language, 1));
    },
    refusal: () => (room() <= 0 ? t("ai.quizFull", { max: MAX_ROUNDS }) : null),
    last: () => ({ kind: "round", quizId: quiz.id, ...(run.asked ? { asked: run.asked } : {}) }),
    make: t("ai.makeRound"),
    take: (_text, window) => takeRound(app, window, quiz.id, form, run),
  };
}
