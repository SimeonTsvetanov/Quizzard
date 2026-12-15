// The creator's screens and how they live in the browser history. The shell's route stays `#/quiz`
// for all of them: a sub-screen is a history entry with the SAME address whose `history.state`
// carries the screen (ROUTE_KEY) and how many of the creator's entries lie below it (SUB_KEY, read
// by the shell's router so its "Back to Home" leaves the tool in one step). The browser's and
// Android's Back button therefore walk editor → round → quiz → library → Home, a reload stays on
// the screen it was on, and the shell never remounts the tool for a move inside it (it would for a
// changed `?query`). The shell's own mark in `history.state` is passed on untouched.

/** One screen of the creator. Ids only: the data is read from storage when the screen is shown. */
export type Route =
  | { readonly screen: "library" }
  | { readonly screen: "quiz"; readonly quiz: string }
  | { readonly screen: "round"; readonly quiz: string; readonly round: string }
  | { readonly screen: "editor"; readonly quiz: string; readonly question: string }
  | { readonly screen: "preview"; readonly quiz: string; readonly question: string }
  /** `from` = the round or question Play starts at ("Play from here"); left out = where the game is. */
  | { readonly screen: "play"; readonly quiz: string; readonly from?: string }
  /** A sample quiz played without a copy in the library (screens/samples.ts); `quiz` = the sample's id. */
  | { readonly screen: "sample"; readonly quiz: string };

/** Where the creator keeps its screen in `history.state`. */
export const ROUTE_KEY = "quizzardQuiz";
/** How many of the tool's own history entries lie below this one (the shell's router reads it: app/src/router/history.ts). */
export const SUB_KEY = "quizzardSub";

/** The launch parameter (`#/quiz?audience=1`) with which a playing quiz opens its audience window. */
export const AUDIENCE_PARAM = "audience";

/**
 * The launch parameter (`#/quiz?shared=1`) with which the service worker opens the creator after another
 * app shared a text with Quizmage (scripts/share-target.ts keeps the text for it).
 */
export const SHARED_PARAM = "shared";

/**
 * The launch parameter (`#/quiz?topic=Movies`) of a topic idea on Home: the creator opens "Make a quiz with AI" with
 * Topic filled in (screens/ai-door.ts `openWithTopic`).
 */
export const TOPIC_PARAM = "topic";

/** The first screen. */
export const LIBRARY: Route = { screen: "library" };

function field(value: unknown, name: string): string | undefined {
  const found: unknown = typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
  return typeof found === "string" && found !== "" ? found : undefined;
}

/**
 * Reads the screen from a `history.state` value; anything else (the tool's first entry, a state
 * some other code wrote) is the library.
 * @param state - `history.state` as found
 */
export function readRoute(state: unknown): Route {
  const saved: unknown = typeof state === "object" && state !== null ? Reflect.get(state, ROUTE_KEY) : undefined;
  const screen = field(saved, "screen");
  const quiz = field(saved, "quiz");
  const round = field(saved, "round");
  const question = field(saved, "question");
  if (quiz === undefined) return LIBRARY;
  if (screen === "quiz" || screen === "sample") return { screen, quiz };
  if (screen === "play") {
    const from = field(saved, "from");
    return from === undefined ? { screen, quiz } : { screen, quiz, from };
  }
  if (screen === "round" && round !== undefined) return { screen, quiz, round };
  if ((screen === "editor" || screen === "preview") && question !== undefined) return { screen, quiz, question };
  return LIBRARY;
}

/**
 * Reads how many of the tool's entries lie below the current one.
 * @param state - `history.state` as found
 */
export function readDepth(state: unknown): number {
  const depth: unknown = typeof state === "object" && state !== null ? Reflect.get(state, SUB_KEY) : undefined;
  return typeof depth === "number" && Number.isInteger(depth) && depth > 0 ? depth : 0;
}

/**
 * The shell's key of a layer's entry (its menu, a sheet, an alert: app/src/router/history.ts). A screen's entry never
 * carries it: one that did would be taken for a closed layer's and stepped over, skipping the screen.
 */
export const SHELL_LAYER_KEY = "quizzardLayer";

/**
 * Marks an entry of the "New quiz" window (screens/new-quiz-window.ts) with the depth of the library under it. Only the
 * open window gives such an entry a meaning: after a reload it is stepped over, and a screen's entry never carries it.
 */
export const WINDOW_KEY = "quizzardWindow";

/**
 * Reads the depth of the library under a "New quiz" window's entry; `null` for any other entry.
 * @param state - `history.state` as found
 */
export function readWindowBase(state: unknown): number | null {
  const base: unknown = typeof state === "object" && state !== null ? Reflect.get(state, WINDOW_KEY) : undefined;
  return typeof base === "number" && Number.isInteger(base) && base >= 0 ? base : null;
}

/** A state without the keys a screen's entry never carries. */
function withoutMarks(state: object, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(state).filter(([key]) => !keys.includes(key)));
}

/**
 * The `history.state` of a screen: whatever the entry held (the shell's mark) plus the screen and its depth — never the
 * depth of a shell layer, also when a layer's entry is on show while the screen is written (code review 2026-12-11), and
 * never what the entry left kept for itself (a search: entry-keep.ts `ENTRY_ONLY_KEYS`).
 * @param current - `history.state` of the entry the move starts from
 * @param route - the screen
 * @param depth - how many of the tool's entries lie below it
 * @param entryOnly - the keys an entry keeps for itself only
 */
export function entryState(current: unknown, route: Route, depth: number, entryOnly: readonly string[] = []): Record<string, unknown> {
  const kept = typeof current === "object" && current !== null ? current : {};
  return { ...withoutMarks(kept, [SHELL_LAYER_KEY, WINDOW_KEY, ...entryOnly]), [ROUTE_KEY]: route, [SUB_KEY]: depth };
}

