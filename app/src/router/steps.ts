// The steps back through history that the layers take over their own entries (router/layers.ts), and when they have
// landed. A step has landed when history reaches the layer depth it aimed at; nothing waits for one for ever: after
// STEP_TIMEOUT_MS without any move through history, every step still on its way is given up (code review 2026-12-11).
import { readLayerDepth } from "./history.ts";
import { isReloading } from "../state.ts";

/** How long after the last move through history (a step asked, a `popstate`) a step that never landed is given up. */
export const STEP_TIMEOUT_MS = 1000;

/** The layer depth each step on its way aims at, oldest first. */
let aims: number[] = [];
let deadline: ReturnType<typeof setTimeout> | undefined;
/** `history.length` when the last step was asked, or the last new entry counted: a longer history has a new entry. */
let lengthAtStep = 0;
let waiting: (() => void)[] = [];
/** What runs once no step is on its way any more: the layers write the entries that waited (set by {@link onSettle}). */
let whenSettled: () => void = () => undefined;

/**
 * Sets what runs each time history has settled, before whoever waited in {@link historySettled} goes on.
 * @param run - the layers' own settling (entries that waited are written)
 */
export function onSettle(run: () => void): void {
  whenSettled = run;
}

/** Tells whether a step back is on its way: a new layer's entry waits for it, so two moves never overlap. */
export function isStepping(): boolean {
  return aims.length > 0;
}

/** Resolves once no step back of a closed layer is on its way: what runs next may add or leave history entries. */
export function historySettled(): Promise<void> {
  return isStepping() ? new Promise((resolve) => { waiting.push(resolve); }) : Promise.resolve();
}

/**
 * Steps back over entries of layers that are gone.
 * @param steps - how many entries, ≥ 1
 */
export function stepBack(steps: number): void {
  // A sheet whose chunk failed is reloading the page (pwa.ts): a step now would cancel the reload, and the new page
  // steps over the entry left behind itself (layers.ts leaveStaleLayerEntry).
  if (isReloading()) return;
  aims.push(Math.max(0, readLayerDepth(history.state) - steps));
  lengthAtStep = history.length;
  history.go(-steps);
  armDeadline();
}

/**
 * Counts a `popstate`: the steps that aimed at the depth reached have landed, with any older one the browser merged
 * into it (a second `history.go` may replace the first). A move that reaches no aim is the person's own Back or
 * Forward; one that reaches the same depth a step aimed at is taken for that step — either way the same entries are left.
 * @param reached - the layer depth of the entry reached
 */
export function countArrival(reached: number): void {
  const landed = aims.lastIndexOf(reached);
  if (landed !== -1) aims = aims.slice(landed + 1);
  if (isStepping()) armDeadline();
  else clearTimeout(deadline);
}

/**
 * Tells whether a `popstate` reached a new entry while a step is on its way: the person followed a link or typed an
 * address before the step landed. That is no step of ours (it lands later, and Chromium lands it from where it was
 * asked, taking the new entry away): counted once, so the step's own landing is still seen.
 * @param reached - the layer depth of the entry reached; a new entry is a screen's (0)
 */
export function isNewEntryWhileStepping(reached: number): boolean {
  if (!isStepping() || reached !== 0 || history.length <= lengthAtStep) return false;
  lengthAtStep = history.length;
  return true;
}

/** History has landed: the layers write their waiting entries, then whoever waited goes on. */
export function settle(): void {
  whenSettled();
  const done = waiting;
  waiting = [];
  for (const resolve of done) resolve();
}

/** (Re)starts the wait from now: a step still on its way when it ends never comes (a browser that dropped it). */
function armDeadline(): void {
  clearTimeout(deadline);
  deadline = setTimeout(() => {
    deadline = undefined;
    if (!isStepping()) return;
    aims = [];
    settle();
  }, STEP_TIMEOUT_MS);
}
