// One history entry per open layer — the menu, a sheet, an alert — so the browser's or the phone's Back closes the
// top-most layer and nothing else (audit 2026-12-11 F-19, DECISIONS 2026-12-11). An entry copies the state and address
// of the entry below and adds its depth (history.ts), so the router and a mini-app read their own screen in it. A layer
// closed another way steps back over its own entry (steps.ts): a later Back goes where it went before, Forward never reopens it.
import { layerState, readLayerDepth, screenUrl } from "./history.ts";
import { countArrival, isNewEntryWhileStepping, isStepping, onSettle, settle, stepBack } from "./steps.ts";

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

const layers: Layer[] = [];
const watched = new WeakSet<HTMLDialogElement>();
/** The address the person went to while a step of ours was on its way; the step took it away when it landed. */
let overtaken: string | null = null;

onSettle(() => {
  followOvertaken();
  for (const layer of layers) {
    if (layer.depth === 0) write(layer, false);
  }
});

/**
 * Gives an open dialog its history entry, so Back closes it. Call right after `showModal()`.
 * @param dialog - the dialog on show; a dialog kept with `hold` shows again over its own entry
 * @param options - its deep link and what Back does
 */
export function openLayer(dialog: HTMLDialogElement, options: LayerOptions = {}): void {
  listen();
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
  else if (!isStepping()) write(layer, false);
}

/**
 * Keeps a layer's entry when the layer closes next; {@link dropKeptEntry} or {@link forgetKeptEntry} ends that.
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
  if (find(dialog) === layers.at(-1)) forgetKeptEntry(dialog);
}

/**
 * Lets go of a kept entry whose request was overtaken (Help asked from the menu, Share from the header before Help's
 * code arrived): nothing will give it back, wherever it lies. Under another layer it is stepped over when Back reaches it.
 * @param dialog - the dialog given to {@link keepEntry}
 */
export function forgetKeptEntry(dialog: HTMLDialogElement): void {
  const layer = find(dialog);
  if (layer === undefined || layer.kept === null || dialog.open) return;
  layer.kept = null;
  release(layer);
}

/**
 * Tells whether a `history.state` is the entry of a layer that is gone (Forward onto a closed one, one left under others,
 * one from before a reload): the layers step over it, so the router shows no screen for it.
 * @param state - `history.state` as found
 */
export function isSteppedOver(state: unknown): boolean {
  const depth = readLayerDepth(state);
  return depth > 0 && !layers.some((layer) => layer.depth === depth);
}

/**
 * Starts listening to Back and Forward, and leaves an entry of a layer from before a reload (opened, then the page
 * reloaded or came back from another page without the back/forward cache): nothing is open over it, so one Back would
 * seem to do nothing. Call once after the first screen is shown and its deep link asked for; a sheet that link opens
 * gets its entry once the step has landed.
 */
export function leaveStaleLayerEntry(): void {
  listen();
  const depth = readLayerDepth(history.state);
  if (depth > 0 && layers.length === 0) stepBack(depth);
}

/** The one `popstate` listener (adding the same one again adds nothing). */
function listen(): void {
  window.addEventListener("popstate", onPopState);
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

/** Back or Forward: closes every layer above the entry reached; an entry of a layer that is gone is stepped over. */
function onPopState(): void {
  const reached = readLayerDepth(history.state);
  if (isNewEntryWhileStepping(reached)) overtaken = location.hash;
  else countArrival(reached);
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
  if (!isStepping()) settle();
}

/**
 * Follows the link again that a step of ours took away by landing after it: a quick tap is never swallowed (the menu
 * closed, then Help or a tool at once). Its hashchange opens the sheet or shows the screen, as the first one would have.
 */
function followOvertaken(): void {
  const hash = overtaken;
  overtaken = null;
  if (hash !== null && hash !== "" && location.hash !== hash) location.hash = hash;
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
