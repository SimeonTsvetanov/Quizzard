// The menu's swipe (Moni 2026-12-11, widened to the tools 2026-12-13, DECISIONS): a sideways flick of one finger opens
// the side sheet (to the left) or closes it (to the right) wherever the header's menu button is on show — Home and every
// tool, not over a played quiz — on phones only, never over another dialog and never from something that moves
// sideways itself (swipe-start.ts). Loaded apart, only on a touch phone (menu-swipe-loader.ts), so Home's first load
// does not grow; until then the menu button does the same.
import { isOnShow } from "./dom.ts";
import { MENU_DROPDOWN, menuSwipeAction, recogniseSwipe, type SwipeGesture, type SwipeSample } from "./swipe.ts";
import { startOwnsSidewaysMove, SWIPE_OWN_ATTRIBUTE, type StartElement } from "./swipe-start.ts";

/** What the swipe works on. */
export interface MenuSwipeOptions {
  readonly menu: HTMLDialogElement;
  /** The header's menu button: the swipe acts only while it is on show (hidden under a screen marked `data-immersive`). */
  readonly menuButton: HTMLElement;
  /** Opens the menu the way its button does (main.ts showMenu). */
  readonly openMenu: () => void;
}

/** A gesture while its fingers are down. */
interface Tracking {
  readonly id: number;
  readonly pointerType: string;
  readonly isStartOwned: boolean;
  readonly samples: [SwipeSample, ...SwipeSample[]];
}

/**
 * Starts listening for the menu swipe on the whole page.
 * @remarks Touch Events, passive, no `preventDefault` and no `touch-action`: Chrome sends `pointercancel` as soon as
 * a touch starts to pan — sideways too, on a page that cannot scroll sideways (checked 2026-12-11) — so Pointer Events
 * would only see a swipe under `touch-action: pan-y`, which also stops a zoomed-in page from panning sideways. Touch
 * Events keep coming until the finger lifts and leave scrolling, zoom and the system's gestures to the browser; when
 * the system takes a touch (an edge Back gesture) it sends `touchcancel`, and the swipe does nothing. The pointer type
 * comes from the `pointerdown` that precedes every `touchstart`, so a pen does nothing.
 */
export function startMenuSwipe(options: MenuSwipeOptions): void {
  // "touch" until a pointerdown says otherwise: a mouse never sends touch events, and a browser that sends touchstart
  // before pointerdown still gets the first swipe.
  let pointerType = "touch";
  let tracking: Tracking | null = null;
  const finish = (isCancelled: boolean): void => {
    const done = tracking;
    tracking = null;
    if (done !== null) act(options, { ...done, isCancelled });
  };
  const listen = <K extends keyof DocumentEventMap>(type: K, handler: (event: DocumentEventMap[K]) => void): void => {
    document.addEventListener(type, handler, { passive: true, capture: true });
  };
  listen("pointerdown", (event) => { pointerType = event.pointerType; });
  listen("touchstart", (event) => {
    const touch = event.changedTouches[0];
    // One finger down is always a new gesture: a lift on an element that had left the page never reached the document,
    // and its stale gesture would swallow this one (audit 2026-12-11 G-04).
    if (touch !== undefined && event.touches.length === 1) tracking = { id: touch.identifier, pointerType, isStartOwned: startOwnsSidewaysMove(startChain(event.target)), samples: [toSample(touch, event)] };
    else if (tracking !== null) tracking.samples.push(sampleOf(event, tracking.id) ?? lastOf(tracking, event));
  });
  listen("touchmove", (event) => {
    if (tracking !== null) tracking.samples.push(sampleOf(event, tracking.id) ?? lastOf(tracking, event));
  });
  listen("touchend", (event) => {
    if (tracking === null) return;
    const lifted = [...event.changedTouches].find((touch) => touch.identifier === tracking?.id);
    tracking.samples.push(lifted === undefined ? lastOf(tracking, event) : toSample(lifted, event));
    if (event.touches.length === 0) finish(false);
  });
  listen("touchcancel", () => { finish(true); });
  // A page put in the back/forward cache mid-touch gets no lift: it comes back with nothing tracked.
  window.addEventListener("pagehide", () => { tracking = null; });
}

