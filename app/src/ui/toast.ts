// Toasts in a polite live region: one at a time; a pinned toast (e.g. "A new version is ready")
// comes back after any later toast ends, until its action runs. A `background` toast (offline ready,
// the update offer) never replaces a toast with an action: it waits until that one ends, so nobody
// loses an Undo to a message they did not ask for. While a modal is open the toast
// lives inside the topmost open dialog — outside it would be inert and hidden (accessibility §5);
// it moves back to the page when that dialog closes. A mini-app's own dialog counts too
// (toast-island.ts). A `background` note ("Ready to work offline") waits while a tool is open and shows on Home: on a
// phone the toasts drop in under the header, over the tool's title, its first lines and its own first-visit tip (audit
// 2026-12-11 D-05). The pinned update offer is the exception: it has an action the person may want in the tool.
// Order when several wait: a toast the person caused (Undo) > the pinned note (update, download progress) > a background
// note > the Home offer (install), which shows only on a settled Home and gives way to everything (DECISIONS 2026-12-13).
import { t } from "../i18n/index.ts";
import { IDLE_EVENT, SETTLED_EVENT } from "../state.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { syncIslandFocus, watchMiniAppModals } from "./toast-island.ts";
import { pausableTimer } from "./pausable-timer.ts";
import { currentRegion, hasFocusWithin, isHomeSettled, isLoadingFonts, isToolOpen } from "./toast-place.ts";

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
  /** A `background` note that may show over a tool too ("Updated to …"); other background notes wait for Home. */
  readonly overTools?: boolean;
  /**
   * Tells whether a `background` note is still true ("A new version is downloading"): one that waited for another note is
   * dropped instead of shown once this says false.
   */
  readonly isCurrent?: () => boolean;
  /** A ✕ after the action (the install offer): `label` names it, `run` is what closing it means. */
  readonly dismiss?: { readonly label: string; readonly run: () => void };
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
  /** The Home offer ({@link setHomeOffer}): it gives way to a tool, a dialog or any other toast and comes back after. */
  readonly isHomeOffer: boolean;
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
/** The standing offer shown on a settled Home whenever no other toast is ({@link setHomeOffer}). */
let homeOffer: ToastOptions | null = null;
let live: LiveToast | null = null;
/**
 * The Home offer was announced (its first showing). It comes back after every toast, closed dialog and tool: each return
 * is silent — the region is `aria-live="off"` while it shows — or a screen reader would read "Install …" again each time.
 */
let hasAnnouncedOffer = false;
let isWatchingDialogs = false;
let isWatchingTools = false;

/**
 * Follows the screen once a background note is waiting or shown: a tool that opens sends it away, and Home shows the
 * one that waited. Set up once.
 */
