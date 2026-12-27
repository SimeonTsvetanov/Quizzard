// Reordering the cards of a list — rounds and questions alike: the handle on a card starts a drag
// (dom/drag.ts, loaded while the list is on show so the first press already finds it) and its ↑ and ↓
// move the card one place, like the "Move up" and "Move down" buttons next to it. ← and → are the card's
// toolbar's: they go to the next button (dom/toolbar.ts).
import type { DragOptions } from "../dom/drag.ts";

/** What a sortable list needs. */
export interface SortOptions {
  /** The list: its element children are the cards. */
  readonly list: HTMLElement;
  /** The attribute that carries a card's id, e.g. `data-question`. */
  readonly attribute: string;
  /**
   * `true` = a mouse drags a card by its whole row (`[data-grab]`) as well: a press that moves is a drag, one that does
   * not is the click it always was. A finger has the handle: on the row it scrolls.
   */
  readonly isGrabbed?: boolean;
  /** Moves the card with this id to an index (after a drop, or one place by an arrow key). */
  readonly onMove: (id: string, to: number) => void;
}

/** A press on a row becomes a drag once the mouse has moved this far. */
const GRAB_PX = 6;

/** The keys on a handle: one place towards the start or the end. */
const ARROWS: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1 };

let dragModule: Promise<{ startDrag(options: DragOptions): void }> | null = null;

/** Loads the drag code once; the first list with handles asks for it as soon as it is drawn. */
function loadDrag(): Promise<{ startDrag(options: DragOptions): void }> {
  dragModule ??= import("../dom/drag.ts");
  return dragModule;
}

/**
 * Makes the cards of a list sortable by their `[data-drag]` handles.
 * @param options - the list, the id attribute and how a move is made
 */
export function makeSortable({ list, attribute, onMove, isGrabbed = false }: SortOptions): void {
  void loadDrag().catch(() => undefined); // offline before it was ever cached: the buttons still move cards
  const cardOf = (target: EventTarget | null): { handle: HTMLElement; item: HTMLElement; id: string } | undefined => {
    const handle = target instanceof Element ? target.closest<HTMLElement>(isGrabbed ? "[data-drag], [data-grab]" : "[data-drag]") : null;
    const item = handle?.closest<HTMLElement>(`[${attribute}]`);
    // A list inside a card (the questions of a round in the outline) has handles of its own.
    if (item && handle?.closest("li, [data-round-card]") !== item) return undefined;
    if (list.hasAttribute("data-filtered")) return undefined; // a drag over hidden cards would land where nobody sees
    const id = item?.getAttribute(attribute);
    return handle && item && id != null && item.parentElement === list ? { handle, item, id } : undefined;
  };
  /** A mouse press on a whole row: once it has moved, the row is dragged, and the click that ends a drag selects nothing. */
  const grab = (card: { handle: HTMLElement; item: HTMLElement; id: string }, press: PointerEvent): void => {
    const watch = new AbortController();
    const { signal } = watch;
    window.addEventListener("pointerup", () => { watch.abort(); }, { signal });
    window.addEventListener("pointermove", (event) => {
      if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < GRAB_PX) return;
      watch.abort();
      const stop = (click: Event): void => { click.preventDefault(); click.stopPropagation(); };
      list.addEventListener("click", stop, { capture: true });
      window.addEventListener("pointerup", () => { setTimeout(() => { list.removeEventListener("click", stop, { capture: true }); }, 0); }, { once: true });
      void loadDrag().then((drag) => {
        if (card.item.isConnected) drag.startDrag({ event: press, handle: card.handle, item: card.item, list, attribute, onDrop: (_from, to) => { onMove(card.id, to); } });
      }).catch(() => undefined);
    }, { signal });
  };
  list.addEventListener("pointerdown", (event) => {
    const card = cardOf(event.target);
    if (!card || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (card.handle.hasAttribute("data-grab")) {
      if (event.pointerType === "mouse") grab(card, event);
      return;
    }
    event.preventDefault(); // no text selection, no scroll: the handle is for dragging
    let isDown = true;
    card.handle.addEventListener("pointerup", () => { isDown = false; }, { once: true });
    void loadDrag().then((drag) => {
      if (!isDown || !card.item.isConnected) return;
      drag.startDrag({ event, handle: card.handle, item: card.item, list, attribute, onDrop: (_from, to) => { onMove(card.id, to); } });
    }).catch(() => undefined);
  });
  list.addEventListener("keydown", (event) => {
    const card = cardOf(event.target);
    const by = ARROWS[event.key];
    if (!card || by === undefined || card.handle.hasAttribute("data-grab")) return;
    event.preventDefault();
    const to = [...list.children].indexOf(card.item) + by;
    if (to >= 0 && to < list.children.length) onMove(card.id, to);
  });
}
