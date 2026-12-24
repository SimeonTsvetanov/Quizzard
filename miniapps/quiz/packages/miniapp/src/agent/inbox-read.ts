// A quiz that waited for the app, read again with the check a live `create_quiz` gets (agents SPEC §4d). One thing is
// different: nobody is there to send it again, and the assistant was told that it is saved. The relay reads a quiz with
// the same code before it keeps it — but a relay deployed before the app knew audio and video lets a wrong clip through
// unread. A quiz whose clips are all that is wrong with it is therefore kept, each of them asked for in plain words.
import { type Failure, type NewQuiz, asksForClips, isFailure, readNewQuiz } from "@simeonts/quizzard-quiz-agent-tools";
import { plainClips } from "@simeonts/quizzard-quiz-core/draft";

/**
 * Reads a waiting quiz.
 * @param input - the `create_quiz` input the relay kept
 * @param side - the time, new ids, the language and the names, as `readNewQuiz` takes them
 * @param env - the registries
 * @returns the quiz, or the refusal of the input as it was sent
 */
export async function readWaiting(input: unknown, side: Parameters<typeof readNewQuiz>[1], env: Parameters<typeof readNewQuiz>[2]): Promise<NewQuiz | Failure> {
  const read = await readNewQuiz(input, side, env);
  if (!isFailure(read) || !asksForClips(input)) return read;
  const plain = await readNewQuiz({ ...input, quiz: plainClips(input.quiz) }, side, env);
  return isFailure(plain) ? read : plain;
}
