// Moving an answer to another place of its round (Moni 2026-12-13: "hold one and it is a handle … and the numbers
// change by themselves"). The number at the start of a line is the handle, a real button: touch — hold it, then drag;
// mouse — drag at once; keyboard — Arrow Up / Down (WCAG 2.1.1); without dragging (WCAG 2.5.7) — tap a number to pick
// its line up, then another line's number to put it there. The whole question moves (text, mark, points), the numbers
// are 1…n again and the game is saved. Not while "Remove answers" is on: the numbers are disabled then (view.ts).
import { handleOf, moveLine, onTap, pick, placeOf, type Picking } from "./move-line.ts";
import type { Sheet } from "./state.ts";

/** How long a finger holds a number before its line lifts. */
const HOLD_MS = 350;
/** A finger that moves farther than this before the line lifts is not holding it (CSS px). */
const SLOP_PX = 8;
/** Within this distance of the list's top or bottom edge the list scrolls by itself (CSS px). */
const EDGE_PX = 48;
/** The fastest automatic scroll (CSS px per frame), reached at the very edge. */
const SCROLL_STEP_PX = 12;

/** One line on its way, from the press on its number to the release. */
interface Drag {
  readonly pointer: number;
  readonly isMouse: boolean;
  readonly row: HTMLElement;
  readonly rows: readonly HTMLElement[];
  readonly scroll: HTMLElement;
  readonly from: number;
  /** Where the press was, on screen and in the list's own coordinates (its scrolling added). */
  readonly downY: number;
  readonly startY: number;
  /** The middle of every line at the press, in the list's coordinates. */
  readonly middles: readonly number[];
  /** How far the other lines step aside: the lifted line's height and the gap under it. */
  readonly step: number;
  y: number;
  to: number;
  isLifted: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  frame: number;
}

/** What the handles of one mounted sheet are doing: a drag, or a line picked up by a tap (move-line.ts). */
interface Mover extends Picking {
  drag: Drag | null;
  /** A drag just ended: the click that follows its release is not a tap. */
  isAfterDrag: boolean;
}

/** Lays the lines out for where the pointer is: the lifted one under it, the others stepped aside. */
function follow(drag: Drag): void {
  const shift = drag.y + drag.scroll.scrollTop - drag.startY;
  const middle = (drag.middles[drag.from] ?? 0) + shift;
  drag.to = drag.middles.filter((value, at) => at !== drag.from && value < middle).length;
  drag.rows.forEach((row, at) => {
    let offset = 0;
    if (at === drag.from) offset = shift;
    else if (at > drag.from && at <= drag.to) offset = -drag.step;
    else if (at < drag.from && at >= drag.to) offset = drag.step;
    row.style.translate = offset === 0 ? "" : `0 ${String(offset)}px`;
  });
}

/**
 * Every frame while a line is lifted: near an edge the list scrolls by itself, faster closer to it. A line a redraw took
 * away ends it: nothing else would stop the frames.
 */
function tick(mover: Mover, drag: Drag): void {
  if (!drag.row.isConnected) {
    dropStale(mover);
    return;
  }
  const box = drag.scroll.getBoundingClientRect();
  const nearTop = Math.max(0, box.top + EDGE_PX - drag.y);
  const nearBottom = Math.max(0, drag.y - box.bottom + EDGE_PX);
  drag.scroll.scrollTop += (Math.min(nearBottom, EDGE_PX) - Math.min(nearTop, EDGE_PX)) / EDGE_PX * SCROLL_STEP_PX;
  follow(drag);
  drag.frame = requestAnimationFrame(() => { tick(mover, drag); });
}

function lift(mover: Mover, drag: Drag): void {
  if (!drag.row.isConnected) {
    dropStale(mover); // redrawn while the finger was holding: no buzz for a line that is gone
    return;
  }
  drag.isLifted = true;
  pick(mover, null);
  drag.row.setAttribute("data-lifted", "");
  drag.row.parentElement?.setAttribute("data-moving", ""); // the other lines glide aside (move.css)
  if ("vibrate" in navigator) navigator.vibrate(10);
  tick(mover, drag);
}

/** Ends a drag: everything snaps back in place without gliding; the line moves when it was dropped somewhere else. */
function endDrag(mover: Mover, isDrop: boolean): void {
  const { drag } = mover;
  if (drag === null) return;
  mover.drag = null;
  mover.isAfterDrag = drag.isLifted;
  clearTimeout(drag.timer);
  cancelAnimationFrame(drag.frame);
  drag.row.parentElement?.removeAttribute("data-moving");
  drag.row.removeAttribute("data-lifted");
  for (const row of drag.rows) row.style.translate = "";
  // A redrawn list is another one (a language, Undo): the model's round may be another too, so nothing moves.
  if (isDrop && drag.isLifted && drag.row.isConnected) moveLine(mover.sheet, drag.row, drag.to);
}

