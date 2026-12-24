// What the parts of the assistant's workspace share (workspace.ts): the creator, the screen's keeper, what the
// running call read, and the reading of a quiz "as it is now" — the open one from the screen's own state, any other
// from the store.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { StoredQuiz } from "@simeonts/quizzard-quiz-agent-tools";
import type { App } from "../app/state.ts";
import type { AgentWords, MediaAct } from "../i18n/agent.ts";
import type { fetchPictures } from "../screens/ai/pictures.ts";
import type { UndoKeeper } from "../wanted/clip-undo.ts";
import type { ScreenKeeper } from "./screen.ts";

/** How long the app's question waits for the person's answer, in ms; then the question closes and nothing is deleted. */
export const CONFIRM_WAIT_MS = 120_000;

/** How long the pictures of one change may take to fetch, in ms; then nothing is changed. */
export const PICTURES_WAIT_MS = 25_000;

/** How long a cut may keep its call waiting, in ms; then the call is answered and the cut goes on. */
export const CUT_WAIT_MS = 20_000;

/** Why a call did not do its work, for the list the person reads; `null` = it has no reason of the app's. */
export type CallNote = "declined" | "busy" | null;

/**
 * What the creator's own chunk hands the assistant's when it connects it (app/mount.ts): functions that chunk holds
 * already. Imported here they would be cut out into chunks of their own, which every first open would pay for
 * (agents PLAN fence 2: no new byte with the switch off).
 */
export interface AgentServices {
  /** A name no quiz of the library has (app/library-load.ts). */
  freeName(app: App, name: string): string;
  /** Takes the game of a quiz out of storage, with the way to put it back (storage/game.ts). */
  takeGame(prefs: App["context"]["storage"]["prefs"], quizId: string): { putBack(): void };
}

/** What the workspace needs beside the creator. */
export interface WorkspaceParts {
  readonly services: AgentServices;
  readonly keeper: ScreenKeeper;
  /** The words of the app's questions, in the language on show. */
  readonly words: () => AgentWords;
  /** The session ended: nothing more is changed, asked or shown. */
  readonly isStopped: () => boolean;
  /** Aborted when the session ends: what a call waits for (the person's answer, a fetch) ends with it. The creator's own when left out. */
  readonly signal?: AbortSignal;
  /** "Disconnect the assistant" on the app's question: ends the session. Nothing when left out. */
  readonly disconnect?: () => void;
  /** The waits of a call in ms; {@link CONFIRM_WAIT_MS}, {@link PICTURES_WAIT_MS} (a free clip's too) and {@link CUT_WAIT_MS} when left out. */
  readonly waits?: { readonly confirm?: number; readonly pictures?: number; readonly cut?: number };
  /** Fetches the pictures a tool named; the creator's own fetcher when left out. */
  readonly fetch?: typeof fetchPictures;
  /** The clock; the browser's when left out. */
  readonly now?: () => string;
  /** Keeps a change of a question's clip beyond its toast, so that the person can take it back later (undos.ts). Only the toast when left out. */
  readonly keepUndo?: UndoKeeper | undefined;
}

/** One session's workspace from the inside. */
export interface Desk extends Required<Pick<WorkspaceParts, "services" | "keeper" | "words" | "isStopped" | "fetch" | "signal" | "disconnect">> {
  readonly app: App;
  readonly waits: { readonly confirm: number; readonly pictures: number; readonly cut: number };
  /** What the person said no to deleting in this session (`quiz:<id>`, `round:<quiz>:<id>`): never asked again (SPEC R1). */
  readonly declined: Set<string>;
  /** The caller's own signal of the running call: a call it cancelled asks and fetches nothing more. */
  callSignal: AbortSignal | undefined;
  /** The person said no to the running call's question (asked now, not remembered). */
  saidNo: boolean;
  /** Each quiz as the running call read it last: what the person changed since is carried over (merge.ts). */
  readonly bases: Map<string, Quiz>;
  /** The names of the quizzes the calls touched, by id. */
  readonly names: Map<string, string>;
  /** Why the running call did not do its work, when the app knows. */
  note: CallNote;
  /** What the running call did to a question's clip. */
  act: MediaAct | null;
  readonly keepUndo: UndoKeeper | undefined;
  /** What a cut that went on after its call came to when it did not work, by quiz: said with the next call about that quiz. */
  readonly late: Map<string, string>;
}