function watchTools(): void {
  if (isWatchingTools) return;
  isWatchingTools = true;
  new MutationObserver(() => {
    if (!isToolOpen()) showNext();
    else if (live?.waitsForHome === true || live?.isHomeOffer === true) dismissLive();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tool", "data-splash"] });
  document.addEventListener(IDLE_EVENT, showNext);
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
 * Tells whether a toast offers an action the person may still press before it times out (Undo): an automatic update
 * waits for it (page-state.ts). The pinned update note and the standing Home offer have no timer and do not count.
 */
export function hasPendingAction(): boolean {
  return live !== null && live.holdsAction && live.timer !== null;
}

/** Removes the live toast and its timer; if it had focus, focus goes back to its trigger. */
function dismissLive(): void {
  if (!live) return;
  const wasPending = hasPendingAction();
  const { toast, trigger, timer, isHomeOffer } = live;
  live = null;
  timer?.cancel();
  const hadFocus = hasFocusWithin(toast);
  const region = toast.parentElement;
  toast.remove();
  if (isHomeOffer) region?.setAttribute("aria-live", "polite"); // the next toast is announced again
  if (region) syncIslandFocus(region);
  if (hadFocus && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
  if (wasPending) document.dispatchEvent(new Event(SETTLED_EVENT)); // an update held off by the Undo may go in now
}

function render(region: HTMLElement, options: ToastOptions): void {
  const { message, action, persistent = false, pinned = false } = options;
  const duration = action ? Math.max(options.duration ?? ACTION_MIN_MS, ACTION_MIN_MS) : (options.duration ?? PLAIN_MS);
  dismissLive(); // one at a time: the old toast's timer stops, and its focus goes home first
  watchDialogs();
  const trigger = document.activeElement; // focus returns here if the toast goes while focused
  const toast = options.tone === "error"
    ? h("div", { class: "toast toast--error", role: "alert" }, icon("error"), h("span", {}, message))
    : h("div", { class: options === homeOffer ? "toast toast--offer" : "toast" }, h("span", {}, message));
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
  if (options.dismiss) toast.append(dismissButton(options.dismiss));
  if (options === homeOffer) announceOfferOnce(region);
  region.append(toast);
  syncIslandFocus(region);
  const timer = persistent || pinned ? null : pausableTimer(duration, () => { dismissLive(); showNext(); });
  const waitsForHome = options.background === true && !pinned && options.overTools !== true;
  live = { toast, trigger, timer, holdsAction: action !== undefined && !pinned, isPinned: pinned, waitsForHome, isHomeOffer: options === homeOffer, shownAt: performance.now() };
  if (!timer) return;
  // Time-boxed content waits while the person is on it (WCAG 2.2.1, HIG): hover or focus pauses.
  let isHovered = false;
  const sync = (): void => { if (isHovered || hasFocusWithin(toast)) timer.pause(); else timer.resume(); };
  toast.addEventListener("pointerenter", () => { isHovered = true; sync(); });
  toast.addEventListener("pointerleave", () => { isHovered = false; sync(); });
  toast.addEventListener("focusin", sync);
  toast.addEventListener("focusout", () => { setTimeout(sync); }); // activeElement updates after focusout
}

/** Lets the region announce the Home offer on its first showing only (see {@link hasAnnouncedOffer}). */
function announceOfferOnce(region: HTMLElement): void {
  if (hasAnnouncedOffer) region.setAttribute("aria-live", "off");
  hasAnnouncedOffer = true;
}

/** The ✕ of a toast that stays until it is answered (the install offer). */
function dismissButton({ label, run }: NonNullable<ToastOptions["dismiss"]>): HTMLButtonElement {
  const button = h("button", { class: "toast-dismiss", type: "button", "aria-label": label, title: label });
  button.append(icon("close"));
  button.addEventListener("click", () => {
    dismissLive();
    run();
    showNext();
  });
  return button;
}

/**
 * Tells whether a waiting note keeps its place against a later background note: one due over tools too ("Updated to …"
 * with its What's new, the download note) and still true. The single slot must not lose it to a note that came after.
 */
function isKeptWaiting(waiting: ToastOptions | null): boolean {
  return waiting?.overTools === true && waiting.isCurrent?.() !== false;
}

/**
 * When no toast is visible (the last one has ended): shows the background toast that waited for it,
 * else the pinned toast again, else the Home offer on a settled Home.
 */
function showNext(): void {
  const region = currentRegion();
  if (!region || live) return;
  if (waitingToast?.isCurrent?.() === false) waitingToast = null; // no longer true: it would mislead
  // The note that waited keeps waiting while a tool is open (watchTools); the pinned offer does not.
  const isNoteDue = waitingToast !== null && (!isToolOpen() || waitingToast.overTools === true);
  const next = isNoteDue ? waitingToast : pinnedToast;
  if (isNoteDue) waitingToast = null;
  if (next) render(region, next);
  else if (homeOffer && isHomeSettled(region)) render(region, homeOffer);
}

/**
 * Sets the standing offer of Home (the install offer) or takes it away (`null`). It shows only on a settled Home with
 * nothing open and no other toast, leaves when a tool, a dialog or another toast comes, and returns after; it never
 * replaces a toast. Make it `persistent`: it stays until the person answers it.
 */
export function setHomeOffer(options: ToastOptions | null): void {
  homeOffer = options;
  if (options === null) {
    if (live?.isHomeOffer === true) dismissLive();
    showNext();
    return;
  }
  watchTools();
  watchDialogs();
  showNext();
}

/** Takes the pinned toast away (the download progress once the download is over); the next toast may show. */
export function clearPinned(): void {
  pinnedToast = null;
  if (live?.isPinned !== true) return;
  dismissLive();
  showNext();
}

/**
 * Moves the visible toast into the region that is perceivable now: into a modal that just opened,
 * back to the page (or the next modal) when one closes. Call after showModal() and on close.
 */
export function relocateToasts(): void {
  // Nothing to move: no island is made for an empty region. The Home offer alone counts only on Home (it comes back
  // when a menu or sheet closes there); in a tool a mini-app's modal would get an empty island each time it opens.
  if (!live && !pinnedToast && !waitingToast && (homeOffer === null || isToolOpen())) return;
  const region = currentRegion();
  // The Home offer never goes into a dialog or a menu: it waits on the page and comes back when they close.
  if (live?.isHomeOffer === true && region !== null && !region.matches("body > [data-toasts]")) {
    dismissLive();
    showNext();
    return;
  }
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
    void document.fonts.ready.then(() => { if (options.isCurrent?.() !== false) showToast(options); });
    return;
  }
  const region = currentRegion();
  if (!region) return;
  if (options.pinned) pinnedToast = options;
  const waitsForHome = options.background === true && options.pinned !== true && options.overTools !== true;
  if (waitsForHome) watchTools();
  // A background note never cuts another note short: it waits for any note that is on its timer
  // ("Leaderboard copied ✓" was sometimes replaced the moment the app finished saving itself for offline use), and a
  // note that is not pinned waits for Home while a tool is open.
  if (options.background && (live?.timer || (waitsForHome && isToolOpen()))) {
    if (!options.pinned && !isKeptWaiting(waitingToast)) waitingToast = options; // a pinned one is shown by showNext() anyway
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
