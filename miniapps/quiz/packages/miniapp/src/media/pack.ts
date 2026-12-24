// Quizmage's own music in a quiz (DECISIONS 2026-12-02; lazy, with the pack button): plans a song for every
// question without music (core `planPackMusic`), downloads only those songs (pack-download.ts), cuts each to its
// question's time by copying its packets — no second encoding, so a 30 s piece is a third of the 90 s file — and
// stores them like the host's own songs, each with its credit line. Nothing is added unless every song arrived and
// was taken: a failure or Cancel leaves the quiz as it was.
import { type MediaEntry, type Quiz, giveMusic, setWantsMusic, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
import { type PackPick, type PackTrack, packCredit, packSlots, planPackMusic } from "@simeonts/quizzard-quiz-core/pack";
import type { App } from "../app/state.ts";
import { hasRoomFor } from "../storage/space.ts";
import type { StoredQuiz } from "../storage/store.ts";
import { importMedia } from "./import.ts";
import { type Fetcher, PackError, downloadSongs, loadManifest, packBase } from "./pack-download.ts";
import { SHORTEST_CUT, WORTH_CUTTING } from "./playlist.ts";

/** What the pack did: how many questions got a song, from how many files, and how many still have none. */
export interface PackDone {
  readonly given: number;
  readonly songs: number;
  readonly left: number;
  /** The quiz before: Undo takes the given songs off again. */
  readonly before: Quiz;
  /** The ids of the files added. */
  readonly added: readonly string[];
}

/** A song taken into the quiz, ready to store. */
export interface Taken {
  readonly entry: MediaEntry;
  readonly blob: Blob;
}

/**
 * How much of a pack song a question keeps, in seconds: its time (at least {@link SHORTEST_CUT}); `null` = the
 * whole song, when it is not clearly longer than that (the same rule as the songs picker's).
 * @param songSeconds - the song's length
 * @param questionSeconds - the question's time
 */
export function keptSeconds(songSeconds: number, questionSeconds: number): number | null {
  const wanted = Math.max(questionSeconds, SHORTEST_CUT);
  return songSeconds > wanted + WORTH_CUTTING ? wanted : null;
}

/**
 * The piece of a song a question keeps: cut by copying its packets, or whole where that cannot be done — also
 * when the cutting code cannot be loaded (a new version deployed meanwhile, no connection) or fails.
 * @param song - the pack's whole song
 * @param seconds - how much of it the question keeps ({@link keptSeconds}); `null` = all
 * @param signal - Cancel: a cut stopped by it is a cancelled download, not a whole song
 */
export async function songPiece(song: Blob, seconds: number | null, signal: AbortSignal): Promise<Blob> {
  if (seconds === null) return song;
  try {
    const { copyCutSound } = await import("./cut/convert.ts");
    return (await copyCutSound(song, seconds, signal)) ?? song;
  } catch {
    if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
    return song;
  }
}

/**
 * Stores the songs taken, all or none: when one cannot be stored, those stored before it are deleted again.
 * @param app - the mounted creator
 * @param quizId - the quiz they belong to
 * @param taken - the songs, checked and cut
 */
export async function storeAll(app: Pick<App, "store" | "media">, quizId: string, taken: readonly Taken[]): Promise<void> {
  const stored: string[] = [];
  try {
    for (const { entry, blob } of taken) {
      stored.push(entry.id);
      await app.store.putMedia(quizId, entry.id, blob);
      app.media.add(entry.id, blob);
    }
  } catch (error) {
    await forget(app, quizId, stored);
    throw new PackError("PACK_FAILED", `storing the songs: ${String(error)}`);
  }
}

/** Takes stored songs away again (nothing points at them): from storage and from the open quiz's files. */
async function forget(app: Pick<App, "store" | "media">, quizId: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) app.media.drop(id);
  await app.store.deleteMedia(quizId, ids).catch(() => undefined); // left over at worst: the quiz's next open sweeps unused files
}