/** Opens or closes the menu for a finished gesture, where the swipe is allowed. */
function act(options: MenuSwipeOptions, gesture: SwipeGesture): void {
  const action = menuSwipeAction(recogniseSwipe(gesture), options.menu.open);
  if (action === null || !isSwipePlace(options)) return;
  if (action === "open") options.openMenu();
  else closeMenu(options);
}

/**
 * Closes the menu as Escape does: the focus goes back to where it was before it opened, and the menu's history entry is
 * stepped back over (router/layers.ts). A menu the swipe opened had nothing focused before it, so the focus goes to the
 * menu button instead of the page (audit 2026-12-11 F-20).
 */
function closeMenu({ menu, menuButton }: MenuSwipeOptions): void {
  menu.close();
  if (document.activeElement === null || document.activeElement === document.body) menuButton.focus({ preventScroll: true });
}

/** The menu button on show as a side sheet's, nothing but the menu open, the page not zoomed in, no text selected. */
function isSwipePlace({ menu, menuButton }: MenuSwipeOptions): boolean {
  if (!isOnShow(menuButton) || matchMedia(MENU_DROPDOWN).matches || isOtherModalOpen(menu)) return false;
  // Zoomed in, a sideways move pans the page; a selection's handles are dragged sideways too.
  const isZoomed = (window.visualViewport?.scale ?? 1) > 1.01;
  const isSelecting = (document.getSelection()?.toString() ?? "") !== "";
  return !isZoomed && !isSelecting;
}

/**
 * Whether a dialog other than the menu is open: a `<dialog open>`, or an element a mini-app made modal another way
 * (Radix in Scores renders `div[role=dialog]` and `div[role=alertdialog]`) while it is on show.
 */
function isOtherModalOpen(menu: HTMLDialogElement): boolean {
  const modals = document.querySelectorAll('dialog[open], [aria-modal="true"], [role="dialog"], [role="alertdialog"]');
  return [...modals].some((modal) => modal !== menu && !menu.contains(modal) && isOnShow(modal));
}

/** The touch's target and its ancestors, read one by one so the walk stops at the first that owns the move. */
function* startChain(target: EventTarget | null): Generator<StartElement> {
  const focused = document.activeElement;
  for (let element = target instanceof Element ? target : null; element !== null; element = element.parentElement) {
    const style = getComputedStyle(element);
    yield {
      tag: element.localName,
      inputType: element instanceof HTMLInputElement ? element.type.toLowerCase() : null,
      role: element.getAttribute("role"),
      isEditable: element instanceof HTMLElement && element.isContentEditable,
      hasFocus: focused !== null && element.contains(focused),
      isWritable: (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && !element.readOnly && !element.disabled,
      isDraggable: element.getAttribute("draggable") === "true",
      hasOptOut: element.hasAttribute(SWIPE_OWN_ATTRIBUTE),
      touchAction: style.touchAction,
      overflowX: style.overflowX,
      isWiderThanBox: element.scrollWidth > element.clientWidth,
    };
  }
}

/** The tracked finger's point in this event, if it is still down. */
function sampleOf(event: TouchEvent, id: number): SwipeSample | undefined {
  const touch = [...event.touches].find((candidate) => candidate.identifier === id);
  return touch === undefined ? undefined : toSample(touch, event);
}

/** The last known point again, with this event's time and finger count (the tracked finger did not move). */
function lastOf(tracking: Tracking, event: TouchEvent): SwipeSample {
  const last = tracking.samples.at(-1) ?? tracking.samples[0];
  return { ...last, time: event.timeStamp, fingers: fingersOf(event) };
}

function toSample(touch: Touch, event: TouchEvent): SwipeSample {
  return { x: touch.clientX, y: touch.clientY, time: event.timeStamp, fingers: fingersOf(event) };
}

/** Fingers on the screen in this event; on a lift the lifting fingers still count. */
function fingersOf(event: TouchEvent): number {
  return event.type === "touchend" ? event.touches.length + event.changedTouches.length : event.touches.length;
}
