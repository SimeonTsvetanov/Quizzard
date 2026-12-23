// What the parts of the assistant's workspace share (workspace.ts): the creator, the screen's keeper, what the
// running call read, and the reading of a quiz "as it is now" — the open one from the screen's own state, any other
// from the store.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { StoredQuiz, WriteOutcome } from "@simeonts/quizzard-quiz-agent-tools";
import type { App } from "../app/state.ts";
import type { AgentWords } from "../i18n/agent.ts";
import type { fetchPictures } from "../screens/ai/pictures.ts";
import type { ScreenKeeper } from "./screen.ts";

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
  /** Fetches the pictures a tool named; the creator's own fetcher when left out. */
  readonly fetch?: typeof fetchPictures;
  /** The clock; the browser's when left out. */
  readonly now?: () => string;
}

/** One session's workspace from the inside. */
export interface Desk extends Required<Pick<WorkspaceParts, "services" | "keeper" | "words" | "isStopped" | "fetch">> {
  readonly app: App;
  /** Each quiz as the running call read it last: what the person changed since is carried over (merge.ts). */
  readonly bases: Map<string, Quiz>;
  /** The names of the quizzes the calls touched, by id. */
  readonly names: Map<string, string>;
  /** Why the running call did not do its work, when the app knows. */
  note: CallNote;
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
export function refuse(desk: Desk): WriteOutcome {
  desk.note = "busy";
  return { ok: false, reason: "busy" };
}

/**
 * A quiz as it is now.
 * @param desk - the workspace
 * @param quizId - the quiz
 * @returns `undefined` when there is none of this id (or it cannot be opened by this version)
 */
export async function storedQuiz(desk: Desk, quizId: string): Promise<StoredQuiz | undefined> {
  const open = (): StoredQuiz | undefined => {
    const current = openQuiz(desk);
    return current?.quiz.id === quizId ? { quiz: current.quiz, media: current.media, isOpen: true } : undefined;
  };
  const onScreen = open();
  if (onScreen) return onScreen;
  const loaded = await desk.app.store.get(quizId).catch(() => ({ ok: false as const }));
  // Opened while it was read: the screen's state is the newer one.
  return open() ?? (loaded.ok ? { quiz: loaded.quiz, media: loaded.media, isOpen: false } : undefined);
}

/** Reads the library's lines again and shows them when the library is on show (never over a field or a window: screen.ts). */
export async function refreshLibrary(desk: Desk): Promise<void> {
  const { app } = desk;
  app.library = await app.store.list().catch(() => "error" as const);
  if (!app.signal.aborted && app.route.screen === "library") desk.keeper.redraw();
}
