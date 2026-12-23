// How a tool is written: its words, its fields and a function that gets the input already opened (an object with
// only known fields, the required ones there). `defineTool` builds the schema a door sends and wraps the function so
// that every answer leaves the catalogue under the size limit and names no id that is not shaped like one.
import { defaultRegistries } from "@simeonts/quizzard-quiz-core";
import { type Input, openInput } from "./input.ts";
import { capped, withSafeIds } from "./result.ts";
import type { InputSchema, PropertySchema, Tool, ToolEnv, ToolHints, ToolResult, Workspace } from "./types.ts";

/** The app's shared registries: what a tool uses when a caller gives no other. */
export const defaultToolEnv: ToolEnv = { registries: defaultRegistries };

/** What a tool is written as. */
export interface ToolSpec {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly hints: ToolHints;
  readonly properties: Readonly<Record<string, PropertySchema>>;
  readonly required?: readonly string[];
  run(input: Input, workspace: Workspace, env: ToolEnv): Promise<ToolResult>;
}

/** A tool that only reads and returns no text a person typed. */
export const READS: ToolHints = { readOnly: true, asksPerson: false, returnsUserText: false };
/** A tool that only reads and returns text a person typed (untrusted for the assistant, SPEC R6). */
export const READS_USER_TEXT: ToolHints = { readOnly: true, asksPerson: false, returnsUserText: true };
/** A tool that changes something a person can undo: done at once. */
export const CHANGES: ToolHints = { readOnly: false, asksPerson: false, returnsUserText: false };
/** A tool that may ask the person in the app first (SPEC R2). */
export const ASKS: ToolHints = { readOnly: false, asksPerson: true, returnsUserText: false };

/** The field every tool about one quiz starts with. */
export const QUIZ_ID: PropertySchema = { type: "string", description: "The quiz's id, as list_quizzes or create_quiz gave it." };
/** The field that names a round. */
export const ROUND_ID: PropertySchema = { type: "string", description: "The round's id, as get_quiz gave it." };
/** The field that names a question. */
export const QUESTION_ID: PropertySchema = { type: "string", description: "The question's id, as get_round gave it." };

/**
 * Makes a tool of the catalogue.
 * @param spec - its words, fields and function
 */
export function defineTool(spec: ToolSpec): Tool {
  const inputSchema: InputSchema = { type: "object", properties: spec.properties, required: spec.required ?? [], additionalProperties: false };
  return {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    inputSchema,
    hints: spec.hints,
    run: async (input, workspace, env = defaultToolEnv) => {
      const result = capped(await spec.run(openInput(input, inputSchema), workspace, env));
      // An id of a stored quiz that is not shaped like one never leaves the catalogue (SPEC R6).
      return result.ok && result.data !== undefined ? { ...result, data: withSafeIds(result.data) } : result;
    },
  };
}
