// Shared by the tests: a fake workspace that already holds the draft example as a quiz (made through `create_quiz`
// itself), and short ways to call a tool and read its answer.
import type { Quiz, Round } from "@simeonts/quizzard-quiz-core";
import { DRAFT_EXAMPLE } from "@simeonts/quizzard-quiz-core/draft";
import { type FakeOptions, type FakeWorkspace, fakeWorkspace } from "../src/fake.ts";
import { type JsonObject, type ToolResult, type Workspace, runTool } from "../src/index.ts";

/** Calls a tool by name. */
export function call(workspace: Workspace, name: string, input: unknown): Promise<ToolResult> {
  return runTool(name, input, workspace);
}

/** The data of a good answer as an object; throws (with the refusal) when the tool refused. */
export function dataOf(result: ToolResult): JsonObject {
  if (!result.ok) throw new Error(`the tool refused: ${result.text}`);
  const { data } = result;
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("the answer has no data object");
  return data as JsonObject;
}

/** A text field of an answer's data (an id); throws when it is not a text. */
export function textIn(data: JsonObject, name: string): string {
  const value = data[name];
  if (typeof value !== "string") throw new Error(`the answer's data has no text "${name}"`);
  return value;
}

/** The text of a refusal; throws when the tool did its work. */
export function refusalOf(result: ToolResult): string {
  if (result.ok) throw new Error(`the tool did not refuse: ${result.text}`);
  return result.text;
}

/** The draft example made into a quiz in a first workspace, to seed others with. */
export async function exampleQuiz(): Promise<Quiz> {
  const first = fakeWorkspace();
  const made = dataOf(await call(first, "create_quiz", { quiz: DRAFT_EXAMPLE }));
  return first.quiz(textIn(made, "quizId"));
}

/** A workspace holding the example quiz (rounds: standard, pyramid, safe, laugh, tiebreak), with its id. */
export async function exampleWorkspace(options: Omit<FakeOptions, "quizzes"> = {}): Promise<{ readonly workspace: FakeWorkspace; readonly quizId: string; readonly round: (kind: string) => Round }> {
  const quiz = await exampleQuiz();
  const workspace = fakeWorkspace({ ...options, quizzes: [quiz] });
  return {
    workspace,
    quizId: quiz.id,
    round: (kind) => {
      const found = workspace.quiz(quiz.id).rounds.find((round) => round.kind === kind);
      if (!found) throw new Error(`no ${kind} round`);
      return found;
    },
  };
}

/** A list of `count` standard draft questions. */
export function draftQuestions(count: number): readonly JsonObject[] {
  return Array.from({ length: count }, (_unused, index) => ({ q: `Question ${String(index + 1)}?`, a: `Answer ${String(index + 1)}` }));
}
