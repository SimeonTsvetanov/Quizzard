// The changes an assistant made that are kept for "Restore" (undos.ts), as the creator itself needs them — with the
// beta switch on or off: a quiz that is deleted takes its changes with it (they hold its questions' words; Undo of the
// delete brings them back), and a change whose week is over, or whose quiz is no longer on this device, goes when the
// Quiz creator opens. Part of the assistant's chunk (agent.ts hands these on), which the creator asks for with the switch
// off only on a device that keeps such a change (the pref `agent.undos`, storage/agent-switch.ts): nobody's first open
// pays for it. The service worker does not keep that chunk (scripts/precache-agent.ts): without a connection nothing is
// dropped at the delete, and the next opening with one does it.
import type { App } from "../app/state.ts";
import { type InboxStore, type KeptUndo, inboxStore } from "../storage/agent-inbox.ts";
import { AGENT_UNDOS_KEY } from "../storage/agent-switch.ts";

/** How long a change can be taken back, in ms. */
export const UNDO_KEPT_MS = 7 * 24 * 60 * 60 * 1000;

/** The list a mounted assistant holds (undos.ts): it is the one that is written, so a change to the list is made there. */
export interface LiveUndos {
  /** The changes, the oldest first. */
  readonly list: KeptUndo[];
  /** Writes the list as it is now and tells everything that shows it. */
  changed(): void;
}

const LIVE = new WeakMap<App, LiveUndos>();

/**
 * Names the list a mounted assistant holds for a creator.
 * @param app - the mounted creator
 * @param live - its list and how a change to it is told
 */
export function holdUndos(app: App, live: LiveUndos): void {
  LIVE.set(app, live);
}

/**
 * Notes on this device whether a change is kept: only then does the creator ask for this code.
 * @param app - the mounted creator
 * @param isKept - whether one is
 */
export function markUndos({ context }: App, isKept: boolean): void {
  const { prefs } = context.storage;
  if (isKept) prefs.set(AGENT_UNDOS_KEY, true);
  else prefs.remove(AGENT_UNDOS_KEY);
}

/** The ids of the quizzes on this device; `null` when the library cannot be read (then no change is dropped for its quiz). */
function libraryOf(app: App): Promise<ReadonlySet<string> | null> {
  return app.store.list().then((lines) => new Set(lines.map((line) => line.id)), () => null);
}

/**
 * Of the kept changes, the ones that still stand: younger than a week, of a quiz that is still on this device.
 * @param app - the mounted creator
 * @param kept - the changes as they were read
 * @param now - the moment now, in ms since 1970
 */
export async function standing(app: App, kept: readonly KeptUndo[], now: number): Promise<KeptUndo[]> {
  const fresh = kept.filter((one) => one.at + UNDO_KEPT_MS > now);
  const library = fresh.length === 0 ? null : await libraryOf(app);
  return library === null ? fresh : fresh.filter((one) => library.has(one.quizId));
}

/**
 * Drops the kept changes whose week is over or whose quiz is gone: what a mount does while the beta switch is off (with
 * it on, undos.ts `mountUndos` does the same on its own list).
 * @param app - the mounted creator
 * @param store - the assistant's own storage; the device's when left out
 * @param now - the moment now, in ms since 1970
 */
export async function purgeUndos(app: App, store: InboxStore = inboxStore(), now: number = Date.now()): Promise<void> {
  const kept = await store.undos();
  const left = await standing(app, kept, now);
  if (left.length < kept.length) await store.keepUndos(left);
  if (!app.signal.aborted) markUndos(app, left.length > 0);
}

const byAge = (a: KeptUndo, b: KeptUndo): number => a.at - b.at;

/**
 * Takes the kept changes of a quiz away: the quiz is being deleted.
 * @param app - the mounted creator
 * @param quizId - the quiz
 * @param store - the assistant's own storage; the device's when left out
 * @returns how to put them back, for the Undo of the delete
 */
export async function takeQuizUndos(app: App, quizId: string, store: InboxStore = inboxStore()): Promise<() => void> {
  const live = LIVE.get(app);
  if (live) {
    const gone = live.list.filter((one) => one.quizId === quizId);
    if (gone.length === 0) return () => undefined;
    live.list.splice(0, live.list.length, ...live.list.filter((one) => one.quizId !== quizId));
    live.changed();
    return () => {
      live.list.push(...gone);
      live.list.sort(byAge);
      live.changed();
    };
  }
  const kept = await store.undos();
  const gone = kept.filter((one) => one.quizId === quizId);
  if (gone.length === 0) return () => undefined;
  const left = kept.filter((one) => one.quizId !== quizId);
  await store.keepUndos(left);
  markUndos(app, left.length > 0);
  return () => {
    markUndos(app, true);
    void store.undos().then((now) => store.keepUndos([...now, ...gone].toSorted(byAge)));
  };
}