/** The quiz open in the creator; a sample being played is not one of the person's quizzes. */
export function openQuiz(desk: Desk): NonNullable<App["current"]> | null {
  return desk.app.route.screen === "sample" ? null : desk.app.current;
}

/** Remembers a quiz's name for the list of what was done; returns the quiz. */
export function seen(desk: Desk, quiz: Quiz): Quiz {
  desk.names.set(quiz.id, quiz.name);
  return quiz;
}

/** The refusal of a change the app cannot take now, noted for the list. */
export function refuse(desk: Desk): { readonly ok: false; readonly reason: "busy" } {
  desk.note = "busy";
  return { ok: false, reason: "busy" };
}

/**
 * A quiz as it is now.
 * @param desk - the workspace
 * @param quizId - the quiz
 * @returns `undefined` when there is none of this id (or it cannot be opened by this version)
 * @throws when the device could not read its storage: nothing is known of the quiz then
 */
export async function storedQuiz(desk: Desk, quizId: string): Promise<StoredQuiz | undefined> {
  const open = (): StoredQuiz | undefined => {
    const current = openQuiz(desk);
    return current?.quiz.id === quizId ? { quiz: current.quiz, media: current.media, isOpen: true } : undefined;
  };
  const onScreen = open();
  if (onScreen) return onScreen;
  // A quiz closed a moment ago may still wait to be written: the store is read after that.
  await desk.app.saver.flush().catch(() => undefined);
  // A device that cannot read its storage has not lost the quiz: the call fails as one that broke, and never reads as
  // "the quiz was deleted".
  const loaded = await desk.app.store.get(quizId).catch((error: unknown) => {
    console.error("Quizmage: a quiz could not be read for an assistant", error);
    throw error;
  });
  // Opened while it was read: the screen's state is the newer one.
  return open() ?? (loaded.ok ? { quiz: loaded.quiz, media: loaded.media, isOpen: false } : undefined);
}

/** Reads the library's lines again and shows them when the library is on show (never over a field or a window: screen.ts). */
export async function refreshLibrary(desk: Desk): Promise<void> {
  const { app } = desk;
  app.library = await app.store.list().catch(() => "error" as const);
  if (!app.signal.aborted && app.route.screen === "library") desk.keeper.redraw();
}

/** One wait of a call: its signal, and how it ended. */
export interface Wait {
  /** Aborted when the session or the creator ends, the caller cancels its call, or the time is up. */
  readonly signal: AbortSignal;
  /** Settles when `signal` is aborted: what the wait is raced with, for a party that does not listen to signals. */
  readonly aborted: Promise<void>;
  /** The time ran out (nothing else ended the wait). */
  isLate(): boolean;
  /** Ends the wait's clock. */
  end(): void;
}

/**
 * Starts a wait of the running call — for the person's answer, for a fetch — that never lasts longer than `ms` and
 * ends at once with the session, the creator or the caller's own signal.
 * @param desk - the workspace
 * @param ms - the longest the wait may last
 */
export function startWait(desk: Desk, ms: number): Wait {
  const clock = new AbortController();
  let isLate = false;
  const timer = setTimeout(() => {
    isLate = true;
    clock.abort();
  }, ms);
  const signal = AbortSignal.any([desk.app.signal, desk.signal, clock.signal, ...(desk.callSignal ? [desk.callSignal] : [])]);
  const aborted = new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener("abort", () => { resolve(); }, { once: true });
  });
  return { signal, aborted, isLate: () => isLate, end: () => { clearTimeout(timer); } };
}
