// The AI windows' one door (lazy: loaded with the first press of an AI button). The library opens "Make a
// quiz with AI", the quiz "Write rounds", "Write tiebreak questions" and "Check the answers", a standard round
// "Write questions", the tiebreak "Write tiebreak questions"; a text another app shared with Quizzard opens the
// job its prompt was given for, with the text already pasted.
import type { App } from "../../app/state.ts";
import type { Asked } from "../../storage/ai-prefs.ts";
import { checkJob } from "./check.ts";
import { addQuestionsJob, newQuizJob } from "./jobs.ts";
import { addRoundsJob } from "./rounds-job.ts";
import { tiebreakJob } from "./tiebreak-job.ts";
import { openAiWindow } from "./window.ts";

/** Which AI window. */
export type AiKind = "quiz" | "rounds" | "questions" | "tiebreak" | "check";

/**
 * Opens an AI window; `false` when its quiz or round is not open (nothing is opened).
 * @param app - the mounted creator
 * @param kind - which job
 * @param options - the round for new questions; text shared from another app, and what its instructions asked
 */
export function openAi(app: App, kind: AiKind, options: { readonly roundId?: string; readonly shared?: string; readonly asked?: Asked } = {}): boolean {
  const quiz = app.current?.quiz;
  if (kind === "quiz") {
    openAiWindow(app, (note) => newQuizJob(app, note, options.asked), options.shared);
    return true;
  }
  if (!quiz) return false;
  if (kind === "rounds") openAiWindow(app, (note) => addRoundsJob(app, quiz, note, options.asked), options.shared);
  else if (kind === "check") openAiWindow(app, () => checkJob(app, quiz), options.shared);
  else if (kind === "tiebreak") openAiWindow(app, (note) => tiebreakJob(app, quiz, note, options.asked), options.shared);
  else {
    const round = quiz.rounds.find((one) => one.id === options.roundId);
    if (!round) return false;
    openAiWindow(app, (note) => addQuestionsJob(app, quiz, round, note, options.asked), options.shared);
  }
  return true;
}