/** Cuts and checks the pieces the picks need — one per song and length — and says which file each question gets. */
async function takeAll(app: App, picks: readonly PackPick[], tracks: ReadonlyMap<string, PackTrack>, songs: ReadonlyMap<string, Blob>, usedBytes: number, signal: AbortSignal): Promise<{ readonly taken: readonly Taken[]; readonly byQuestion: ReadonlyMap<string, string> }> {
  const byKey = new Map<string, string>();
  const byQuestion = new Map<string, string>();
  const taken: Taken[] = [];
  let used = usedBytes;
  for (const pick of picks) {
    const track = tracks.get(pick.trackId);
    const song = songs.get(pick.trackId);
    if (!track || !song) throw new PackError("PACK_FAILED", `${pick.trackId}: not downloaded`);
    const seconds = keptSeconds(track.seconds, pick.seconds);
    const key = `${track.id}|${String(seconds)}`;
    const known = byKey.get(key);
    if (known !== undefined) {
      byQuestion.set(pick.questionId, known);
      continue;
    }
    const piece = await songPiece(song, seconds, signal);
    const name = `${track.title}.m4a`;
    const file = new File([piece], name, { type: "audio/mp4" });
    // A song that could not be cut is there whole, and then a part of nothing.
    const source = seconds === null || piece === song ? {} : { source: { name, seconds: track.seconds, from: 0, to: seconds } };
    const result = await importMedia(file, { type: "audio", usedBytes: used, id: app.env.ids(), hasRoomFor });
    if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
    if (!result.ok) throw new PackError("PACK_FAILED", `${track.id}: ${result.reason}`);
    taken.push({ entry: { ...result.entry, credit: packCredit(track), ...source }, blob: result.blob });
    used += result.entry.bytes;
    byKey.set(key, result.entry.id);
    byQuestion.set(pick.questionId, result.entry.id);
  }
  return { taken, byQuestion };
}

/**
 * Stores the songs, then gives the quiz as it is now — read after every wait, so an edit the host made meanwhile
 * is kept. Cancel or another quiz opened meanwhile takes the stored songs away again.
 * @returns the open quiz; `null` when another one was opened
 */
async function storeFor(app: App, quizId: string, taken: readonly Taken[], signal: AbortSignal): Promise<StoredQuiz | null> {
  await storeAll(app, quizId, taken);
  const now = app.current;
  if (!signal.aborted && now?.quiz.id === quizId) return now;
  await forget(app, quizId, taken.map((one) => one.entry.id));
  if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
  return null;
}

/**
 * Gives every question without music a song of Quizmage's own music and turns "music on every question" on.
 * @param app - the mounted creator, with its quiz open
 * @param onProgress - called before each download with how many songs are done and how many there are
 * @param signal - Cancel, or the screen going away
 * @param fetcher - how to fetch (tests pass their own)
 * @returns what was done; `null` when the quiz was closed meanwhile; throws a {@link PackError} otherwise
 */
export async function addPackMusic(app: App, onProgress: (done: number, total: number) => void, signal: AbortSignal, fetcher: Fetcher = (url, init) => fetch(url, init)): Promise<PackDone | null> {
  const start = app.current;
  if (!start) return null;
  const quizId = start.quiz.id;
  const slots = packSlots(start.quiz, app.env.registries);
  if (slots.length === 0) return { given: 0, songs: 0, left: 0, before: start.quiz, added: [] };
  const base = packBase(import.meta.env.BASE_URL, location.origin);
  const manifest = await loadManifest(base, fetcher, signal);
  const picks = planPackMusic(slots, manifest.tracks, quizId);
  const tracks = new Map(manifest.tracks.map((track) => [track.id, track]));
  const needed = [...new Set(picks.map((pick) => pick.trackId))].flatMap((id) => tracks.get(id) ?? []);
  const songs = await downloadSongs(base, needed, fetcher, onProgress, signal);
  const { taken, byQuestion } = await takeAll(app, picks, tracks, songs, usedMediaBytes(start.quiz, start.media), signal);
  if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
  if (app.current?.quiz.id !== quizId) return null;
  const now = await storeFor(app, quizId, taken, signal);
  if (!now) return null;
  const next = setWantsMusic(giveMusic(now.quiz, byQuestion, app.env.registries), true);
  const left = packSlots(next, app.env.registries).length;
  if (next !== now.quiz) app.change(next, taken.map((one) => one.entry).reduce(withMedia, now.media));
  return { given: packSlots(now.quiz, app.env.registries).length - left, songs: needed.length, left, before: now.quiz, added: taken.map((one) => one.entry.id) };
}
