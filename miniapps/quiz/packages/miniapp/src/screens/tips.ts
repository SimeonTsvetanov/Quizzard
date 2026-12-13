// The wizard's tips (DESIGN-2026-12-05 §5 #7, #9): a small speech bubble from the Quizmage wizard at a few
// first-run moments and in context, each shown once per device (storage/tips.ts). A bubble is part of the
// screen it is drawn with — in the flow, so nothing jumps and nothing under it is covered — at most one per
// screen, never while a modal is open (the "New quiz" window draws its own inside it: windowTipBubble); it never
// takes the focus, and its close button, Escape or a tap anywhere else removes it.
// The e2e build shows none unless a spec asks (tests/e2e/support/tips.ts), so other specs never meet one.
import type { Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { type TipId, hasSeenTip, markTipSeen } from "../storage/tips.ts";

/** The global an e2e spec sets (before the page loads) to see the tips in the e2e build. */
const E2E_TIPS_SWITCH = "quizzardE2eTips";

/** Whether tips are shown in this build: always, except in the e2e build without the spec's switch. */
function isTipsOn(): boolean {
  return import.meta.env.MODE !== "e2e" || Reflect.get(globalThis, E2E_TIPS_SWITCH) === true;
}

/** A tip on show. */
interface ShownTip {
  readonly id: TipId;
  isOpen: boolean;
  /** Stops the Escape and tap listeners of the bubble drawn last. */
  keys: AbortController;
}

/** The tip of the screen on show: kept across redraws of that screen, gone with the next screen. */
interface ScreenTip extends ShownTip {
  /** The route it was shown on; a new route object means another visit (app/mount.ts `show`). */
  readonly route: Route;
}

const screenTips = new WeakMap<App, ScreenTip>();

/**
 * Decides whether the tip is drawn now: again on a redraw of the screen that showed it (until closed), or
 * for the first time when this device has not seen it, no other tip had this visit of the screen and no
 * modal is open. Seen from the moment it shows: leaving the screen without closing it counts.
 */
function claim(app: App, id: TipId): ScreenTip | null {
  const current = screenTips.get(app);
  if (current?.route === app.route) return current.id === id && current.isOpen ? current : null;
  const { prefs } = app.context.storage;
  if (!isTipsOn() || hasSeenTip(prefs, id) || document.querySelector("dialog[open]") !== null) return null;
  markTipSeen(prefs, id);
  const tip: ScreenTip = { id, route: app.route, isOpen: true, keys: new AbortController() };
  screenTips.set(app, tip);
  return tip;
}

/** Where a bubble stands: beside the small wizard (default), under the big wizard of an empty library, or over the stage. */
export type TipPlace = "side" | "below-wizard" | "stage";

/** Inputs of {@link tipBubble}. */
export interface TipBubbleOptions {
  /** Where it stands; `side` and `stage` show the small wizard. */
  readonly place?: TipPlace;
  /** Where the focus goes when it was on the close button: the action the tip is about. */
  readonly focusAfter: () => HTMLElement | null;
  /** Runs once it is closed (the stage stops watching its moves). */
  readonly onClose?: () => void;
}

/** Removes the bubble for good: the focus, if it was inside, goes to the action the tip is about. */
function close(bubble: HTMLElement, tip: ShownTip, options: TipBubbleOptions): void {
  if (!tip.isOpen) return;
  tip.isOpen = false;
  tip.keys.abort();
  const hadFocus = bubble.contains(document.activeElement);
  bubble.remove();
  if (hadFocus) options.focusAfter()?.focus();
  options.onClose?.();
}

/**
 * Escape closes the bubble — unless a modal is open whose Escape is its own (the bubble is not in it) or the key was
 * already used; a bubble inside a window takes the key first and the window stays. A tap or click anywhere but on the
 * bubble closes it too, before the tapped control acts (the bubble is gone as the person moves on).
 */
function closeOnLeave(app: App, bubble: HTMLElement, tip: ShownTip, options: TipBubbleOptions & { readonly isInWindow: boolean }): void {
  tip.keys.abort(); // the bubble of an earlier draw of this screen stops listening
  tip.keys = new AbortController();
  const signal = AbortSignal.any([tip.keys.signal, app.signal]);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !bubble.isConnected) return;
    if (options.isInWindow) event.preventDefault(); // the window's own Escape would close it with the bubble
    else if (document.querySelector("dialog[open]") !== null) return;
    close(bubble, tip, options);
  }, { signal, capture: options.isInWindow });
  document.addEventListener("click", (event) => {
    if (!bubble.isConnected || (event.target instanceof Node && bubble.contains(event.target))) return;
    close(bubble, tip, options);
  }, { signal, capture: true });
}

