// `set_media` (docs/agents/media/SPEC.md §5a): what one question plays. It asks the person for a file, takes a free clip
// from Wikimedia Commons, cuts the clip that is there or takes it off. Everything the quiz alone can tell is checked here,
// before the app does anything; no file's bytes pass through (media PLAN fence 4).
import { CUT_MIN_SECONDS, type MediaEntry, WANTED_PER_QUIZ_MAX, isSupported } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, type WantedPlace, isCutRange, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { QUESTION_ID, QUIZ_ID, defineTool } from "../define.ts";
import { type QuestionSpot, questionOf, quizOf } from "../find.ts";
import { refusal, requiredId } from "../input.ts";
import { notesText } from "../issues.ts";
import { type Part, type PlaceNow, mediaFields, mediaJob } from "../media-job.ts";
import { askedText, cutText, noRoom, notInside, refusedText, secondsText, undoText } from "../media-words.ts";
import { showsFiles } from "../pictures.ts";
import { done, fail, isFailure } from "../result.ts";
import type { MediaSpot } from "../media-types.ts";
import type { Failure, StoredQuiz, Tool, ToolEnv, ToolResult, Workspace } from "../types.ts";
import { placeOut, roomBytes } from "../view-media.ts";

/** A part that ends this far past the clip's end is rounding, in seconds. */
const ROUNDING = 0.5;

/** A call whose quiz and question were found. */
interface Call {
  readonly spot: MediaSpot;
  readonly stored: StoredQuiz;
  readonly at: QuestionSpot;
  readonly now: PlaceNow;
  readonly workspace: Workspace;
  readonly env: ToolEnv;
}

/** What is at the place: its clip or picture, and the file it waits for. */
function placeNow({ quiz, media }: StoredQuiz, { question }: QuestionSpot, place: WantedPlace, env: ToolEnv): PlaceNow {
  const id = (place === "answer" ? question.answerMedia : question.media)?.id;
  const entry: MediaEntry | undefined = media.find((one) => one.id === id);
  const wanted = wantedFiles(quiz, env.registries).find((slot) => slot.questionId === question.id && slot.place === place)?.wanted;
  return { clip: entry?.type === "image" ? undefined : entry, isPicture: entry?.type === "image", wanted };
}

/** The answer of a change: the sentence, the question's ids and what its place holds now. */
async function answer(call: Call, text: string): Promise<ToolResult> {
  const { spot, at, workspace, env } = call;
  const after = await workspace.read(spot.quizId);
  return done(text, { questionId: at.question.id, roundId: at.round.id, ...(after ? placeOut(after, spot.questionId, spot.place, env.registries) : {}) });
}

/** The refusal of the app, in words. */
function refused(call: Call, reason: Parameters<typeof refusedText>[0]): Failure {
  const { quiz, media } = call.stored;
  return fail(refusedText(reason, { seconds: call.now.clip?.seconds, roomBytes: roomBytes(quiz, media) }));
}

/** Why the question cannot wait for one more file; `undefined` when it can. */
function closed({ stored, at, now, env }: Call): string | undefined {
  if (!isSupported(at.question, env.registries)) return "Nothing was changed: the question is of a kind this version of Quizmage does not know.";
  if (!showsFiles(at.round, env)) return "Nothing was changed: audio and video play only in standard and Safe rounds, not in this round.";
  const isFull = now.wanted === undefined && wantedFiles(stored.quiz, env.registries).length >= WANTED_PER_QUIZ_MAX;
  return isFull ? `Nothing was changed: the quiz already waits for ${String(WANTED_PER_QUIZ_MAX)} files, the most it can. The person adds some first, or take a wait back with \`remove\`.` : undefined;
}

/** Asks for a file; a free clip is fetched within the call. */
async function ask(call: Call, wanted: WantedFile, notes: readonly string[]): Promise<ToolResult> {
  const { stored, now, workspace, spot } = call;
  const why = closed(call);
  if (why !== undefined) return fail(why);
  const room = roomBytes(stored.quiz, stored.media);
  if (wanted.free && room === 0) return fail(noRoom(room));
  const outcome = await workspace.media.set(spot, wanted);
  if (!outcome.ok) return refused(call, outcome.reason);
  return answer(call, `${askedText(outcome, { type: wanted.type, hadClip: now.clip !== undefined, roomBytes: room })}${notesText(notes)}`);
}

