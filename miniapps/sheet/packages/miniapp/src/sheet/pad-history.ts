// The writing panel's history entry (pad.ts): the panel adds an entry with the tool's address and `quizzardSub` + 1 (the
// shell's count of a tool's own entries, app/src/router/history.ts), so Back closes the panel and the tool stays. One move
// through history at a time, as the shell's layers do it (app/src/router/layers.ts, steps.ts; code review 2026-12-13):
// while a step back of the panel's is on its way, a panel opened again gets its entry only when the step has landed —
// pushed before, it would be taken away by the step (Chromium lands it from where it was asked) and the landing would
// close the new panel at once.
import type { Sheet } from "./state.ts";

/** The shell's count of a tool's own history entries under the current one (app/src/router/history.ts `SUB_KEY`). */
const SUB_KEY = "quizzardSub";
/** The shell's mark of a menu's, sheet's or alert's entry (history.ts `LAYER_KEY`): those are the shell's to step over. */
const LAYER_KEY = "quizzardLayer";

/** A step back over a panel's entry is on its way; the next `popstate` is its landing. */
let isStepping = false;
/** The mounted sheet; null between an unmount and the next mount (a step may land then). */
let mounted: Sheet | null = null;

/** How many of the tool's own entries lie below the current history entry. */
function entryDepth(): number {
  const state: unknown = history.state;
  const depth: unknown = typeof state === "object" && state !== null ? Reflect.get(state, SUB_KEY) : 0;
  return typeof depth === "number" ? depth : 0;
}

function isLayerEntry(): boolean {
  const state: unknown = history.state;
  return typeof state === "object" && state !== null && Reflect.has(state, LAYER_KEY);
}

function stepBack(steps: number): void {
  isStepping = true;
  history.go(-steps);
}

/** Tells whether a step back over a panel's entry is on its way: a panel opened now waits for it to land. */
export function isPadStepping(): boolean {
  return isStepping;
}

/**
 * Adds the open panel's entry over the current one with the same address: the shell keeps the tool, Back closes the panel.
 * @param sheet - the sheet whose panel has just opened
 */
export function pushEntry(sheet: Sheet): void {
  const state: unknown = history.state;
  sheet.padEntry = entryDepth() + 1;
  history.pushState({ ...(typeof state === "object" && state !== null ? state : {}), [SUB_KEY]: sheet.padEntry }, "", location.href);
}

/**
 * The panel has closed another way than Back: steps back over its entry while it is the current one, so a later Back
 * goes where it went before and Forward never meets it.
 * @param sheet - the sheet whose panel closed
 */
export function forgetEntry(sheet: Sheet): void {
  if (sheet.padEntry > 0 && entryDepth() === sheet.padEntry) stepBack(1);
  sheet.padEntry = 0;
}

/**
 * Back or Forward. The router has already shown the screen of the entry reached (its listener came first), so `mounted`
 * is null when it is another screen's: nothing here steps out of the tool. A shell layer's entry is the layers'.
 */
function onPopState(): void {
  const hasLanded = isStepping;
  isStepping = false;
  const sheet = mounted;
  if (sheet === null) return;
  const pad = sheet.pad?.open === true ? sheet.pad : null;
  const depth = entryDepth();
  if (hasLanded) {
    if (pad !== null && sheet.padEntry === 0) pushEntry(sheet); // opened again while the step was on its way
  } else if (pad !== null) {
    if (depth >= sheet.padEntry) return;
    sheet.padEntry = 0; // Back has taken the entry already
    pad.close();
  } else if (depth > 0 && !isLayerEntry()) stepBack(depth); // Forward onto a closed panel's entry: one Back would do nothing
}

/**
 * Lets Back close the panel and keep the tool, until the unmount. First steps off a panel entry left from before a
 * reload: nothing is open over it, so one Back would seem to do nothing. The unmount steps off the open panel's entry
 * when it is the current one (a tool mounted again in place: the router writes another screen's entry before it
 * unmounts a tool for it); the next mount then finds the step on its way and does not step again.
 */
export function wirePadHistory(sheet: Sheet): void {
  mounted = sheet;
  window.addEventListener("popstate", onPopState); // one listener for every mount: a step may land after an unmount
  sheet.signal.addEventListener("abort", () => {
    if (mounted === sheet) mounted = null;
    if (sheet.pad?.open === true && !isStepping) forgetEntry(sheet);
  }, { once: true });
  const depth = entryDepth();
  if (depth > 0 && !isStepping && !isLayerEntry()) stepBack(depth);
}