/** Draws the bubble of a tip that is due: the wizard, the words and the close button. */
function drawBubble(app: App, tip: ShownTip, options: TipBubbleOptions & { readonly isInWindow: boolean }): HTMLElement {
  const { t } = app;
  const place = options.place ?? "side";
  // role="status": a polite live region that never takes the focus; the close button is in the tab order.
  const bubble = h("div", { class: "quiz-tip", "data-tip": tip.id, "data-place": place, role: "status", "aria-label": t("tips.label") });
  const closeButton = iconButton("x", t("tips.close"), { class: "quiz-tip-close", "data-tip-close": "" });
  closeButton.addEventListener("click", () => { close(bubble, tip, options); });
  // The wizard is the shell's own logo file, as in the empty library (a decoration: the words say it all).
  if (place !== "below-wizard") bubble.append(h("img", { class: "quiz-tip-wizard", src: `${import.meta.env.BASE_URL}logo.svg`, alt: "", width: "32", height: "32" }));
  bubble.append(h("div", { class: "quiz-tip-bubble" }, h("p", { class: "quiz-tip-text" }, t(`tips.${tip.id}`)), closeButton));
  closeOnLeave(app, bubble, tip, options);
  return bubble;
}

/**
 * Returns the wizard's bubble for a tip when it is due on this screen (see the module comment), else `null`.
 * @param app - the mounted creator
 * @param id - the tip; its words are `tips.<id>`
 * @param options - where it stands and where the focus goes when it is closed
 */
export function tipBubble(app: App, id: TipId, options: TipBubbleOptions): HTMLElement | null {
  const tip = claim(app, id);
  return tip ? drawBubble(app, tip, { ...options, isInWindow: false }) : null;
}

/**
 * Returns the wizard's bubble for a tip inside a window that is about to open (the "New quiz" window), when this device
 * has not seen it, else `null`. It belongs to the window, not to the screen under it: Escape closes it first.
 * @param app - the mounted creator
 * @param id - the tip; its words are `tips.<id>`
 * @param options - where the focus goes when it is closed, and what runs then
 */
export function windowTipBubble(app: App, id: TipId, options: TipBubbleOptions): HTMLElement | null {
  const { prefs } = app.context.storage;
  if (!isTipsOn() || hasSeenTip(prefs, id)) return null;
  markTipSeen(prefs, id);
  return drawBubble(app, { id, isOpen: true, keys: new AbortController() }, { ...options, isInWindow: true });
}

/** The Undo tip's words for the first Undo toast after a delete on this device (shown once); "" after that. */
function undoTip(app: App): string {
  const { prefs } = app.context.storage;
  if (!isTipsOn() || hasSeenTip(prefs, "undo")) return "";
  markTipSeen(prefs, "undo");
  return app.t("tips.undo");
}

/**
 * A delete's toast message, with the Undo tip after it the first time.
 * @param app - the mounted creator
 * @param message - what was deleted
 */
export function withUndoTip(app: App, message: string): string {
  const tip = undoTip(app);
  return tip === "" ? message : `${message}. ${tip}`;
}
