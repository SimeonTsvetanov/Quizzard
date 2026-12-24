// The fake workspace's side of audio and video (fake.ts): asking, a free clip that comes at once or does not come, a cut
// that only changes the length — with the core's own edits, and nothing fetched, read or cut. It records what it was asked.
import { type Env, type MediaEntry, type Quiz, editQuestion, findQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, clearWanted, fillWanted, isFreeState, setFreeState, setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { FreeFile, FreeMiss, MediaCutOutcome, MediaRefused, MediaSearchOutcome, MediaSetOutcome, MediaSpot, TakenBack, WorkspaceMedia } from "./media-types.ts";
import type { StoredQuiz } from "./types.ts";

/** How the fake answers about audio and video. */
export interface FakeMediaOptions {
  /** What becomes of a free clip: why it cannot be had, or what is not as asked; it comes as asked when left out. */
  readonly freeClip?: FreeMiss | { readonly note: "shorter" | null; readonly isFirstMinute: boolean };
  /** What becomes of a cut that is not done at once. */
  readonly cuts?: "late" | Extract<MediaCutOutcome, { readonly ok: false }>["reason"];
  /** The file a place had cannot be read any more: no change of it can be taken back. */
  readonly isFinal?: true;
  /** What a search finds, or why it cannot be made; nothing when left out. */
  readonly found?: readonly FreeFile[] | "busy" | "offline";
}

/** What the fake's media side needs of the workspace it belongs to. */
export interface FakeMediaParts {
  readonly env: Env;
  readonly options: FakeMediaOptions;
  /** Why the app refuses every change; `undefined` when it does not. */
  readonly refused: () => MediaRefused | undefined;
  readonly read: (quizId: string) => StoredQuiz | undefined;
  /** Keeps a changed quiz, with one more file when there is one. */
  readonly keep: (quiz: Quiz, entry?: MediaEntry) => void;
}

/** What the fake was asked about audio and video. */
export interface FakeMediaRecord {
  /** The changes asked of `Workspace.media`, in order. */
  readonly mediaCalls: ("set" | "cut" | "remove")[];
  readonly searches: { readonly query: string; readonly type: "audio" | "video" }[];
}

const GONE: MediaRefused = { ok: false, reason: "gone" };
const CREDIT = "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons";
/** The length of the fake's free files, in seconds. */
const FREE_SECONDS = 71;

/** The fetched clip's description. */
function fetched(wanted: WantedFile, id: string): MediaEntry {
  const { from = 0, to = FREE_SECONDS, free } = wanted;
  const title = free && "file" in free ? free.file : "File:Mila Rodino.ogg";
  const name = title.replace(/^File:/, "");
  return { id, type: "audio", mime: "audio/mpeg", name: `${name}.mp3`, bytes: 412 * 1024, seconds: to - from, credit: CREDIT, source: { name, seconds: FREE_SECONDS, from, to, commons: title } };
}

/** What the fake says about taking a change back. */
const takenBack = ({ isFinal }: FakeMediaOptions): TakenBack => (isFinal === undefined ? {} : { isFinal });

/** The state after the wait was set and its free clip tried. */
function tried({ env, options, keep }: FakeMediaParts, quiz: Quiz, { questionId, place }: MediaSpot): MediaSetOutcome {
  const slot = wantedFiles(quiz, env.registries).find((one) => one.questionId === questionId && one.place === place);
  if (!slot?.wanted.free) return { ok: true, state: "asked" };
  const { freeClip = { note: null, isFirstMinute: false } } = options;
  if (typeof freeClip === "string") {
    if (isFreeState(freeClip)) keep(setFreeState(quiz, slot, freeClip, env.registries));
    return { ok: true, state: "missed", reason: freeClip };
  }
  const entry = fetched(slot.wanted, env.ids());
  keep(fillWanted(quiz, questionId, place, entry.id, env.registries), entry);
  return { ok: true, state: "filled", entry, ...freeClip, ...takenBack(options) };
}

/**
 * Makes the media side of a fake workspace.
 * @param parts - what it needs of that workspace
 * @param record - what it was asked is written here
 */
export function fakeMedia(parts: FakeMediaParts, record: FakeMediaRecord): WorkspaceMedia {
  const { env, options, refused, read, keep } = parts;
  const cut = (spot: MediaSpot, { from = 0, to }: { readonly from?: number; readonly to?: number }): MediaCutOutcome => {
    const no = refused();
    const stored = read(spot.quizId);
    const field = spot.place === "answer" ? "answerMedia" : "media";
    const old = stored?.media.find((entry) => entry.id === findQuestion(stored.quiz, spot.questionId)?.question[field]?.id);
    if (no || !stored || !old) return no ?? GONE;
    if (options.cuts === "late") return { ok: true, state: "late" };
    if (options.cuts !== undefined) return { ok: false, reason: options.cuts };
    const end = to ?? old.seconds ?? from;
    const entry: MediaEntry = { ...old, id: env.ids(), seconds: end - from, source: { name: old.name, from, to: end, ...(old.seconds === undefined ? {} : { seconds: old.seconds }) } };
    keep(editQuestion(stored.quiz, spot.questionId, { [field]: { id: entry.id } }), entry);
    return { ok: true, state: "cut", entry, ...takenBack(options) };
  };
  const remove = ({ quizId, questionId, place }: MediaSpot): ({ readonly ok: true } & TakenBack) | MediaRefused => {
    const no = refused();
    const stored = read(quizId);
    if (no || !stored) return no ?? GONE;
    const bare = clearWanted(editQuestion(stored.quiz, questionId, place === "answer" ? { answerMedia: null } : { media: null }), questionId, place);
    keep(place === "answer" ? bare : setQuestionKind(bare, questionId, "text", env));
    return { ok: true, ...takenBack(options) };
  };
  const set = (spot: MediaSpot, wanted: WantedFile): MediaSetOutcome => {
    const no = refused();
    const stored = read(spot.quizId);
    if (no || !stored) return no ?? GONE;
    const quiz = setWanted(stored.quiz, spot.questionId, spot.place, wanted, env);
    keep(quiz);
    return tried(parts, quiz, spot);
  };
  const search = (): MediaSearchOutcome => {
    const { found = [] } = options;
    return typeof found === "string" ? { ok: false, reason: found } : { ok: true, files: found };
  };
  return {
    set: (spot, wanted) => { record.mediaCalls.push("set"); return Promise.resolve(set(spot, wanted)); },
    cut: (spot, part) => { record.mediaCalls.push("cut"); return Promise.resolve(cut(spot, part)); },
    remove: (spot) => { record.mediaCalls.push("remove"); return Promise.resolve(remove(spot)); },
    search: (query, type) => { record.searches.push({ query, type }); return Promise.resolve(search()); },
  };
}