/**
 * The `history.state` of an entry whose screen is shown in place (a replace): everything the entry held, a shell layer's
 * depth too, with the screen changed. A layer's entry stays the layer's: without its depth the shell could not step back
 * over it when the layer closes, and its address (`#settings`) would stay the screen's (UX audit 2026-12-12, Clear data).
 * @param current - `history.state` of the entry on show
 * @param route - the screen shown in it now
 */
export function replacedState(current: unknown, route: Route): Record<string, unknown> {
  const kept = typeof current === "object" && current !== null ? current : {};
  return { ...withoutMarks(kept, [WINDOW_KEY]), [ROUTE_KEY]: route, [SUB_KEY]: readDepth(current) };
}

/**
 * Tells whether a move through history only opened or closed a shell layer over the same screen: one of the two entries is
 * a layer's and both lie at the same depth of the tool. A layer's entry copies the screen below it, so the screen on show
 * stays — also when it was replaced while the layer was open, and the entry reached still names the old one.
 * @param left - `history.state` of the entry left
 * @param reached - `history.state` of the entry reached
 */
export function isLayerMove(left: unknown, reached: unknown): boolean {
  const isLayer = (state: unknown): boolean => typeof state === "object" && state !== null && Reflect.has(state, SHELL_LAYER_KEY);
  return (isLayer(left) || isLayer(reached)) && readDepth(left) === readDepth(reached);
}

/** The screen's moves through the history. */
export interface Navigator {
  /** The screen of the current history entry. */
  route(): Route;
  /** How many of the tool's entries lie below the current one. */
  depth(): number;
  /**
   * Opens a screen on a new history entry (Back returns here).
   * @param mark - more for its `history.state` (a "New quiz" window's {@link WINDOW_KEY})
   */
  push(route: Route, mark?: Readonly<Record<string, unknown>>): void;
  /** Shows another screen in the current entry (Back skips the one replaced). */
  replace(route: Route): void;
  /** Back through the history — one entry (the browser's Back button) or several at once. */
  back(steps?: number): void;
  /** Names the entry on show ({@link shownEntryKey}): a write meant for one entry checks it is still that one. */
  entry(): string;
}

/** What {@link createNavigator} needs from the browser; tests pass their own. */
export interface NavigatorOptions {
  /** The hash the shell gives the tool (`#/quiz`): a traversal to another address is the shell's business. */
  readonly hash: string;
  readonly signal: AbortSignal;
  /**
   * Called after a Back/Forward that stays in the tool; not after `push` and `replace`. `isHistory` = it reached an entry
   * the history held (Back, Forward), not a new one that a link or a typed address added (its `popstate` has no state).
   */
  readonly onTraverse: (route: Route, isHistory: boolean) => void;
  /** The keys an entry keeps for itself only: a new entry never copies them (entry-keep.ts `ENTRY_ONLY_KEYS`). */
  readonly entryOnly?: readonly string[];
}

/**
 * Binds the creator's screens to the browser history.
 * @param options - the tool's hash, the mount's abort signal and the traversal listener
 */
export function createNavigator({ hash, signal, onTraverse, entryOnly = [] }: NavigatorOptions): Navigator {
  /** `history.state` of the entry whose screen is on show. */
  let shown: unknown = history.state;
  // A traversal that stays in the tool shows the entry's screen. It is looked at one task later:
  // when the traversal left the tool, the shell has unmounted it by then (the signal has ended) —
  // also in an engine that fires `popstate` before the address is the new entry's, where the tool
  // would otherwise take Home's entry for its own library and draw it over Home.
  window.addEventListener("popstate", (event) => {
    const isHistory = event.state !== null;
    setTimeout(() => {
      if (signal.aborted || location.hash.split("?")[0] !== hash) return;
      // The same screen at the same depth: the shell's menu or a sheet closed by Back (its entry copies this one's
      // state, app/src/router/layers.ts). Drawing it again would lose the scroll, the focus and a game on the stage.
      const reached: unknown = history.state;
      if (entryKey(reached) === entryKey(shown)) return;
      if (isLayerMove(shown, reached)) {
        // The screen was replaced while a layer was open (Clear data in Settings): the entry under it learns the new one.
        history.replaceState(replacedState(reached, readRoute(shown)), "", location.href);
        shown = history.state;
        return;
      }
      shown = reached;
      onTraverse(readRoute(reached), isHistory);
    }, 0);
  }, { signal });
  const write = (state: Record<string, unknown>, isNew: boolean): void => {
    if (isNew) history.pushState(state, "", location.href);
    else history.replaceState(state, "", location.href);
    shown = history.state;
  };
  return {
    route: () => readRoute(history.state),
    depth: () => readDepth(history.state),
    push(route, mark = {}) { write({ ...entryState(history.state, route, readDepth(history.state) + 1, entryOnly), ...mark }, true); },
    replace(route) { write(replacedState(history.state, route), false); },
    back(steps = 1) { history.go(-steps); },
    entry: shownEntryKey,
  };
}

/**
 * Names the tool's screen of a history entry — the screen and its depth — so two entries of the tool's own always differ
 * (each push is one deeper) and an entry that only copies another (a shell layer over it) does not.
 * @param state - `history.state` as found
 */
export function entryKey(state: unknown): string {
  return JSON.stringify([readRoute(state), readDepth(state)]);
}

/** Names the entry on show with the address it belongs to: Home's entry, which has no screen, would read as the library's. */
export function shownEntryKey(): string {
  return `${location.hash.split("?")[0] ?? ""} ${entryKey(history.state)}`;
}
