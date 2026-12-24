// The one catalogue (SPEC §1: "one list of tools, two doors"): every tool an assistant gets, in the order a door
// lists them — reading first, then making, changing, moving, removing and showing.
import { fail, oversized, shown } from "./result.ts";
import { checkQuiz } from "./tools/check.ts";
import { addQuestionsTool, addRoundTool, createQuizTool } from "./tools/create.ts";
import { findFreeMediaTool } from "./tools/find-free-media.ts";
import { moveItemTool, openInAppTool } from "./tools/move.ts";
import { getGuide, getQuiz, getRound, listQuizzes } from "./tools/read.ts";
import { removeItemTool } from "./tools/remove.ts";
import { setMediaTool } from "./tools/set-media.ts";
import { updateQuestionTool } from "./tools/update-question.ts";
import { updateQuizTool, updateRoundTool } from "./tools/update-round.ts";
import type { Tool, ToolEnv, ToolResult, Workspace } from "./types.ts";

/** Longest tool name (the browsers' budget for WebMCP tools). */
export const NAME_MAX = 30;
/** Longest tool description, in characters. */
export const DESCRIPTION_MAX = 500;
/** Longest description of one input field, in characters. */
export const PARAMETER_DESCRIPTION_MAX = 150;

/** Every tool, in listing order. */
export const TOOLS: readonly Tool[] = [
  getGuide, listQuizzes, getQuiz, getRound, checkQuiz, findFreeMediaTool, createQuizTool, addRoundTool, addQuestionsTool, updateQuestionTool, setMediaTool, updateRoundTool,
  updateQuizTool, moveItemTool, removeItemTool, openInAppTool,
];

/**
 * The tool of a name; `undefined` when the catalogue has none.
 * @param name - the name an assistant called
 */
export function findTool(name: string): Tool | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/**
 * Runs a tool by its name: what a door calls. It never throws: an unknown name, an input over `INPUT_MAX` and a
 * failure inside a tool or the workspace all come back as a refusal the assistant can read.
 * @param name - the name an assistant called
 * @param input - what it sent
 * @param workspace - the app's side
 * @param env - the registries; the app's shared ones when left out
 */
export async function runTool(name: string, input: unknown, workspace: Workspace, env?: ToolEnv): Promise<ToolResult> {
  const tool = findTool(name);
  if (!tool) return fail(`There is no tool ${shown(name)}. The tools are: ${TOOLS.map((one) => one.name).join(", ")}.`);
  // Before anything reads it: a door that queues calls asks the same before it queues (`oversized`).
  const tooLarge = oversized(input);
  if (tooLarge) return tooLarge;
  try {
    return await tool.run(input, workspace, env);
  } catch {
    // Nothing of the error goes to the assistant: its message may hold a person's text or a path.
    return fail(`${tool.name} failed inside the app; it is not known whether anything was changed. Read the quiz again before you go on, and tell the person if it happens twice.`);
  }
}
