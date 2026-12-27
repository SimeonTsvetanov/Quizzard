// The screen while an assistant works (agents PLAN AG-02): a tool's change is drawn at once — unless drawing would
// take something from the person. `App.draw` replaces the whole screen, so it is held back while
//   - a game is on (drawing Play restarts the player: never, the change is refused before it gets here),
//   - the person is in a text field of the creator (a new field would lose the cursor, a word being composed and,
//     on a phone, the keyboard),
//   - a window or sheet of the creator is open (they live in the creator's element and would be removed),
//   - a finger or the mouse is down (the button under it would be replaced before its click),
//   - a file picker is open, or a file is being read, cut, stored or made (the picker's field, the progress line and
//     the button that says "busy" are on the screen that would be replaced: dom/update-hold.ts, `aria-busy`).
// The workspace on a computer (screens/workspace/) is never replaced: it brings its parts up to date, waits by itself for a
// field that is written in, and its windows stay. There only a press and a file being worked on hold a drawing back.
// The change itself is in the quiz and saved meanwhile; the screen follows as soon as the field is left, the window
// closes, the press ends or the file is done. A screen somebody else drew in the meantime already shows it.
import type { App } from "../app/state.ts";
import { isWorking } from "../dom/update-hold.ts";

/** After the last key in a field, the person counts as typing for this long: the app does not change its screen. */
export const TYPING_MS = 3_000;

/** While a drawing waits, how often it is asked again whether it still must, in ms: a file that is done tells nobody. */
export const WAITING_CHECK_MS = 400;

/** Input types that hold no text being written: drawing them again costs a keyboard user their place, never words. */
const NOT_TEXT = ["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"];

/** The screen's keeper of one mounted creator. */
export interface ScreenKeeper {
  /** Draws the screen again now, or as soon as that takes nothing from the person. */
  redraw(): void;
  /** A game is on the stage: nothing is drawn and nothing of its quiz is changed. */
  isPlaying(): boolean;
  /** Whether the app may show another screen now: no game, no open window, nobody typing. */
  canMove(): boolean;
  /** The person's cursor is in a text field of the creator. */
  isInField(): boolean;
  /** A drawing is waiting for the person to leave a field or close a window. */
  readonly isWaiting: boolean;
  /** Tells when a drawing starts or stops waiting; returns the way to stop listening. */
  onWaiting(listener: () => void): () => void;
}

/** What the keeper needs beside the creator. */
export interface KeeperOptions {
  /** Ends the keeper's listeners. */
  readonly signal: AbortSignal;
  /** Elements in the creator's element that are no screen and no window: the line about a quiz made while the app was closed. */
  readonly isOwn: (element: Element) => boolean;
  /** A window of the creator that is no reason to wait: the assistant's own sheet, which `canMove` may close. */
  readonly ownWindow: () => { readonly element: Element | null; close(): void };
  /** The clock in ms; the browser's when left out. */
  readonly now?: () => number;
}

/** Whether an element is a field a person writes in. */
export function isTextField(element: Element | null): boolean {
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  if (element instanceof HTMLInputElement) return !NOT_TEXT.includes(element.type);
  return element instanceof HTMLElement && element.contentEditable === "true";
}

/** What the person is doing in the creator right now, as far as a drawing cares. */
interface Person {
  /** A finger or the mouse is down. */
  isPressed(): boolean;
  /** The focus is in a text field of the creator. */
  isInField(): boolean;
  /** In a field, and a key was pressed a moment ago (or a word is being composed). */
  isTyping(): boolean;
}

/**
 * Watches the person's presses and typing in the creator.
 * @param app - the mounted creator
 * @param options - the signal that ends the watching, the clock
 * @param settled - told one task after a field was left, a window closed or a press ended
 */
