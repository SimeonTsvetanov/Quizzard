// Every tool against anything an assistant may send (docs/agents/SPEC.md R3, R4): whatever the input is, the tool
// answers — it never throws —, the answer stays under the size limit, and a refusal has changed nothing.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import fc from "fast-check";
import { beforeAll, describe, it } from "vitest";
import { fakeWorkspace } from "../src/fake.ts";
import { RESULT_MAX, TOOLS, type Tool, type ToolResult } from "../src/index.ts";
import { exampleQuiz } from "./helpers.ts";

let quiz: Quiz;
beforeAll(async () => { quiz = await exampleQuiz(); });

/** The size of an answer as a door sends it: its sentence and its data. */
function sizeOf(result: ToolResult): number {
  return result.text.length + (result.ok && result.data !== undefined ? JSON.stringify(result.data).length : 0);
}

/** Runs a tool on a fresh workspace holding the example quiz; throws (failing the property) when a rule is broken. */
async function holds(tool: Tool, input: unknown, confirms: boolean): Promise<void> {
  const workspace = fakeWorkspace({ quizzes: [quiz], confirms });
  const before = JSON.stringify(workspace.quiz(quiz.id));
  // The tool's own function, not `runTool`: nothing here catches what it throws.
  const result = await tool.run(input, workspace);
  if (typeof result.text !== "string" || result.text === "") throw new Error("an answer without a sentence");
  if (sizeOf(result) > RESULT_MAX) throw new Error(`an answer of ${String(sizeOf(result))} characters`);
  if (result.ok) return;
  if (workspace.writes !== 0) throw new Error(`a refusal after ${String(workspace.writes)} writes`);
  if ((await workspace.list()).length !== 1 || JSON.stringify(workspace.quiz(quiz.id)) !== before) throw new Error("a refusal changed the quiz");
}

/** Ids of the example quiz, and texts that are none. */
function someId(): fc.Arbitrary<unknown> {
  const real = [quiz.id, ...quiz.rounds.map((round) => round.id), ...quiz.rounds.flatMap((round) => round.questions.map((question) => question.id))];
  return fc.oneof({ weight: 4, arbitrary: fc.constantFrom(...real) }, fc.string(), fc.constantFrom("", "nope", " ", "x".repeat(200)));
}

/** A value for one field of a tool: what its schema asks for, something near it, or anything at all. */
function fieldValue(name: string): fc.Arbitrary<unknown> {
  const draftQuestion = fc.record({ q: fc.string(), a: fc.oneof(fc.string(), fc.boolean(), fc.integer()), options: fc.array(fc.string(), { maxLength: 9 }), correct: fc.oneof(fc.integer({ min: -1, max: 9 }), fc.string({ maxLength: 2 })), accepted: fc.array(fc.string(), { maxLength: 6 }), digit: fc.integer({ min: -2, max: 12 }), picture: fc.string() }, { requiredKeys: [] });
  const draftRound = fc.record({ type: fc.constantFrom("standard", "pyramid", "safe", "laugh", "task", "tiebreak", "wheel"), name: fc.string(), text: fc.string(), questions: fc.array(draftQuestion, { maxLength: 6 }) }, { requiredKeys: [] });
  const shaped: Readonly<Record<string, fc.Arbitrary<unknown>>> = {
    quiz: fc.record({ name: fc.string(), language: fc.constantFrom("en", "bg", "de", "xx"), teams: fc.integer({ min: -3, max: 80 }), rounds: fc.array(draftRound, { maxLength: 4 }), tiebreak: fc.array(draftQuestion, { maxLength: 3 }) }, { requiredKeys: [] }),
    round: draftRound,
    questions: fc.array(draftQuestion, { maxLength: 8 }),
    what: fc.constantFrom("question", "round", "quiz", "everything"),
    clear: fc.array(fc.constantFrom("explanation", "note", "seconds", "points", "picture", "answerPicture", "rules", "x"), { maxLength: 3 }),
    language: fc.constantFrom("en", "bg", "de", "xx"),
  };
  const plain = fc.oneof(fc.string(), fc.integer({ min: -5, max: 500 }), fc.double(), fc.boolean(), fc.constant(null), fc.array(fc.string(), { maxLength: 4 }));
  const near = name.endsWith("Id") || name === "id" ? someId() : (shaped[name] ?? plain);
  return fc.oneof({ weight: 5, arbitrary: near }, { weight: 1, arbitrary: fc.jsonValue() });
}

/** An object with some of the tool's fields — and now and then one it does not have. */
function shapedInput(tool: Tool): fc.Arbitrary<unknown> {
  const names = Object.keys(tool.inputSchema.properties);
  const fields = Object.fromEntries(names.map((name) => [name, fieldValue(name)]));
  return fc.tuple(fc.record(fields, { requiredKeys: [] }), fc.record(Object.fromEntries(tool.inputSchema.required.map((name) => [name, fieldValue(name)]))), fc.option(fc.jsonValue(), { nil: undefined }))
    .map(([some, needed, extra]) => ({ ...some, ...needed, ...(extra === undefined ? {} : { somethingElse: extra }) }));
}

describe.each(TOOLS.map((tool) => [tool.name, tool] as const))("%s, whatever it is sent", (_name, tool) => {
  it("answers any JSON value without throwing, within the size limit, and a refusal changes nothing", async () => {
    await fc.assert(fc.asyncProperty(fc.jsonValue(), fc.boolean(), (input, confirms) => holds(tool, input, confirms)), { numRuns: 150 });
  });

  it("answers inputs shaped like its own — right ids, wrong ids, wrong types, extra fields — the same way", async () => {
    await fc.assert(fc.asyncProperty(shapedInput(tool), fc.boolean(), (input, confirms) => holds(tool, input, confirms)), { numRuns: 250 });
  });
});
