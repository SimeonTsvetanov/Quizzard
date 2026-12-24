// The editor's side of a question's file (SPEC F7, §3.5): what the kind's picker asks for is done here — a picked file
// goes in by the one way there is (file-slot.ts), a clip is cut in the window first (media/cut/dialog.ts), and a file
// taken off or swapped can be had back (Undo).
import { MEDIA_RULES, type MediaEntry, type MediaType, type Question, type Quiz, type WaitedFile, answerMediaOf, changeQuestion, editQuestion, findQuestion, mediaOf, mediaUses, mimeOf, musicOf, withMedia } from "@simeonts/quizzard-quiz-core";
import { stillOf } from "@simeonts/quizzard-quiz-player/render";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { canCut, cutFormat, cutReason, mustCut } from "../media/cut/can-cut.ts";
import { type CutMade, type KeptPart, withinSource } from "../media/cut/made.ts";
import { formatName } from "../media/refusal-text.ts";
import { bytesText } from "../format.ts";
import type { QuestionFiles } from "../ui-registry.ts";
import { offerUndo } from "./common.ts";
import { type FileSlot, SLOTS, type Taken, type Taking, giveBack, takeFile } from "./file-slot.ts";
import { waitedFor } from "./waiting.ts";
import { offerWaitUndo } from "./wanted-lines.ts";

export type { FileSlot } from "./file-slot.ts";

/** How a question lost its file: taken off, swapped for another, or dropped by a change of kind. */
export type MediaLoss = "removed" | "replaced";

/**
 * After a question lost its file: a toast with Undo that gives the question its kind and its file back, and the file it
 * still waited for in that place (`giveBack`). The file itself is still on the device — unused files are only cleared when
 * the quiz is opened in a later visit (app/open-quiz.ts) — so Undo has nothing to load.
 * @param app - the mounted creator
 * @param before - the question as it was, with its file
 * @param entry - the description of that file
 * @param how - what happened to it
 * @param slot - the question's own file (the default), or the picture shown with its answer
 * @param after - draws what shows the file besides the editor
 */
export function offerMediaUndo(app: App, before: Question, entry: MediaEntry, how: MediaLoss, slot: FileSlot = "question", after: () => void = () => undefined): void {
  offerUndo(app, app.t(`media.${how}.${entry.type}`), giveBack(before, slot), () => {
    const now = app.current;
    if (now) app.change(now.quiz, withMedia(now.media, entry));
    if (app.route.screen === "editor" && app.route.question === before.id) app.draw(SLOTS[slot].focus);
    else if (slot === "music") app.draw();
    after();
  });
}

/**
 * After another kind was picked for a question: when its file went with the old kind, or the file it waited for, that is
 * said with Undo — the kind, the file and the wait come back together. Nothing is said when the question lost neither.
 * @param app - the mounted creator, with the kind already changed
 * @param before - the question as it was
 */
export function offerKindUndo(app: App, before: Question): void {
  const now = app.current;
  const after = now ? findQuestion(now.quiz, before.id)?.question : undefined;
  if (!now || !after) return;
  const lost = after.media === undefined ? mediaOf(before, now.media) : undefined;
  if (lost) offerMediaUndo(app, before, lost, "removed");
  else if (after.wanted === undefined && waitedFor(before, "question", app.env.registries)) {
    offerWaitUndo(app, before, "question", undefined, () => {
      if (app.route.screen === "editor" && app.route.question === before.id) app.draw('input[name="quiz-kind"]:checked');
    });
  }
}

/**
 * What a picked file is, by its type or its name's ending: a clip with sound and picture, a sound, else a picture.
 * @param file - the picked file
 */
export function fileType(file: File): MediaType {
  const mime = mimeOf(file.type, file.name);
  if (mime.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name)) return "video";
  if (mime.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|oga|aac|flac|opus)$/i.test(file.name)) return "audio";
  return "image";
}

/** Why a picked clip that was not cut is not in: its size or its format, never "one or the other" (audit 2026-12-11, B-04). */
function mustCutText(app: App, file: File, type: "audio" | "video", maxBytes: number): string {
  const { t, lang } = app;
  if (cutReason(type, file) === "too-big") return t("media.mustCutBig", { name: file.name, size: bytesText(file.size, lang), limit: bytesText(maxBytes, lang) });
  return t("media.mustCutFormat", { name: file.name, format: formatName(file.name, file.type) || file.type, to: cutFormat(type) });
}