function watchPerson(app: App, options: KeeperOptions, settled: () => void): Person {
  const { signal } = options;
  const now = options.now ?? ((): number => performance.now());
  let isPressed = false;
  let isComposing = false;
  let lastKey = Number.NEGATIVE_INFINITY;
  // One task later: a click that ends a press, or the focus landing in the next field, comes first.
  const soon = (): void => { setTimeout(settled, 0); };
  // The quiz's name is written in the shell's header (screens/workspace/bar.ts).
  const { headerActions, headerTitle } = app.context.slots;
  const places = [app.host, headerActions, ...(headerTitle ? [headerTitle] : [])];
  const isInField = (): boolean => places.some((place) => place.contains(document.activeElement)) && isTextField(document.activeElement);
  // A screen put in the place of the one with the field: not every browser tells the field that it lost the focus.
  const drawn = new MutationObserver(soon);
  drawn.observe(app.host, { childList: true });
  signal.addEventListener("abort", () => { drawn.disconnect(); });
  app.host.addEventListener("close", soon, { signal, capture: true });
  for (const place of places) {
    place.addEventListener("focusout", soon, { signal });
    place.addEventListener("input", () => { lastKey = now(); }, { signal, capture: true });
    place.addEventListener("compositionstart", () => { isComposing = true; }, { signal, capture: true });
    place.addEventListener("compositionend", () => { isComposing = false; }, { signal, capture: true });
  }
  window.addEventListener("pointerdown", () => { isPressed = true; }, { signal, capture: true });
  for (const name of ["pointerup", "pointercancel"]) window.addEventListener(name, () => { isPressed = false; soon(); }, { signal, capture: true });
  return { isPressed: () => isPressed, isInField, isTyping: () => isInField() && (isComposing || now() - lastKey < TYPING_MS) };
}

/** Draws the screen, keeping the place of a keyboard user whose button has a name the new screen has too. */
function draw(app: App): void {
  if (app.view.workspace !== null) {
    app.draw();
    return;
  }
  const active = document.activeElement;
  const place = active instanceof HTMLElement && app.host.contains(active) ? active.closest("[data-focus]")?.getAttribute("data-focus") : undefined;
  app.draw(typeof place === "string" ? `[data-focus="${CSS.escape(place)}"]` : undefined);
}

/**
 * Makes the keeper of a mounted creator's screen.
 * @param app - the mounted creator
 * @param options - its signal, what is the assistant's own in the creator's element, the clock
 */
export function createScreenKeeper(app: App, options: KeeperOptions): ScreenKeeper {
  const { signal } = options;
  const listeners = new Set<() => void>();
  /** The screen that was on show when a drawing had to wait; `undefined` = nothing waits. */
  let waitingFor: Element | null | undefined;
  const isPlaying = (): boolean => app.route.screen === "play" || app.route.screen === "sample";
  const screenOnShow = (): Element | null => [...app.host.children].find((child) => !(child instanceof HTMLDialogElement) && !options.isOwn(child)) ?? null;
  let checking: ReturnType<typeof setInterval> | undefined;
  const setWaiting = (next: Element | null | undefined): void => {
    const was = waitingFor !== undefined;
    waitingFor = next;
    if (was === (next !== undefined)) return;
    clearInterval(checking);
    if (!was) checking = setInterval(settle, WAITING_CHECK_MS);
    for (const listener of [...listeners]) listener();
  };
  /** Draws what waited, if it still has to be drawn and now can be. */
  const settle = (): void => {
    if (waitingFor === undefined || signal.aborted) return;
    // A game started, or somebody drew the screen meanwhile (a move, an Undo): it shows the quiz as it is.
    if (isPlaying() || screenOnShow() !== waitingFor) setWaiting(undefined);
    else if (!mustWait()) {
      setWaiting(undefined);
      draw(app);
    }
  };
  const person = watchPerson(app, options, settle);
  const isBusy = (): boolean => person.isPressed() || isWorking() || app.host.querySelector('[aria-busy="true"]') !== null;
  const mustWait = (): boolean => isBusy() || (app.view.workspace === null && (person.isInField() || app.host.querySelector("dialog[open]") !== null));
  signal.addEventListener("abort", () => {
    clearInterval(checking);
    listeners.clear();
  });
  return {
    redraw() {
      if (signal.aborted || isPlaying()) return;
      if (mustWait()) setWaiting(screenOnShow());
      else {
        setWaiting(undefined);
        draw(app);
      }
    },
    isPlaying,
    canMove() {
      if (signal.aborted || isPlaying() || person.isTyping()) return false;
      const own = options.ownWindow();
      if ([...document.querySelectorAll("dialog[open]")].some((dialog) => dialog !== own.element)) return false;
      own.close();
      return true;
    },
    isInField: () => person.isInField(),
    get isWaiting() {
      return waitingFor !== undefined;
    },
    onWaiting(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