/**
 * Ends a drag whose line is gone (a redraw, the unmount) without moving anything: its frames and its hold timer stop,
 * the next press can drag, and the next click is a tap again.
 */
function dropStale(mover: Mover): void {
  endDrag(mover, false);
  mover.isAfterDrag = false;
}

function onPointerDown(mover: Mover, event: PointerEvent): void {
  const handle = handleOf(event.target);
  const row = handle?.closest<HTMLElement>(".sheet-row");
  const scroll = row?.closest<HTMLElement>("[data-scroll]");
  mover.isAfterDrag = false;
  if (mover.drag?.row.isConnected === false) dropStale(mover); // its release never came: a redraw took its line
  if (!handle || !row || !scroll || handle.disabled || event.button !== 0 || mover.drag !== null) return;
  const rows = [...(row.parentElement?.children ?? [])].filter((line) => line instanceof HTMLElement);
  const middles = rows.map((line) => { const box = line.getBoundingClientRect(); return box.top + box.height / 2 + scroll.scrollTop; });
  const below = rows[placeOf(row) + 1]?.getBoundingClientRect().top;
  const box = row.getBoundingClientRect();
  const drag: Drag = {
    pointer: event.pointerId, isMouse: event.pointerType === "mouse", row, rows, scroll, from: placeOf(row),
    downY: event.clientY, startY: event.clientY + scroll.scrollTop, middles, step: (below ?? box.bottom) - box.top,
    y: event.clientY, to: placeOf(row), isLifted: false, timer: undefined, frame: 0,
  };
  mover.drag = drag;
  handle.setPointerCapture(event.pointerId);
  if (!drag.isMouse) drag.timer = setTimeout(() => { lift(mover, drag); }, HOLD_MS); // a mouse lifts it as soon as it moves
}

function onPointerMove(mover: Mover, event: PointerEvent): void {
  const { drag } = mover;
  if (drag?.pointer !== event.pointerId) return;
  drag.y = event.clientY;
  if (drag.isLifted) follow(drag);
  else if (Math.abs(drag.y - drag.downY) > SLOP_PX) {
    if (drag.isMouse) lift(mover, drag);
    else endDrag(mover, false); // the finger moved on before the hold: not a drag
  }
}

function onKey(mover: Mover, event: KeyboardEvent): void {
  const handle = handleOf(event.target);
  const row = handle?.closest<HTMLElement>(".sheet-row");
  if (event.key === "Escape") {
    endDrag(mover, false); // Esc puts a dragged line back, and a picked one down
    pick(mover, null);
  } else if (row && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault(); // the list does not scroll: the line does
    moveLine(mover.sheet, row, placeOf(row) + (event.key === "ArrowUp" ? -1 : 1));
  }
}

/**
 * Makes the numbers of the lines move them, until the unmount: by drag, by arrow keys and by tap then tap.
 * @param sheet - the mounted sheet; its lines are found in its host at each event
 */
export function wireMove(sheet: Sheet): void {
  const mover: Mover = { sheet, drag: null, picked: null, isAfterDrag: false };
  const { host, signal } = sheet;
  host.addEventListener("pointerdown", (event) => { onPointerDown(mover, event); }, { signal });
  host.addEventListener("pointermove", (event) => { onPointerMove(mover, event); }, { signal });
  host.addEventListener("pointerup", (event) => { if (event.pointerId === mover.drag?.pointer) endDrag(mover, true); }, { signal });
  // The dragging pointer only: another finger's cancel says nothing about this one. A capture lost without a release
  // (the browser took the pointer) ends it too; a capture lost with its line goes to the document (tick, dropStale).
  const cancel = (event: PointerEvent): void => { if (event.pointerId === mover.drag?.pointer) endDrag(mover, false); };
  host.addEventListener("pointercancel", cancel, { signal });
  host.addEventListener("lostpointercapture", cancel, { signal });
  signal.addEventListener("abort", () => { dropStale(mover); }, { once: true }); // the unmount in the middle of a drag
  host.addEventListener("keydown", (event) => { onKey(mover, event); }, { signal });
  host.addEventListener("click", (event) => {
    const handle = handleOf(event.target);
    if (event.target instanceof Element && event.target.closest("[data-remove-toggle]")) pick(mover, null);
    if (handle === null) return;
    if (mover.isAfterDrag) mover.isAfterDrag = false;
    else onTap(mover, handle);
  }, { signal });
  // A long press on a number would select its text, show the callout or open a menu (move.css stops the first two).
  host.addEventListener("contextmenu", (event) => { if (handleOf(event.target)) event.preventDefault(); }, { signal });
}
