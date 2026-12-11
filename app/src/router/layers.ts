// One history entry per open layer — the menu, a sheet, an alert — so the browser's or the phone's Back closes the
// top-most layer and nothing else (audit 2026-12-11 F-19, DECISIONS 2026-12-11). An entry copies the state and address
// of the entry below and adds its depth (history.ts), so the router and a mini-app read their own screen in it. A layer
// closed another way steps back over its own entry: a later Back goes where it went before, Forward never reopens it.
import { layerState, readLayerDepth, screenUrl } from "./history.ts";

/** Options of {@link openLayer}. */
export interface LayerOptions {
  /** The sheet's deep link (`#settings`): the address of its entry. Without one the entry keeps the address below. */
  readonly hash?: string;
  /** What Back does; default `close()`. A guard may keep the dialog open (its alert's "Keep editing"): it gets a new entry. */
  readonly onBack?: () => unknown;
}

/**
 * What becomes of a layer's entry when the layer closes for something else to show: `hold` keeps it under what opens
 * next (the menu, shown again when its item's sheet closes); `pass` gives it to the next layer (one sheet replacing another).
 */
export type KeptEntry = "hold" | "pass";

interface Layer {
  readonly dialog: HTMLDialogElement;
  readonly options: LayerOptions;
  /** Its entry's depth; 0 while the entry waits for a step back to land (two moves through history never overlap). */
  depth: number;
  /** The hash of its entry's address. */
  hash: string;
  kept: KeptEntry | null;
}

/** A step back whose `popstate` never came (a browser that dropped it) stops being waited for after this long. */
const STEP_TIMEOUT_MS = 1000;

const layers: Layer[] = [];
const watched = new WeakSet<HTMLDialogElement>();
let pendingSteps = 0;
let lastPopAt = 0;
let waiting: (() => void)[] = [];

/**
 * Gives an open dialog its history entry, so Back closes it. Call right after `showModal()`.
 * @param dialog - the dialog on show; a dialog kept with `hold` shows again over its own entry
 * @param options - its deep link and what Back does
 */
export function openLayer(dialog: HTMLDialogElement, options: LayerOptions = {}): void {
  window.addEventListener("popstate", onPopState); // the same listener again is not added twice
  watch(dialog);
  const known = find(dialog);
  if (known !== undefined) {
    known.kept = null;
    return;
  }
  const layer: Layer = { dialog, options, depth: 0, hash: "", kept: null };
  const top = layers.at(-1);
  const isAdopting = top?.kept === "pass" && !top.dialog.open;
  if (isAdopting) layers.pop();
  layers.push(layer);
  if (isAdopting && top.depth > 0) write(layer, true);
  else if (pendingSteps === 0) write(layer, false);
}

/**
 * Keeps a layer's entry when the layer closes next; {@link dropKeptEntry} ends that.
 * @param dialog - an open layer's dialog
 * @param kept - whether the entry stays under what opens next or goes to it ({@link KeptEntry})
 */
export function keepEntry(dialog: HTMLDialogElement, kept: KeptEntry): void {
  const layer = find(dialog);
  if (layer !== undefined) layer.kept = kept;
}

/**
 * Lets go of a kept entry that nothing took (the item opened no sheet: the device's own share sheet, an update check).
 * A held entry under an open layer stays: that layer gives it back when it closes.
 * @param dialog - the dialog given to {@link keepEntry}
 */
export function dropKeptEntry(dialog: HTMLDialogElement): void {
  const layer = find(dialog);
  if (layer === undefined || layer.kept === null || dialog.open || layer !== layers.at(-1)) return;
  layer.kept = null;
  release(layer);
}

/** Resolves once no step back of a closed layer is on its way: what runs next may add or leave history entries. */
export function historySettled(): Promise<void> {
  return pendingSteps === 0 ? Promise.resolve() : new Promise((resolve) => { waiting.push(resolve); });
}