/** Whether a picked file must be cut before a quiz takes it. */
function mustBeCut(type: MediaType, file: File): boolean {
  return mustCut(type, file, mimeOf(file.type, file.name));
}

/** Takes a file, cut or as picked, the editor's way, unless `how` says otherwise; answers with why not, or `null`. */
type Take = (file: File, how?: Partial<Pick<Taking, "known" | "point">>) => Promise<string | null>;

/** What the cut window works on. */
interface CutJob {
  readonly app: App;
  readonly slot: FileSlot;
  readonly questionId: string;
  readonly type: MediaType | null;
  /** The file the slot has. */
  readonly entry: MediaEntry | undefined;
  /** The picked file; `null` = the one the slot has. */
  readonly source: File | null;
  readonly signal: AbortSignal;
  readonly keep: KeptPart | undefined;
}

/**
 * How a cut of the clip a slot has goes back in: with the clip's credit, told by the file that clip came from, and only
 * while the slot still has that clip. It is no answer to a file the question waits for, so that goes on waiting — unlike a
 * picked file (`editQuestion`).
 */
function inPlaceOf(entry: MediaEntry, made: CutMade, { slot, questionId }: CutJob): Pick<Taking, "known" | "point"> {
  const { field } = SLOTS[slot];
  const point = (quiz: Quiz, id: string): Quiz => changeQuestion(quiz, questionId, (question) => (question[field]?.id === entry.id ? { ...question, [field]: { id } } : question));
  return { point, known: { source: withinSource(made.source, entry.source), ...(entry.credit === undefined ? {} : { credit: entry.credit }) } };
}

/** Opens the cut window for a picked file, or for the file the slot has, and takes what it makes. */
async function cutFor(job: CutJob, take: Take): Promise<string | null> {
  const { app, type, entry, source, signal, keep } = job;
  if (type === null || !canCut(type)) return null;
  const own = entry ? app.media.blob(entry.id) : undefined;
  const file = source ?? (entry && own ? new File([own], entry.name, { type: entry.mime }) : null);
  if (file === null) return null;
  const { maxBytes } = MEDIA_RULES[type];
  const fits = source === null || !mustBeCut(type, source);
  const { openCutDialog } = await import("../media/cut/dialog.ts");
  const made = await openCutDialog({ host: app.host, file, type, t: app.t, lang: app.lang, maxBytes, fits, signal, ...(keep ? { keep } : {}) });
  // No clip this browser can read: the usual check says what is wrong with a picked one (its format, its size); the slot's own stays.
  if (made === "unreadable") return source === null ? app.t("cut.unsupported") : take(file);
  // Closed without a new file: the question's own stays as it is; a picked one that had to be cut is still not in.
  if (made === null) return fits ? null : mustCutText(app, file, type, maxBytes);
  return take(made.file, source === null && entry ? inPlaceOf(entry, made, job) : { known: { source: made.source } });
}

/** What a slot waits for now, when a picked file can be it: an answer's place takes a picture as well. */
function waitsFor(app: App, questionId: string, slot: FileSlot, file: File): WaitedFile | null {
  const now = app.current ? findQuestion(app.current.quiz, questionId)?.question : undefined;
  const wanted = now && slot !== "music" ? waitedFor(now, slot, app.env.registries) : undefined;
  return wanted && (slot === "question" || wanted.type === fileType(file)) ? wanted : null;
}

/**
 * After a picked file went into a slot: Undo of what it took the place of. Built from the question as it was when the
 * file went in, not when the picker was drawn: what was edited meanwhile is not undone with it.
 */
function offerTakenUndo(app: App, { before, entry }: Extract<Taken, { readonly ok: true }>, slot: FileSlot, draws: { readonly redraw: () => void; readonly after: () => void }): void {
  const old = app.current?.media.find((one) => one.id === before[SLOTS[slot].field]?.id && one.id !== entry.id);
  // The file that was there is not lost: Undo points the question back at it — and at the file it waited for.
  if (old) offerMediaUndo(app, before, old, "replaced", slot, draws.after);
  // An empty place that waited, and the picked file took another way in than the wait's own (wanted/fill.ts): the wait is not lost either.
  else if (slot !== "music" && waitedFor(before, slot, app.env.registries)) offerWaitUndo(app, before, slot, entry, draws.redraw);
}

