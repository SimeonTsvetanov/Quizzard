// Puts a waiting new version in by itself at the first natural break (DECISIONS 2026-12-13, 2026-12-14; the rule:
// update-moment.ts) — a move between screens included (router/move-gate.ts) —, with a note until then that says what
// happens. The page is read and watched here; `applyWhenSafe` gets its browser parts injected for tests.
import { lastInputAt } from "./input-track.ts";
import { readPageSafety } from "./page-state.ts";
import { setMoveTaker, type MoveTaker } from "./router/move-gate.ts";
import { IDLE_EVENT, isReloading } from "./state.ts";
import { markAutoUpdate, readLastAutoUpdate } from "./storage/update-guard.ts";
import { type TabPresence, askOtherTabs } from "./tab-presence.ts";
import { HOME_QUIET_MS, decideUpdateMoment, type UpdateMoment, type UpdateMomentState } from "./update-moment.ts";

/** The page's part of the rule's state: the other tabs, the move and the start are known apart. */
export type PageMomentState = Omit<UpdateMomentState, "isOnlyTab" | "isMove" | "isWaitingFromStart">;

/** Reads the page into the rule's state. */
export function readUpdateMoment(): PageMomentState {
  const now = Date.now();
  return {
    ...readPageSafety(),
    isHome: !document.documentElement.hasAttribute("data-tool"),
    isHidden: document.visibilityState === "hidden",
    startedAt: Math.round(performance.timeOrigin),
    lastInputAt: lastInputAt(),
    lastAutoApplyAt: readLastAutoUpdate(now),
    now,
  };
}

/**
 * Calls `check` on every change that can make a moment safe: input (and the quiet time after it), a hidden or visible
 * page, the end of a busy task, a screen change, a dialog that closes, a field that loses focus.
 * @returns the function that stops watching
 */
export function watchPage(check: () => void): () => void {
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const later = (): void => { setTimeout(check); }; // after the event's own handlers (a dialog's close, focus moving on)
  const onInput = (): void => {
    clearTimeout(quiet);
    quiet = setTimeout(check, HOME_QUIET_MS);
  };
  const screen = new MutationObserver(later);
  screen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tool"] });
  const outlet = document.querySelector("[data-outlet]");
  if (outlet) screen.observe(outlet, { attributes: true, attributeFilter: ["aria-busy"] });
  const events: readonly [EventTarget, string, () => void][] = [
    [window, "pointerdown", onInput], [window, "keydown", onInput], [document, "visibilitychange", check],
    [document, IDLE_EVENT, later], [document, "close", later], [document, "focusout", later],
  ];
  for (const [target, name, listener] of events) target.addEventListener(name, listener, true);
  const touchedAt = lastInputAt();
  if (touchedAt !== null) quiet = setTimeout(check, Math.max(0, touchedAt + HOME_QUIET_MS - Date.now()));
  return () => {
    clearTimeout(quiet);
    screen.disconnect();
    for (const [target, name, listener] of events) target.removeEventListener(name, listener, true);
  };
}

/** The browser parts of {@link applyWhenSafe}. */
export interface MomentParts {
  readonly read: () => PageMomentState;
  readonly watch: (check: () => void) => () => void;
  /** Records the automatic update (the loop guard); false when it cannot be recorded. */
  readonly mark: () => boolean;
  /** Asks the app's other tabs whether one could be hurt (tab-presence.ts). */
  readonly askTabs: () => Promise<TabPresence>;
  /** Lets `taker` take the moves between screens; returns how to stop. */
  readonly takeMoves: (taker: MoveTaker) => () => void;
}

/** Whose new version an automatic update puts in: the waiting worker for every tab (skip waiting), or this tab only. */
export type ApplyScope = "all-tabs" | "this-tab";
/**
 * What the note says while a version waits: it goes in by itself in a moment (Home's quiet time, "soon") or when the
 * person leaves the screen ("by-itself"), or it needs the person's tap because another tab is open or it cannot go in
 * by itself.
 */
export type UpdateNote = "soon" | "by-itself" | "other-tabs" | "tap";
/** What put the version in: a move between screens (its target opens in the new version) or another break. */
export type ApplyCause = "move" | "moment";

/** What {@link applyWhenSafe} waits to do. */
export interface SafeApply {
  readonly apply: (cause: ApplyCause) => void;
  /** Shows the note, again whenever what it should say changes. */
  readonly offer: (note: UpdateNote) => void;
  /** "all-tabs" (skip waiting) asks the other tabs first; "this-tab" (a reload under a worker another tab activated) asks none. */
  readonly scope: ApplyScope;
  /** The version already waited when the page loaded. */
  readonly isWaitingFromStart: boolean;
  /**
   * A move the version took fell back to this page ({@link MOVE_FALLBACK_MS}): what `apply` asked for is given up, so
   * a late switch of worker goes through the safe-moment path instead of reloading at once.
   */
  readonly abandon: () => void;
}

/**
 * A move the new version took but that has not reloaded the page after this many ms (the waiting worker went away, say)
 * happens in this page after all: the person is never left on the old screen under the new address.
 */
