/**
 * @simeonts/quizzard-quiz-agent-tools — the one catalogue of tools an AI assistant gets in the Quiz creator
 * (docs/agents/SPEC.md §4a, §4c): each tool's name, title, description, input schema, hints and a function over a
 * small `Workspace`. A door (WebMCP in the browser, the relay for MCP clients) lists `TOOLS` and calls `runTool`;
 * the creator gives the real workspace, the tests the fake one (`./fake`). No DOM, no storage, no network, no clock.
 *
 * Zod and CSP: the tools read drafts with the quiz core, whose schemas need Zod's `jitless` mode set first (see the
 * core's own note); the page that loads this package has done that for the core already.
 */
export * from "./catalogue.ts";
export { defaultToolEnv } from "./define.ts";
export { type DraftSide, type NewQuiz, asksForClips, readNewQuiz } from "./tools/create.ts";
export { guideWithoutClips } from "./tools/read.ts";
export { ID_HIDDEN, ID_MAX, INPUT_MAX, KIND_UNKNOWN, RESULT_MAX, isFailure, isId, oversized } from "./result.ts";
export type * from "./media-types.ts";
export { lateCutText } from "./media-words.ts";
export type * from "./types.ts";
export { summaryOf } from "./view.ts";
