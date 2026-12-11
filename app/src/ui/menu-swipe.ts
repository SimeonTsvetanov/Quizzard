// The menu's swipe on Home (Moni 2026-12-11, DECISIONS): a sideways flick of one finger opens the side sheet (to the
// left) or closes it (to the right). Home only, phones only, never over another dialog. Loaded apart, only on a touch
// phone (menu-swipe-loader.ts), so Home's first load does not grow; until then, and everywhere else, the menu button
// does the same.
import { MENU_DROPDOWN, menuSwipeAction, recogniseSwipe, type SwipeGesture, type SwipeSample } from "./swipe.ts";

/** What the swipe works on. */
export interface MenuSwipeOptions {
  readonly menu: HTMLDialogElement;
  /** The Home view: hidden while a tool is open. */
  readonly homeView: HTMLElement;
  /** Opens the menu the way its button does (main.ts showMenu). */
  readonly openMenu: () => void;
}

/** A gesture while its fingers are down. */
interface Tracking {
  readonly id: number;
  readonly pointerType: string;
  readonly startsInScroller: boolean;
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
    if (touch !== undefined && event.touches.length === 1) tracking = { id: touch.identifier, pointerType, startsInScroller: isInSidewaysScroller(event.target), samples: [toSample(touch, event)] };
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
function act({ menu, homeView, openMenu }: MenuSwipeOptions, gesture: SwipeGesture): void {
  const action = menuSwipeAction(recogniseSwipe(gesture), menu.open);
  if (action === null || !isSwipePlace(menu, homeView)) return;
  if (action === "open") openMenu();
  else closeMenu(menu);
}

/**
 * Closes the menu as Escape does: the focus goes back to where it was before it opened. A menu the swipe opened had
 * nothing focused before it, so the focus goes to the menu button instead of the page (audit 2026-12-11 F-20).
 */
function closeMenu(menu: HTMLDialogElement): void {
  menu.close();
  if (document.activeElement === null || document.activeElement === document.body) {
    document.querySelector<HTMLElement>("[data-menu-open]")?.focus({ preventScroll: true });
  }
}

/** Home on a phone, nothing but the menu open, the page not zoomed in and no text being selected. */
function isSwipePlace(menu: HTMLDialogElement, homeView: HTMLElement): boolean {
  if (homeView.hidden || matchMedia(MENU_DROPDOWN).matches) return false;
  const otherDialog = [...document.querySelectorAll("dialog[open]")].some((dialog) => dialog !== menu);
  // Zoomed in, a sideways move pans the page; a selection's handles are dragged sideways too.
  const isZoomed = (window.visualViewport?.scale ?? 1) > 1.01;
  const isSelecting = (document.getSelection()?.toString() ?? "") !== "";
  return !otherDialog && !isZoomed && !isSelecting;
}

/** Whether the touch began inside an element that scrolls sideways (it owns sideways moves). */
function isInSidewaysScroller(target: EventTarget | null): boolean {
  for (let element = target instanceof Element ? target : null; element !== null; element = element.parentElement) {
    if (element.scrollWidth <= element.clientWidth) continue;
    const { overflowX } = getComputedStyle(element);
    if (overflowX === "auto" || overflowX === "scroll") return true;
  }
  return false;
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
