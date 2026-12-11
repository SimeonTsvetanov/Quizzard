// Toasts in a polite live region: one at a time; a pinned toast (e.g. "New version available")
// comes back after any later toast ends, until its action runs. A `background` toast (offline ready,
// the update offer) never replaces a toast with an action: it waits until that one ends, so nobody
// loses an Undo to a message they did not ask for. While a modal is open the toast
// lives inside the topmost open dialog — outside it would be inert and hidden (accessibility §5);
// it moves back to the page when that dialog closes. A mini-app's own dialog counts too
// (toast-island.ts). A `background` note ("Ready to work offline") waits while a tool is open and shows on Home: on a
// phone the toasts drop in under the header, over the tool's title, its first lines and its own first-visit tip (audit
// 2026-12-11 D-05). The pinned update offer is the exception: it has an action the person may want in the tool.
import { t } from "../i18n/index.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { islandRegion, syncIslandFocus, topMiniAppModal, watchMiniAppModals } from "./toast-island.ts";

/** Options of {@link showToast}; `message` is always rendered as text, never as HTML. */
export interface ToastOptions {
  readonly message: string;
  /** "error" is announced at once (`role="alert"`) and shows the danger colour; default "info". */
  readonly tone?: "info" | "error";
  readonly action?: { readonly label: string; readonly run: () => void };
  readonly persistent?: boolean;
  /** Persistent and shown again whenever a later toast ends, until its action runs (update offer). */
  readonly pinned?: boolean;
  /**
   * Not an answer to something the person just did (the worker finished saving the app, an update
   * arrived): while a toast with an action is showing, this one waits for it to end.
   */
  readonly background?: boolean;
  /** ms; default PLAIN_MS — toasts with an action last at least ACTION_MIN_MS. */
  readonly duration?: number;
}

interface LiveToast {
  readonly toast: HTMLElement;
  /** The control that had focus when the toast appeared; focus returns there. */
  readonly trigger: Element | null;
  readonly timer: ReturnType<typeof pausableTimer> | null;
  /** It offers an action the person may still want (Undo, Install) and is not the pinned offer, which returns by itself. */
  readonly holdsAction: boolean;
  /** A pinned toast (the update offer): it moves into an opening dialog, it is not dismissed by it. */
  readonly isPinned: boolean;
  /** A `background` note that is not pinned: it gives way when a tool opens and comes back on Home. */
  readonly waitsForHome: boolean;
  /** When it appeared (ms, `performance.now()`), for the tap grace. */
  readonly shownAt: number;
}

/**
 * How long a note stays (Moni 2026-11-23: "it stays a long time and is in the way"): long enough to
 * read a few words, and it also goes at the next tap anywhere else. While hovered or focused it
 * waits (WCAG 2.2.1), so nobody loses it while reaching for it.
 */
const PLAIN_MS = 2500;
/** A note with an action (Undo) stays a little longer: there is something to reach for. */
const ACTION_MIN_MS = 5000;
/** A tap this soon after a note appeared does not dismiss it: it is usually the end of the gesture that caused it. */
const TAP_GRACE_MS = 500;
let pinnedToast: ToastOptions | null = null;
/** The last `background` toast that arrived while an action toast was showing; shown when that one ends. */
let waitingToast: ToastOptions | null = null;
let live: LiveToast | null = null;
let isWatchingDialogs = false;
let isWatchingTools = false;

/** Whether a tool is on screen (router/screen.ts sets `data-tool` on the root while one is). */
function isToolOpen(): boolean {
  return document.documentElement.hasAttribute("data-tool");
}

/**
 * Follows the screen once a background note is waiting or shown: a tool that opens sends it away, and Home shows the
 * one that waited. Set up once.
 */
