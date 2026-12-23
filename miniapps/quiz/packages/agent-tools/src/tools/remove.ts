// `remove_item` (SPEC §4c, R2): a question goes at once — a person undoes that in the app; a round or a whole quiz is
// deleted only after the person said yes in the app, on the app's own sheet. The assistant is never the one asked.
import { type Quiz, canRemoveQuestion, deleteQuestion, deleteRound, shapeOf } from "@simeonts/quizzard-quiz-core";
import { ASKS, QUIZ_ID, defineTool } from "../define.ts";
import { outcomeFailure, questionOf, quizOf, roundOf, save } from "../find.ts";
import { optionalId, refusal, requiredId, wordField } from "../input.ts";
import { done, fail, isFailure, kindOut } from "../result.ts";
import type { ConfirmAnswer, Tool, ToolEnv, ToolResult, Workspace } from "../types.ts";

const KINDS = ["question", "round", "quiz"] as const;

/** What the assistant is told when the person refuses. The app keeps that "no": it does not ask about the same thing again in this session. */
const SAID_NO = "Nothing was deleted: the person said no in the app. Do not ask again: the app will not ask them about this a second time while you are connected. If they change their mind, they delete it themselves in the app.";
/** What the assistant is told when nobody was asked, or nobody answered. */
const NOT_ASKED = "Nothing was deleted: the person was not asked, or did not answer — a game is being played, the app could not show its question, or the question got no answer in time. Tell the person, and call again only when they say they are ready.";

/** Why a delete does not go on after the person was (or was not) asked; `undefined` after a yes. A thing that is gone is the caller's to word. */
function notAgreed(answer: ConfirmAnswer): ToolResult | undefined {
  if (answer === "no") return fail(SAID_NO);
  return answer === "busy" ? fail(NOT_ASKED) : undefined;
}

/** Removes a question at once, unless its round's kind keeps it. */
async function removeQuestion(quiz: Quiz, questionId: string, workspace: Workspace, env: ToolEnv): Promise<ToolResult> {
  const spot = questionOf(quiz, questionId);
  if (isFailure(spot)) return spot;
  const { round } = spot;
  const shape = shapeOf(round, env.registries);
  if (shape) return fail(`Nothing was removed: a "${kindOut(round.kind, env.registries.rounds)}" round has a fixed shape — exactly ${String(shape.count)} ${shape.count === 1 ? "question" : "questions"} — so none can be removed. Change it with update_question, or remove the whole round.`);
  if (!canRemoveQuestion(round, env.registries)) return fail(`Nothing was removed: this round keeps at least ${String(env.registries.rounds.get(round.kind)?.minQuestions ?? 0)} question. Remove the whole round instead ("what": "round"), or change the question with update_question.`);
  const saved = await save(workspace, deleteQuestion(quiz, questionId, env.registries));
  return saved ?? done(`The question was removed; the round now has ${String(round.questions.length - 1)}.`, { roundId: round.id });
}

/** Deletes a round after the person said yes; the quiz is read again then, because it may have changed meanwhile. */
async function removeRound(quizId: string, roundId: string, workspace: Workspace): Promise<ToolResult> {
  const answer = await workspace.confirm({ what: "round", quizId, roundId });
  const refused = notAgreed(answer);
  if (refused) return refused;
  const fresh = await quizOf(workspace, quizId);
  if (isFailure(fresh)) return fresh;
  const place = roundOf(fresh.quiz, roundId);
  if (isFailure(place)) return done("The round is already gone.", { quizId });
  const saved = await save(workspace, deleteRound(fresh.quiz, roundId));
  return saved ?? done(`The person agreed: the round was deleted with its questions (${String(place.round.questions.length)}).`, { quizId });
}

/** `remove_item`: a question, a round or a quiz. */
export const removeItemTool: Tool = defineTool({
  name: "remove_item",
  title: "Remove a question, a round or a quiz",
  description: "Removes one thing. A question is removed at once. A round (with its questions) or a whole quiz is deleted only after the person says yes in the app: the call waits for them, and when they say no nothing is deleted and you must not ask again. Special rounds (pyramid, safe, laugh, task) keep their fixed number of questions; the tiebreak keeps at least one — remove such a round whole instead.",
  hints: ASKS,
  properties: {
    quizId: QUIZ_ID,
    what: { type: "string", enum: [...KINDS], description: "What to remove: a question, a round, or the whole quiz." },
    id: { type: "string", description: "The id of the question or the round. Not needed when the whole quiz is removed." },
  },
  required: ["quizId", "what"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const what = wordField(input, "what", KINDS);
    const id = optionalId(input, "id");
    if (what !== undefined && what !== "quiz" && id === undefined && input.problems.length === 0) input.problems.push(`"id" is required: the id of the ${what} to remove.`);
    const refused = refusal(input);
    if (refused || what === undefined) return refused ?? fail("Nothing was done: \"what\" is required.");
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    if (what === "question") return removeQuestion(stored.quiz, id ?? "", workspace, env);
    if (what === "round") {
      const place = roundOf(stored.quiz, id ?? "");
      return isFailure(place) ? place : removeRound(quizId, place.round.id, workspace);
    }
    if (id !== undefined && id !== quizId) return fail("Nothing was deleted: \"what\" is \"quiz\", but \"id\" is not the quiz's id. Leave \"id\" out to delete the whole quiz, or set \"what\" to \"round\" or \"question\".");
    const answer = await workspace.confirm({ what: "quiz", quizId });
    const notDone = notAgreed(answer);
    if (notDone) return notDone;
    const removed = outcomeFailure(answer === "gone" ? { ok: false, reason: "gone" } : await workspace.remove(quizId));
    return removed ?? done("The person agreed: the quiz was deleted.", { quizId });
  },
});
