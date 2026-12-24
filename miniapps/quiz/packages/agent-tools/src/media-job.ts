// What a `set_media` call asks for (docs/agents/media/SPEC.md §5a): asking for a file, cutting the clip there or taking
// it off. A file is read with the draft format's own reader — inside a throwaway round, as an answer is (answer.ts) — so
// what may be asked, and every sentence about what may not (an address is never fetched: media PLAN fence 5), is the same
// here as in a new quiz.
import { type Question, type Registries, sequentialIds } from "@simeonts/quizzard-quiz-core";
import { type DraftIssue, questionsFromDraft } from "@simeonts/quizzard-quiz-core/draft";
import type { WaitedFile, WantedFile, WantedPlace } from "@simeonts/quizzard-quiz-core/wanted";
import type { QuestionSpot } from "./find.ts";
import { type Input, has, flagField, numberField, textField, wordField } from "./input.ts";
import { draftRefusal, issueLines } from "./issues.ts";
import { fail } from "./result.ts";
import type { Failure, StoredQuiz, ToolEnv } from "./types.ts";

type ClipType = WaitedFile["type"];

/** The part of a file or a clip to keep, in seconds. */
export interface Part {
  readonly from?: number;
  readonly to?: number;
}

/** The fields of a call, read and typed; `free` is anything, and the draft's reader judges it. */
export interface MediaFields {
  readonly place: WantedPlace;
  readonly type: ClipType | undefined;
  readonly want: string | undefined;
  readonly name: string | undefined;
  readonly free: unknown;
  readonly part: Part;
  readonly isRemoving: boolean;
}

/** What the call asks for. */
export type MediaJob =
  | { readonly kind: "ask"; readonly wanted: WantedFile; readonly notes: readonly string[] }
  | { readonly kind: "cut"; readonly part: Part }
  | { readonly kind: "remove" };

/** The fields that say what to do. */
const DOING = ["want", "name", "free", "from", "to"] as const;

const SAY_WHAT = "Say what to do: `want` (the person is asked for a file), `free` with `want` (a free clip is fetched), `from` / `to` (the clip is cut) or `remove`.";

/**
 * Reads the fields; a wrong type, and "remove" with anything else, are problems on the input.
 * @param input - the call's input
 */
export function mediaFields(input: Input): MediaFields {
  const from = numberField(input, "from");
  const to = numberField(input, "to");
  const isRemoving = flagField(input, "remove") === true;
  const fields: MediaFields = {
    place: wordField(input, "place", ["question", "answer"]) ?? "question",
    type: wordField(input, "type", ["audio", "video"]),
    want: textField(input, "want"),
    name: textField(input, "name"),
    free: has(input, "free") ? input.values["free"] : undefined,
    part: { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) },
    isRemoving,
  };
  const isDoing = DOING.some((name) => has(input, name));
  if (isRemoving && isDoing) input.problems.push("\"remove\" goes alone: leave the other fields out, or leave \"remove\" out.");
  return fields;
}

/** The question's file and what it waits for at the place of a call. */
export interface PlaceNow {
  /** The stored clip there — never a picture. */
  readonly clip: StoredQuiz["media"][number] | undefined;
  /** The file there is a picture. */
  readonly isPicture: boolean;
  readonly wanted: WaitedFile | undefined;
}

/** Notes of the draft's reader under the call's own field names. */
function placed(issue: DraftIssue, spot: QuestionSpot): DraftIssue {
  const field = issue.path.replace(/^.*?questions\[\d+\]\.?/, "").replace(/^(?:audio|video)\.?/, "");
  return { ...issue, path: field === "" ? "want" : field, values: { ...issue.values, round: spot.roundIndex + 1, question: spot.index + 1 } };
}

/** The type of file a call is about: the one it names, else the one that is waited for or plays there. */
function typeOf(fields: MediaFields, now: PlaceNow, question: Question, registries: Registries): ClipType | undefined {
  const known = fields.type ?? now.wanted?.type ?? now.clip?.type ?? (fields.place === "question" ? registries.kinds.get(question.kind)?.mediaType : undefined);
  return known === "audio" || known === "video" ? known : undefined;
}

/** The request as the draft format writes one: with `want` a new one, without it the wait there is with the fields that were given. */
function requestOf(fields: MediaFields, wanted: WaitedFile | undefined): Readonly<Record<string, unknown>> {
  const given = { ...(fields.name === undefined ? {} : { name: fields.name }), ...(fields.free === undefined ? {} : { free: fields.free }), ...fields.part };
  if (fields.want !== undefined || wanted === undefined) return { want: fields.want, ...given };
  const { what, name, from, to, free } = wanted;
  const isNewPart = Object.keys(fields.part).length > 0;
  return { want: what, name, free, ...(isNewPart ? {} : { from, to }), ...given };
}

/**
 * What a call asks of a question.
 * @param fields - its fields, typed
 * @param spot - the question and its round
 * @param now - what is at the place
 * @param env - the registries
 * @returns the job, or the refusal in the draft's words
 */
export function mediaJob(fields: MediaFields, spot: QuestionSpot, now: PlaceNow, env: ToolEnv): MediaJob | Failure {
  if (fields.isRemoving) return { kind: "remove" };
  const isOnlyPart = fields.want === undefined && fields.name === undefined && fields.free === undefined;
  if (isOnlyPart && Object.keys(fields.part).length === 0) return fail(`Nothing was changed. ${SAY_WHAT}`);
  if (isOnlyPart && now.clip) return { kind: "cut", part: fields.part };
  const type = typeOf(fields, now, spot.question, env.registries);
  if (type === undefined) return fail("Nothing was changed: \"type\" is needed: \"audio\" or \"video\", because the question has no clip there and waits for none.");
  // Because the draft's reader works on whole questions: this one is read in an empty standard round and taken out again.
  const round = { ...spot.round, kind: "standard", questions: [] };
  const read = questionsFromDraft({ questions: [{ q: "x", a: "x", [type]: requestOf(fields, now.wanted) }] }, round, { ids: sequentialIds("scratch"), registries: env.registries });
  const issues = read.issues.map((issue) => placed(issue, spot));
  const [clip] = read.clips;
  if (clip && read.questions) return { kind: "ask", wanted: clip.wanted, notes: issueLines(issues, "fixed") };
  return draftRefusal(issues, "Fix this and call set_media again") ?? fail("Nothing was changed: the file could not be read from the call.");
}