function watchTools(): void {
  if (isWatchingTools) return;
  isWatchingTools = true;
  new MutationObserver(() => {
    if (!isToolOpen()) showNext();
    else if (live?.waitsForHome === true) dismissLive();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tool"] });
}

/** Whether the page still waits for a font (never true where the browser has no font loading API). */
function isLoadingFonts(): boolean {
  return (document.fonts as FontFaceSet | undefined)?.status === "loading";
}

/** Returns a new, empty polite toast region; dialog.ts puts one in every sheet. */
export function createToastRegion(): HTMLDivElement {
  return h("div", { class: "toast-region", role: "status", "aria-live": "polite", "data-toasts": "" });
}

/**
 * The region inside the topmost open modal (created on demand): a shell `<dialog>` first — it is in the
 * top layer, above anything a mini-app renders — then a mini-app's own dialog, else the page's region.
 */
function currentRegion(): HTMLElement | null {
  const dialog = [...document.querySelectorAll("dialog")].filter((d) => d.matches(":modal")).at(-1);
  if (dialog) return dialog.querySelector<HTMLElement>(":scope > [data-toasts]") ?? dialog.appendChild(createToastRegion());
  const miniAppModal = topMiniAppModal();
  if (miniAppModal) return islandRegion(miniAppModal, createToastRegion);
  return document.querySelector<HTMLElement>("body > [data-toasts]");
}

/** Moves the toast whenever a dialog closes or a mini-app's dialog opens or closes; set up once. */
function watchDialogs(): void {
  if (isWatchingDialogs) return;
  isWatchingDialogs = true;
  // A closing dialog (sheet, alert, menu) takes its region with it: bring the toast back.
  // `close` does not bubble, so listen in the capture phase.
  document.addEventListener("close", () => { relocateToasts(); }, true);
  // A tap anywhere but on the note sends it away, as in other apps; a note that waits for an answer
  // (the update offer, an error that stays) is not time-boxed and stays.
  document.addEventListener("pointerdown", (event) => {
    if (!live?.timer || performance.now() - live.shownAt < TAP_GRACE_MS) return;
    if (event.composedPath().includes(live.toast)) return; // on the note itself: its button, or to hold it
    dismissLive();
    showNext();
  }, true);
  const outlet = document.querySelector("[data-outlet]");
  if (outlet) watchMiniAppModals(outlet, relocateToasts);
}

/**
 * Returns a timer that calls `onEnd` after `ms`, paused while `pause()` holds and resumed with the
 * remaining time on `resume()` — for toasts that wait while hovered or focused.
 */
export function pausableTimer(ms: number, onEnd: () => void): { pause: () => void; resume: () => void; cancel: () => void } {
  let remaining = ms;
  let startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(onEnd, remaining);
  return {
    pause: () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      remaining -= Date.now() - startedAt;
    },
    resume: () => {
      if (timer !== undefined) return;
      startedAt = Date.now();
      timer = setTimeout(onEnd, Math.max(remaining, 0));
    },
    cancel: () => {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}

/** Focus is inside `element` — also when it sits in a shadow root (toast-island.ts), whose focus the document only sees as its host. */
function hasFocusWithin(element: HTMLElement): boolean {
  const root = element.getRootNode();
  const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
  return element.contains(active);
}

/** Removes the live toast and its timer; if it had focus, focus goes back to its trigger. */
function dismissLive(): void {
  if (!live) return;
  const { toast, trigger, timer } = live;
  live = null;
  timer?.cancel();
  const hadFocus = hasFocusWithin(toast);
  const region = toast.parentElement;
  toast.remove();
  if (region) syncIslandFocus(region);
  if (hadFocus && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
}

function render(region: HTMLElement, options: ToastOptions): void {
  const { message, action, persistent = false, pinned = false } = options;
  const duration = action ? Math.max(options.duration ?? ACTION_MIN_MS, ACTION_MIN_MS) : (options.duration ?? PLAIN_MS);
  dismissLive(); // one at a time: the old toast's timer stops, and its focus goes home first
  watchDialogs();
  const trigger = document.activeElement; // focus returns here if the toast goes while focused
  const toast = options.tone === "error"
    ? h("div", { class: "toast toast--error", role: "alert" }, icon("error"), h("span", {}, message))
    : h("div", { class: "toast" }, h("span", {}, message));
  if (action) {
    const button = h("button", { type: "button" }, action.label);
    button.addEventListener("click", () => {
      dismissLive();
      if (pinned) pinnedToast = null;
      action.run();
      showNext();
    });
    toast.append(button);
  }
  region.append(toast);
  syncIslandFocus(region);
  const timer = persistent || pinned ? null : pausableTimer(duration, () => { dismissLive(); showNext(); });
  live = { toast, trigger, timer, holdsAction: action !== undefined && !pinned, isPinned: pinned, waitsForHome: options.background === true && !pinned, shownAt: performance.now() };
  if (!timer) return;
  // Time-boxed content waits while the person is on it (WCAG 2.2.1, HIG): hover or focus pauses.
  let isHovered = false;
  const sync = (): void => { if (isHovered || hasFocusWithin(toast)) timer.pause(); else timer.resume(); };
  toast.addEventListener("pointerenter", () => { isHovered = true; sync(); });
  toast.addEventListener("pointerleave", () => { isHovered = false; sync(); });
  toast.addEventListener("focusin", sync);
  toast.addEventListener("focusout", () => { setTimeout(sync); }); // activeElement updates after focusout
}

/**
 * When no toast is visible (the last one has ended): shows the background toast that waited for it,
 * else the pinned toast again.
 */
function showNext(): void {
  const region = currentRegion();
  if (!region || live) return;
  // The note that waited keeps waiting while a tool is open (watchTools); the pinned offer does not.
  const isNoteDue = waitingToast !== null && !isToolOpen();
  const next = isNoteDue ? waitingToast : pinnedToast;
  if (isNoteDue) waitingToast = null;
  if (next) render(region, next);
}

/**
 * Moves the visible toast into the region that is perceivable now: into a modal that just opened,
 * back to the page (or the next modal) when one closes. Call after showModal() and on close.
 */
export function relocateToasts(): void {
  if (!live && !pinnedToast && !waitingToast) return; // nothing to move: no island is made for an empty region
  const region = currentRegion();
  // A plain note ("Teams copied ✓") has done its job once the user opens a menu or a dialog over it:
  // carrying it along put it on top of the menu (Moni 2026-11-22). Toasts with an action (Undo,
  // Reload) and pinned ones still move, so they stay reachable.
  if (live && region && live.toast.parentElement !== region && !live.holdsAction && !live.isPinned && region.closest("dialog") && !live.toast.closest("dialog")) {
    dismissLive();
    showNext();
    return;
  }
  if (live && region && live.toast.parentElement !== region) {
    const from = live.toast.parentElement;
    region.append(live.toast);
    if (from) syncIslandFocus(from);
    syncIslandFocus(region);
  }
  showNext();
}

/**
 * Shows one toast at a time (inside the open modal, if any); a `pinned` toast returns after later
 * ones, a `background` toast waits while any time-boxed toast is showing.
 */
export function showToast(options: ToastOptions): void {
  // A background note that arrives while the page's fonts are still loading waits for them: its
  // words would be measured in the fallback font and the note would change width — and so place —
  // when the real one lands (a tiny layout shift on Home when the app finished saving itself for
  // offline use in the first second; CI saw 0.0000129).
  if (options.background && isLoadingFonts()) {
    void document.fonts.ready.then(() => { showToast(options); });
    return;
  }
  const region = currentRegion();
  if (!region) return;
  if (options.pinned) pinnedToast = options;
  const waitsForHome = options.background === true && options.pinned !== true;
  if (waitsForHome) watchTools();
  // A background note never cuts another note short: it waits for any note that is on its timer
  // ("Leaderboard copied ✓" was sometimes replaced the moment the app finished saving itself for offline use), and a
  // note that is not pinned waits for Home while a tool is open.
  if (options.background && (live?.timer || (waitsForHome && isToolOpen()))) {
    if (!options.pinned) waitingToast = options; // a pinned one is shown by showNext() anyway
    return;
  }
  render(region, options);
}

/**
 * Undo instead of "Are you sure?" for small, reversible actions (remove one item, clear a field):
 * do the action at once, then offer Undo for a few seconds (until the next tap elsewhere), paused while hovered/focused (design →
 * ui-patterns §4, §6). Bulk or irreversible actions still use confirmAction().
 */
export function showUndo(message: string, undo: () => void, duration = ACTION_MIN_MS): void {
  showToast({ message, duration, action: { label: t("shell.undo"), run: () => { undo(); showToast({ message: t("shell.undone") }); } } });
}