/** Why the clip cannot be cut to the part; `undefined` when it can, as far as its length is known. */
function badPart({ from = 0, to }: Part, seconds: number | undefined): string | undefined {
  const end = to ?? seconds;
  const isInside = isCutRange(from, end) && (seconds === undefined || (from <= seconds - CUT_MIN_SECONDS && (end ?? 0) <= seconds + ROUNDING));
  if (!isInside) return notInside(seconds);
  const isWhole = seconds !== undefined && from === 0 && (end ?? 0) >= seconds;
  return isWhole ? `Nothing was changed: the clip is ${secondsText(seconds)} long already, so there is nothing to cut off.` : undefined;
}

/** Cuts the clip that is there. */
async function cut(call: Call, part: Part): Promise<ToolResult> {
  const seconds = call.now.clip?.seconds;
  const why = badPart(part, seconds);
  if (why !== undefined) return fail(why);
  const outcome = await call.workspace.media.cut(call.spot, part);
  return outcome.ok ? answer(call, cutText(outcome, seconds)) : refused(call, outcome.reason);
}

/** Takes off what is there: the clip, the wait, and the kind of a question that then plays nothing. */
async function remove(call: Call): Promise<ToolResult> {
  const { now, at, spot, workspace, env } = call;
  if (now.isPicture) return fail("Nothing was changed: this file is a picture. Take it off with update_question: `clear` with \"picture\" or \"answerPicture\".");
  const plays = spot.place === "question" ? env.registries.kinds.get(at.question.kind)?.mediaType : null;
  const isClipKind = plays === "audio" || plays === "video";
  if (!now.clip && !now.wanted && !isClipKind) return fail("Nothing was changed: the question has no audio or video there and waits for none.");
  const outcome = await workspace.media.remove(spot);
  if (!outcome.ok) return refused(call, outcome.reason);
  const what = now.clip ? "The clip was taken off." : "The person is no longer asked for this file.";
  const said = [...(now.clip || now.wanted ? [what] : []), ...(isClipKind ? ["The question is a text question now."] : [])];
  return answer(call, [...said, undoText(outcome)].join(" "));
}

/** `set_media`: one question's sound or film. */
export const setMediaTool: Tool = defineTool({
  name: "set_media",
  title: "Set a question's audio or video",
  description: "Sets what one question plays: asks the person for a file (`want`), takes a free clip from Wikimedia Commons (`want` with `free`), cuts the clip it has (`from` / `to` alone, in seconds of that clip), or takes it off (`remove`). With `want`, `from` and `to` are the part of the new file to keep. Files never pass through you: the person's stay on their device, and no web address is fetched. Standard and Safe rounds only.",
  // Its answer names a file and its author as strangers wrote them (SPEC R6).
  hints: { readOnly: false, asksPerson: false, returnsUserText: true },
  properties: {
    quizId: QUIZ_ID,
    questionId: QUESTION_ID,
    place: { type: "string", enum: ["question", "answer"], description: "Its own clip (\"question\", when left out) or one played with the answer." },
    type: { type: "string", enum: ["audio", "video"], description: "Needed when the question has no clip there and waits for none." },
    want: { type: "string", description: "What the person should add, in words they can find it by (\"The first 20 s of the Bulgarian anthem\"), up to 200 characters." },
    name: { type: "string", description: "Words the file's name is matched by when the person picks many at once (\"Mila Rodino\")." },
    free: { type: ["string", "object"], description: "A Commons file (\"File:….ogg\", from find_free_media) or { \"of\": \"Bulgaria\", \"play\": \"anthem\" } (audio, anthem, voice, pronunciation; in video: video)." },
    from: { type: "number", minimum: 0, description: "Where the part to keep starts, in seconds." },
    to: { type: "number", minimum: 0, description: "Where it ends, in seconds." },
    remove: { type: "boolean", description: "true takes the clip off, or stops asking for one." },
  },
  required: ["quizId", "questionId"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const questionId = requiredId(input, "questionId");
    const fields = mediaFields(input);
    const wrong = refusal(input);
    if (wrong) return wrong;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const at = questionOf(stored.quiz, questionId);
    if (isFailure(at)) return at;
    const now = placeNow(stored, at, fields.place, env);
    const job = mediaJob(fields, at, now, env);
    if (isFailure(job)) return job;
    const call: Call = { spot: { quizId, questionId, place: fields.place }, stored, at, now, workspace, env };
    if (job.kind === "ask") return ask(call, job.wanted, job.notes);
    return job.kind === "cut" ? cut(call, job.part) : remove(call);
  },
});