/**
 * The file of the question in the editor and how to change it.
 * @param app - the mounted creator
 * @param questionId - the question being edited
 * @param slot - the question's own file, or the picture shown with its answer
 * @param after - draws what shows the file besides the editor, once it was changed or given back
 */
export function questionFiles(app: App, questionId: string, slot: FileSlot = "question", after: () => void = () => undefined): QuestionFiles {
  const { t } = app;
  const current = app.current;
  const question = current ? findQuestion(current.quiz, questionId)?.question : undefined;
  const isAnswer = slot === "answer";
  const ownType = question ? (app.env.registries.kinds.get(question.kind)?.mediaType ?? null) : null;
  const answers = question && current ? answerMediaOf(question, current.media) : undefined;
  // The answer's file may be a picture or a clip: its type comes from the file itself (the one it has, or the one picked).
  const answerType: MediaType | null = question ? (answers?.type ?? "image") : null;
  const isMusic = slot === "music";
  const music = question && current ? musicOf(question, current.media) : undefined;
  const musicType: MediaType | null = question ? "audio" : null;
  const slotType = isMusic ? musicType : ownType;
  const type = isAnswer ? answerType : slotType;
  const typeOf = (file: File): MediaType | null => (isAnswer ? fileType(file) : type);
  const own = question && current && ownType !== null ? mediaOf(question, current.media, ownType) : undefined;
  const entry = { question: own, answer: answers, music }[slot];
  // The music's picker also stands in a round's own panel (a round that states its task): there the round is drawn again.
  const redraw = (): void => {
    if (app.route.screen === "editor" && app.route.question === questionId) app.draw(SLOTS[slot].focus);
    else if (isMusic) app.draw();
    after();
  };
  const take: Take = async (file, how = {}) => {
    const picked = typeOf(file);
    if (!app.current || picked === null) return t("media.failed");
    const point = (quiz: Quiz, id: string): Quiz => editQuestion(quiz, questionId, { [SLOTS[slot].field]: { id } });
    const taken = await takeFile({ app, questionId, slot, file, type: picked, point, ...how });
    if (!taken.ok) return taken.refusal;
    redraw();
    offerTakenUndo(app, taken, slot, { redraw, after });
    return null;
  };
  return {
    type,
    entry,
    still: entry ? (stillOf(entry) ?? (entry.type === "image" ? app.media.url(entry.id) : null)) : null,
    sharedWith: entry && current ? mediaUses(current.quiz, entry.id) - 1 : 0,
    async pick(file, say) {
      const wanted = waitsFor(app, questionId, slot, file);
      if (wanted && slot !== "music") return (await import("../wanted/index.ts")).fillPicked({ app, questionId, place: slot, file, type: wanted.type, say, redraw });
      const text = await take(file);
      return text === null ? null : { text, canBeCut: false };
    },
    remove() {
      const now = app.current;
      const before = now ? findQuestion(now.quiz, questionId)?.question : undefined;
      if (!now || !before || !app.change(editQuestion(now.quiz, questionId, { [SLOTS[slot].field]: null }))) return;
      redraw();
      const gone = now.media.find((one) => one.id === before[SLOTS[slot].field]?.id);
      if (gone) offerMediaUndo(app, before, gone, "removed", slot, after);
    },
    anyType: isAnswer,
    canCut: isAnswer ? canCut("video") || canCut("audio") : type !== null && canCut(type),
    // Where a part is waited for, it is cut out with no window: what is left is rarely too big, and never in a wrong format.
    needsCut: (file) => {
      const picked = typeOf(file);
      return picked !== null && waitsFor(app, questionId, slot, file) === null && mustBeCut(picked, file);
    },
    cut: (source, signal, keep) => cutFor({ app, slot, questionId, type: source === null ? (entry?.type ?? null) : typeOf(source), entry, source, signal, keep: keep ?? (source && waitsFor(app, questionId, slot, source)) ?? undefined }, take),
    holdUpdates: updateHold(app.context),
  };
}