/**
 * Leaves an entry of a layer from before a reload (opened, then the page reloaded or came back from another page
 * without the back/forward cache): nothing is open over it, so one Back would seem to do nothing. Call once after the
 * first screen is shown and its deep link asked for; a sheet that link opens gets its entry once the step has landed.
 */
export function leaveStaleLayerEntry(): void {
  const depth = readLayerDepth(history.state);
  if (depth > 0 && layers.length === 0) {
    window.addEventListener("popstate", onPopState);
    stepBack(depth);
  }
}

function find(dialog: HTMLDialogElement): Layer | undefined {
  return layers.find((layer) => layer.dialog === dialog);
}

/** Closed another way than Back: its entry goes, unless it was reopened at once (dialog.ts), went with Back or is kept. */
function watch(dialog: HTMLDialogElement): void {
  if (watched.has(dialog)) return;
  watched.add(dialog);
  dialog.addEventListener("close", () => {
    const layer = find(dialog);
    if (dialog.open || layer?.kept !== null) return;
    release(layer);
  });
}

/** Writes a layer's entry: over the entry on show, or in place of it (a passed entry, or one left from a reload). */
function write(layer: Layer, isAdopting: boolean): void {
  const below = layers[layers.indexOf(layer) - 1]?.depth ?? 0;
  const current = readLayerDepth(history.state);
  // A deep link (#settings) opened over its own address: the entry below becomes the screen's, so Back lands there.
  if (current === 0 && layer.options.hash !== undefined && location.hash === layer.options.hash) history.replaceState(history.state, "", screenUrl());
  layer.depth = below + 1;
  layer.hash = layer.options.hash ?? location.hash;
  const state = layerState(history.state, layer.depth);
  const url = `${location.pathname}${location.search}${layer.hash}`;
  if (isAdopting || current > below) history.replaceState(state, "", url);
  else history.pushState(state, "", url);
}

function release(layer: Layer): void {
  layers.splice(layers.indexOf(layer), 1);
  // Never written, or not the entry on show: an entry left under others is stepped over when Back reaches it.
  if (layer.depth === 0 || readLayerDepth(history.state) !== layer.depth) return;
  stepBack(1);
}

function stepBack(steps: number): void {
  pendingSteps += 1;
  const askedAt = performance.now();
  history.go(-steps);
  setTimeout(() => {
    if (pendingSteps === 0 || lastPopAt >= askedAt) return;
    pendingSteps = 0;
    settle();
  }, STEP_TIMEOUT_MS);
}

/** Back or Forward: closes every layer above the entry reached; an entry of a layer that is gone is stepped over. */
function onPopState(): void {
  lastPopAt = performance.now();
  if (pendingSteps > 0) pendingSteps -= 1;
  const reached = readLayerDepth(history.state);
  for (const layer of layers.toReversed()) { // top first, as one Back at a time would
    if (layer.depth > reached) closeByBack(layer);
  }
  const top = layers.findLast((layer) => layer.depth > 0);
  const topDepth = top?.depth ?? 0;
  if (reached > topDepth) {
    // Its address first: the hashchange that follows this popstate must not reopen a sheet (#settings) from it.
    history.replaceState(history.state, "", top === undefined ? screenUrl() : `${location.pathname}${location.search}${top.hash}`);
    stepBack(reached - topDepth);
    return;
  }
  if (pendingSteps === 0) settle();
}

function closeByBack(layer: Layer): void {
  layers.splice(layers.indexOf(layer), 1);
  const { dialog, options } = layer;
  if (!dialog.open) return; // a kept entry whose dialog is already closed
  if (options.onBack === undefined) {
    dialog.close();
    return;
  }
  void Promise.resolve(options.onBack()).then(() => {
    if (dialog.open && find(dialog) === undefined) openLayer(dialog, options);
  });
}

/** History has landed: entries that waited are written, and whoever waited goes on. */
function settle(): void {
  for (const layer of layers) {
    if (layer.depth === 0) write(layer, false);
  }
  const done = waiting;
  waiting = [];
  for (const resolve of done) resolve();
}
