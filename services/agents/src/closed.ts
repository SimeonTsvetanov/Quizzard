// What the relay answers by itself while a device's app is closed (docs/agents/SPEC.md §4d): the guide, and the check
// of a new quiz — with the app's own code (agent-tools, which reads a draft with the quiz core), so a quiz the relay
// takes is one the app will take, and a refused one is refused in the app's own sentences. Nothing here keeps anything:
// the quiz is read in memory, and device.ts seals what passed.
import type { LinkTool } from "@simeonts/quizzard-quiz-agent-link";
import { type Failure, type NewQuiz, type Workspace, asksForClips, guideWithoutClips, isFailure, readNewQuiz, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import { CLIPS_NEED_NEWER } from "./words.ts";

/** The two tools that work with the app closed. */
export const GUIDE_TOOL = "get_guide";
export const CREATE_TOOL = "create_quiz";
export const LIST_TOOL = "list_quizzes";

/** The tool whose presence says that an app takes audio and video from an assistant: it came with the reader that knows them. */
const MEDIA_TOOL = "set_media";

/**
 * Whether the device's app takes audio and video in a new quiz: its last `hello` offered `set_media`. An app before that
 * reads a quiz without them and says nothing, so the clips would be lost; the relay, which may know more than the app,
 * then neither teaches nor takes them (README "Order of a release").
 * @param tools - the tools of the app's last `hello`, as the device keeps them; `null` when it never said one
 */
export function takesClips(tools: string | null): boolean {
  // Safe: the text is what the device kept of a `hello` that agent-link's reader checked field by field.
  return tools !== null && (JSON.parse(tools) as readonly LinkTool[]).some((tool) => tool.name === MEDIA_TOOL);
}

const NOT_HERE = { ok: false, reason: "busy" } as const;

/**
 * The app's side as the relay stands in for it: there is no quiz here to list, read or change. Only what a draft's
 * reading asks for is real — the time and new ids; the names and the language are English, and the app reads the quiz
 * again with its own when it adds it.
 * @param now - milliseconds since the epoch
 */
function closedWorkspace(now: number): Workspace {
  return {
    list: () => Promise.resolve([]),
    read: () => Promise.resolve(undefined),
    replace: () => Promise.resolve(NOT_HERE),
    create: () => Promise.resolve(NOT_HERE),
    remove: () => Promise.resolve(NOT_HERE),
    confirm: () => Promise.resolve("busy"),
    open: () => Promise.resolve(false),
    media: { set: () => Promise.resolve(NOT_HERE), cut: () => Promise.resolve(NOT_HERE), remove: () => Promise.resolve(NOT_HERE), search: () => Promise.resolve(NOT_HERE) },
    now: () => new Date(now).toISOString(),
    ids: () => crypto.randomUUID(),
    language: "en",
    names: { quiz: "Quiz", round: (number) => `Round ${String(number)}`, tiebreak: () => Promise.resolve("Tiebreak") },
  };
}

/** What a closed app's call came to: a sentence, and whether it is a refusal. */
export interface ClosedAnswer {
  readonly ok: boolean;
  readonly text: string;
}

/**
 * The guide, as the app's own `get_guide` answers it; without audio and video for an app that does not take them.
 * @param input - what the assistant sent
 * @param now - milliseconds since the epoch
 * @param hasClips - whether the device's app takes audio and video (`takesClips`)
 */
export async function guideAnswer(input: unknown, now: number, hasClips: boolean): Promise<ClosedAnswer> {
  const { ok, text } = hasClips ? await runTool(GUIDE_TOOL, input, closedWorkspace(now)) : guideWithoutClips(input);
  return { ok, text };
}

/**
 * Reads what an assistant sent to `create_quiz` exactly as the app would, keeping nothing. A quiz that names audio or
 * video is refused for an app that does not take them.
 * @param input - what the assistant sent
 * @param now - milliseconds since the epoch
 * @param hasClips - whether the device's app takes audio and video (`takesClips`)
 * @returns the quiz as read (only its counts and notes are used), or the app's own refusal
 */
export async function readClosedQuiz(input: unknown, now: number, hasClips: boolean): Promise<NewQuiz | Failure> {
  try {
    // Before the reading, whose own sentences about a clip would teach what this app cannot take.
    if (!hasClips && asksForClips(input)) return { ok: false, text: CLIPS_NEED_NEWER };
    return await readNewQuiz(input, closedWorkspace(now));
  } catch {
    // Nothing of the error is said: its message may quote the quiz.
    return { ok: false, text: "Nothing was saved: the quiz could not be read. Check it against get_guide and send the whole quiz again." };
  }
}

export { isFailure };
