// Pictures by name in `update_question` (SPEC §4c): the assistant names a picture the way the draft format does
// (core draft/pictures.ts) and the question points at a new media id at once; the workspace fetches the file before
// it takes the change (`PendingPicture`, the same hand-over a pasted draft uses). Only where the creator shows
// pictures: a standard round's and a Safe's questions, and never over a question's own audio or video.
import { type Env, type MediaRef, type QuestionEdit, type Quiz, type Round, isApart, setQuestionKind, shapeOf } from "@simeonts/quizzard-quiz-core";
import { type PendingPicture, pictureFrom } from "@simeonts/quizzard-quiz-core/draft";
import type { QuestionSpot } from "./find.ts";
import { type Input, has } from "./input.ts";
import { fixedNote } from "./issues.ts";
import { fail } from "./result.ts";
import type { Failure, ToolEnv, Workspace } from "./types.ts";

/** What a call changes about a question's pictures. */
export interface PictureChange {
  /** The pictures the workspace must fetch. */
  readonly pending: readonly PendingPicture[];
  /** The media fields of the core's edit. */
  readonly edit: Pick<QuestionEdit, "media" | "answerMedia">;
  /** Changes the question's kind where its own picture comes or goes (a text question ⇄ a picture question). */
  apply(quiz: Quiz, env: Env): Quiz;
}

/** The kinds a question changes between when its own picture comes or goes. */
const TEXT_KIND = "text";
const PICTURE_KIND = "picture";

/** A named picture as a pending one with a new media id; a refusal when the name is none the creator can fetch. */
function pendingOf(value: unknown, field: string, spot: QuestionSpot, workspace: Workspace): PendingPicture | Failure {
  const ref = pictureFrom(value);
  if (!ref) return fail(`Nothing was changed. Fix this and call update_question again:\n${fixedNote(field, "picture-not-commons", { value: typeof value === "string" ? value : JSON.stringify(value) })}`);
  return { id: workspace.ids(), ref, path: field, place: { round: spot.roundIndex + 1, question: spot.index + 1 } };
}

/**
 * Whether the creator shows files in a question's round: a standard round or a Safe.
 * @param round - the round
 * @param env - the registries
 */
export function showsFiles(round: Round, env: ToolEnv): boolean {
  const shape = shapeOf(round, env.registries);
  return !isApart(round, env.registries.rounds) && (shape === undefined || shape.answerType === "digit");
}

/** Why the question cannot show pictures by name; `undefined` when it can. */
function closed(spot: QuestionSpot, env: ToolEnv): string | undefined {
  return showsFiles(spot.round, env) ? undefined : "Nothing was changed: pictures are shown only in standard and Safe rounds, not in this round.";
}

/** The question's own picture: set (a text question becomes a picture question) or removed (back to a text question). */
function ownPicture(input: Input, isCleared: boolean, spot: QuestionSpot, workspace: Workspace, env: ToolEnv): { readonly pending?: PendingPicture; readonly media?: MediaRef; readonly kind?: string } | Failure {
  const mediaType = env.registries.kinds.get(spot.question.kind)?.mediaType;
  if (isCleared && (mediaType === "audio" || mediaType === "video")) return fail(`Nothing was changed: this question's file is ${mediaType}, not a picture. Take it off with set_media with \`remove\`.`);
  if (!has(input, "picture")) return isCleared && mediaType === "image" ? { kind: TEXT_KIND } : {};
  if (mediaType === "audio" || mediaType === "video") return fail(`Nothing was changed: this question plays its own ${mediaType} file and cannot show a picture too. Take it off first with set_media with \`remove\`. An "answerPicture" can still be set.`);
  if (!env.registries.kinds.has(PICTURE_KIND)) return fail("Nothing was changed: this version of Quizmage has no picture questions.");
  const pending = pendingOf(input.values["picture"], "picture", spot, workspace);
  if ("ok" in pending) return pending;
  return { pending, media: { id: pending.id }, ...(mediaType === "image" ? {} : { kind: PICTURE_KIND }) };
}

/**
 * Reads the picture fields of an `update_question` call.
 * @param input - the call's input
 * @param clear - the fields the call takes back to none
 * @param spot - the question and its round
 * @param workspace - gives the new media ids
 * @param env - the registries
 */
export function readPictures(input: Input, clear: readonly string[], spot: QuestionSpot, workspace: Workspace, env: ToolEnv): PictureChange | Failure {
  const none: PictureChange = { pending: [], edit: {}, apply: (quiz) => quiz };
  const isTouched = has(input, "picture") || has(input, "answerPicture");
  if (!isTouched && !clear.includes("picture") && !clear.includes("answerPicture")) return none;
  const refusal = isTouched ? closed(spot, env) : undefined;
  if (refusal !== undefined) return fail(refusal);
  const own = ownPicture(input, clear.includes("picture"), spot, workspace, env);
  if ("ok" in own) return own;
  const answer = has(input, "answerPicture") ? pendingOf(input.values["answerPicture"], "answerPicture", spot, workspace) : undefined;
  if (answer && "ok" in answer) return answer;
  const answerEdit = answer ? { answerMedia: { id: answer.id } } : {};
  return {
    pending: [...(own.pending ? [own.pending] : []), ...(answer ? [answer] : [])],
    edit: { ...(own.media ? { media: own.media } : {}), ...(clear.includes("answerPicture") ? { answerMedia: null } : answerEdit) },
    apply: (quiz, core) => (own.kind === undefined ? quiz : setQuestionKind(quiz, spot.question.id, own.kind, core)),
  };
}