export const MOVE_FALLBACK_MS = 5_000;

/**
 * Runs the held move if the page has not started reloading by {@link MOVE_FALLBACK_MS}; `abandon` first, so a late
 * switch of worker does not reload the page it now runs in without a safety check.
 */
function moveUnlessReloading(proceed: () => void, abandon: () => void): void {
  setTimeout(() => {
    if (isReloading()) return;
    abandon();
    proceed();
  }, MOVE_FALLBACK_MS);
}

const BROWSER_PARTS: MomentParts = { read: readUpdateMoment, watch: watchPage, mark: markAutoUpdate, askTabs: () => askOtherTabs(), takeMoves: setMoveTaker };

/** The note for a moment that did not apply; on Home the quiet time takes it in a moment, elsewhere the next break. */
function noteFor(moment: UpdateMoment, presence: TabPresence, isHome: boolean): UpdateNote {
  if (moment !== "wait" || presence === "unknown") return "tap"; // the loop guard, or a version that could not be recorded
  if (presence === "others") return "other-tabs";
  return isHome ? "soon" : "by-itself";
}

/** One wait's end: applies once, or shows the note whenever its words change. */
interface Settle {
  /** Acts on a moment; true when the version went in. */
  readonly settle: (moment: UpdateMoment, presence: TabPresence, cause: ApplyCause) => boolean;
  readonly isOver: () => boolean;
  /** Ends the wait and runs every stop added to `stops`. */
  readonly finish: () => void;
  readonly stops: (() => void)[];
}

/** Builds the end of one wait for {@link applyWhenSafe}. */
function createSettle({ apply, offer }: Pick<SafeApply, "apply" | "offer">, parts: MomentParts): Settle {
  let isOver = false;
  let offered: UpdateNote | null = null;
  const stops: (() => void)[] = [];
  const finish = (): void => {
    isOver = true;
    for (const stop of stops) stop();
  };
  const settle = (moment: UpdateMoment, presence: TabPresence, cause: ApplyCause): boolean => {
    if (isOver) return false;
    if (moment === "apply" && parts.mark()) {
      finish();
      apply(cause);
      return true;
    }
    const note = noteFor(moment === "apply" ? "note-only" : moment, presence, parts.read().isHome);
    if (note !== offered) {
      offered = note;
      offer(note);
    }
    if (moment !== "wait") finish();
    return false;
  };
  return { settle, isOver: () => isOver, finish, stops };
}

/**
 * Puts the new version in at the first natural break; until then `offer` shows the note (again when its words change).
 * @returns the function that stops waiting (a newer version or another path took over)
 */
export function applyWhenSafe(wait: SafeApply, parts: MomentParts = BROWSER_PARTS): () => void {
  const { scope, isWaitingFromStart } = wait;
  const { settle, isOver, finish, stops } = createSettle(wait, parts);
  let isAsking = false;
  let isCheckDue = false;
  /** A move that came while the tabs were asked: decided as a move when their answer comes (the newest one only). */
  let heldMove: (() => void) | null = null;
  const decide = (presence: TabPresence, isMove: boolean): UpdateMoment =>
    decideUpdateMoment({ ...parts.read(), isOnlyTab: presence === "alone", isMove, isWaitingFromStart });
  /** Puts the version in on a move, or lets the move happen in this page. */
  const decideMove = (proceed: () => void, presence: TabPresence): void => {
    if (settle(decide(presence, true), presence, "move")) moveUnlessReloading(proceed, wait.abandon);
    else proceed();
  };
  /**
   * Asks the other tabs (one ask at a time), then runs `then` — or, when a move came meanwhile, decides that move with
   * the answer instead (a tap that moves the focus starts a check just before its own move). A check that came meanwhile
   * runs after it.
   */
  const ask = (then: (presence: TabPresence) => void): void => {
    isAsking = true;
    void parts.askTabs().then((presence) => {
      isAsking = false;
      const move = heldMove;
      heldMove = null;
      if (move === null) then(presence);
      else decideMove(move, presence);
      if (isCheckDue && !isOver()) {
        isCheckDue = false;
        check();
      }
    });
  };
  const check = (): void => {
    isCheckDue = isAsking; // one ask at a time: a check during an ask runs after it
    if (isOver() || isAsking) return;
    const moment = decide("alone", false);
    // The tabs are asked even when this tab must wait: their answer decides what the note says.
    if (moment === "note-only" || scope === "this-tab") settle(moment, "alone", "moment");
    else ask((presence) => { settle(decide(presence, false), presence, "moment"); });
  };
  const takeMove: MoveTaker = (proceed) => {
    if (isOver() || decide("alone", true) !== "apply") return false;
    if (scope === "this-tab") {
      decideMove(proceed, "alone");
      return true;
    }
    // Held while the tabs answer (a live tab answers within a few ms; alone, the reload follows the wait): the running
    // ask's answer serves this move too.
    heldMove = proceed;
    if (!isAsking) ask(() => undefined);
    return true;
  };
  stops.push(parts.watch(check), parts.takeMoves(takeMove));
  check();
  return finish;
}
