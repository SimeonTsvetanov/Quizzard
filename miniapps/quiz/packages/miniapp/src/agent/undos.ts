// The changes an assistant made to a question's clip that the person can still take back (agents media SPEC §6): each
// is offered with Undo in a toast the moment it is made — and a toast is gone in seconds, replaced by the next one. So
// the change is kept as well: listed in the assistant's sheet with "Restore", for a week, also after a reload and after
// "Disconnect". The record is in the assistant's own storage (storage/agent-inbox.ts); the file the place had before
// stays among the quiz's own files meanwhile (storage/clip-kept.ts tells the sweep), and goes when the week is over.
// A quiz that is deleted takes its changes with it, and so does the week, with the beta switch off as well (agent-kept.ts).
import type { MediaEntry, Question } from "@simeonts/quizzard-quiz-core";
import { type InboxStore, type KeptUndo, inboxStore } from "../storage/agent-inbox.ts";
import { keepFile, releaseFile } from "../storage/clip-kept.ts";
import { type UndoKeeper, storedFile, takeBack } from "../wanted/clip-undo.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { showChanged } from "../wanted/redraw.ts";
import { shelfOf } from "../wanted/shelf.ts";
import { UNDO_KEPT_MS, holdUndos, markUndos, standing } from "./agent-kept.ts";
import { type AgentState, agentWords, tellChanged } from "./session.ts";

export { UNDO_KEPT_MS } from "./agent-kept.ts";

const stores = new WeakMap<AgentState, InboxStore>();

const storeOf = (state: AgentState): InboxStore => stores.get(state) ?? inboxStore();

/** Writes the list as it is now; a device that refuses keeps it for this visit only. */
function persist(state: AgentState): void {
  markUndos(state.app, state.undos.length > 0);
  void storeOf(state).keepUndos(state.undos).catch((error: unknown) => { console.error("Quizmage: a change to take back could not be kept", error); });
}

/** Takes a change off the list: taken back, or too old. Its old file may go with the next sweep. */
function drop(state: AgentState, id: string): void {
  const at = state.undos.findIndex((one) => one.id === id);
  if (at === -1) return;
  const [gone] = state.undos.splice(at, 1);
  if (gone?.old) releaseFile(state.app.context.storage.prefs, gone.old.id);
  persist(state);
  tellChanged(state);
}

/** The name of a quiz as the creator knows it now; `""` when it does not. */
function nameOf({ app }: AgentState, quizId: string): string {
  if (app.current?.quiz.id === quizId) return app.current.quiz.name;
  const lines = app.library === null || app.library === "error" ? [] : app.library;
  return lines.find((line) => line.id === quizId)?.name ?? "";
}

/**
 * Reads the changes kept on this device into the creator's state; the ones whose week is over, or whose quiz is no
 * longer on this device, are dropped.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param store - the assistant's own storage; the device's when left out
 * @param now - the moment now, in ms since 1970
 */
export async function mountUndos(state: AgentState, store: InboxStore = inboxStore(), now: number = Date.now()): Promise<void> {
  stores.set(state, store);
  // A quiz deleted from now on takes its changes off this list (agent-kept.ts `takeQuizUndos`).
  holdUndos(state.app, { list: state.undos, changed: () => { persist(state); tellChanged(state); } });
  const kept = await store.undos().catch((error: unknown) => {
    console.error("Quizmage: the changes to take back could not be read", error);
    return [];
  });
  const fresh = await standing(state.app, kept, now);
  // What was kept in this visit before the reading came back is newer than all of it.
  state.undos.unshift(...fresh.filter((one) => !state.undos.some((here) => here.id === one.id)));
  if (fresh.length < kept.length) persist(state);
  else markUndos(state.app, state.undos.length > 0);
  if (fresh.length > 0) tellChanged(state);
}

/**
 * The keeper of an assistant's changes: what `offerClipUndo` is given beside the toast.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function undoKeeper(state: AgentState): UndoKeeper {
  return (quizId, change, old) => {
    const at = Date.now();
    const id = state.app.env.ids();
    const record: KeptUndo = { id, at, quizId, quiz: nameOf(state, quizId), what: change.message, before: change.before, place: change.place, now: change.now, ...(old ? { old } : {}) };
    state.undos.push(record);
    if (old) keepFile(state.app.context.storage.prefs, old.id, at + UNDO_KEPT_MS, at);
    persist(state);
    tellChanged(state);
    return () => { drop(state, id); };
  };
}

/**
 * "Restore" on a change's line: the question's place is as it was before the change, while nothing else was put there since.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param id - the change
 */
export async function restore(state: AgentState, id: string): Promise<void> {
  const { app } = state;
  const record = state.undos.find((one) => one.id === id);
  const isGone = (): boolean => app.signal.aborted;
  if (!record || isGone()) return;
  const words = agentWords(app);
  const shelf = shelfOf(app, record.quizId);
  // Because the store checked the record's shape only as far as it reads it: the question and the file are core's own, written by this code.
  const old = record.old ? await storedFile(shelf, record.old as MediaEntry) : null;
  const isBack = !(record.old && !old) && (await takeBack(shelf, { before: record.before as Question, place: record.place, now: record.now }, old));
  drop(state, id);
  if (isGone()) return;
  if (isBack) await showChanged(app, record.quizId, state.keeper);
  app.context.shell.toast(isBack ? words.restored : WANTED_WORDS[app.lang].notUndone);
}
