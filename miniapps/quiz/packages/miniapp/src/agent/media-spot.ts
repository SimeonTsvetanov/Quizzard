// The place in a quiz that a call about audio or video names (agent/media.ts, media-cut.ts): its question and the file there,
// and whether the app takes a change of it now.
import { type MediaEntry, type Question, findQuestion } from "@simeonts/quizzard-quiz-core";
import type { MediaRefused, MediaSpot, StoredQuiz } from "@simeonts/quizzard-quiz-agent-tools";
import { SLOTS } from "../screens/file-slot.ts";
import { type Desk, storedQuiz } from "./desk.ts";

/** The quiz or the question is no longer there. */
export const GONE: MediaRefused = { ok: false, reason: "gone" };

/** The question of a spot with the quiz it is in, and the file its place has. */
export interface Found {
  readonly stored: StoredQuiz;
  readonly question: Question;
  readonly entry: MediaEntry | undefined;
}

/**
 * The question of a spot as it is now.
 * @param desk - the workspace
 * @param spot - the quiz, the question and the place
 * @returns `null` when the quiz or the question is not there
 */
export async function foundAt(desk: Desk, { quizId, questionId, place }: MediaSpot): Promise<Found | null> {
  const stored = await storedQuiz(desk, quizId);
  const question = stored && findQuestion(stored.quiz, questionId)?.question;
  if (!stored || !question) return null;
  // The change is made of the quiz as it is now: what is typed until it lands is carried over from here (merge.ts).
  desk.bases.set(quizId, stored.quiz);
  return { stored, question, entry: stored.media.find((one) => one.id === question[SLOTS[place].field]?.id) };
}

/**
 * Nothing of a clip is changed over a game, or for an assistant that is no longer connected.
 * @param desk - the workspace
 */
export const isClosed = (desk: Desk): boolean => desk.isStopped() || desk.app.signal.aborted || desk.keeper.isPlaying();
