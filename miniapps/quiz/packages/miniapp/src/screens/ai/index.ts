// The AI windows' one door (lazy: loaded with the first press of an AI button). The library opens "Make a
// quiz with AI", the quiz "Add a round", "Write tiebreak questions" and "Check the answers", a standard round
// "Write questions", the tiebreak "Write tiebreak questions"; a text another app shared with Quizmage opens the
// job its prompt was given for, with the text already pasted.
import "./texts.ts";
import type { App } from "../../app/state.ts";
import type { Asked } from "../../storage/ai-prefs.ts";
import { checkJob } from "./check.ts";
import { addQuestionsJob, newQuizJob } from "./jobs.ts";
import { addRoundJob } from "./round-job.ts";
import { tiebreakJob } from "./tiebreak-job.ts";
import { openAiWindow } from "./window.ts";

/** Which AI window. */
export type AiKind = "quiz" | "round" | "questions" | "tiebreak" | "check";

/** What an AI window may open with. */
export interface AiOptions {
  /** The round new questions are for. */
  readonly roundId?: string;
  /** Text another app shared with Quizmage, already in the answer's field. */
  readonly shared?: string;
  /** What the instructions given earlier asked, for an answer shared back. */
  readonly asked?: Asked;
  /** The topic "Make a quiz with AI" opens with (a topic idea on Home); kept only once the person changes something. */
  readonly topic?: string;
}

/**
 * Opens an AI window; `false` when its quiz or round is not open (nothing is opened).
 * @param app - the mounted creator
 * @param kind - which job
 * @param options - the round for new questions; text shared from another app, and what its instructions asked; a topic to start with
 */
export function openAi(app: App, kind: AiKind, options: AiOptions = {}): boolean {
  const quiz = app.current?.quiz;
  if (kind === "quiz") {
    openAiWindow(app, (note) => newQuizJob(app, note, { ...(options.asked ? { asked: options.asked } : {}), ...(options.topic === undefined ? {} : { topic: options.topic }) }), options.shared);
    return true;
  }
  if (!quiz) return false;
  if (kind === "round") openAiWindow(app, (note) => addRoundJob(app, quiz, note, options.asked), options.shared);
  else if (kind === "check") openAiWindow(app, () => checkJob(app, quiz), options.shared);
  else if (kind === "tiebreak") openAiWindow(app, (note) => tiebreakJob(app, quiz, note, options.asked), options.shared);
  else {
    const round = quiz.rounds.find((one) => one.id === options.roundId);
    if (!round) return false;
    openAiWindow(app, (note) => addQuestionsJob(app, quiz, round, note, options.asked), options.shared);
  }
  return true;
}
