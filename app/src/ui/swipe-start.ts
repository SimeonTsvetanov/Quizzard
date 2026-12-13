// Where a touch may start for the menu swipe (DECISIONS 2026-12-13) — pure, so every rule is unit-tested
// (swipe-start.test.ts). ui/menu-swipe.ts reads these facts for the touch's target and each of its ancestors; a
// sideways move that starts on something that handles it itself never opens or closes the menu.

/**
 * The attribute a mini-app puts on an element whose sideways moves are its own (a carousel, a drawing pad), when none
 * of the generic rules ({@link ownsSidewaysMove}) can tell.
 */
export const SWIPE_OWN_ATTRIBUTE = "data-swipe-own";

/** What the swipe reads of one element on the way up from the touch's target. */
export interface StartElement {
  /** The lower-case tag name (`localName`). */
  readonly tag: string;
  /** The `role` attribute, or null. */
  readonly role: string | null;
  /** `isContentEditable`: the element or an ancestor is `contenteditable`. */
  readonly isEditable: boolean;
  /** `draggable="true"` is set on it (not the default draggability of links and pictures). */
  readonly isDraggable: boolean;
  /** It carries {@link SWIPE_OWN_ATTRIBUTE}. */
  readonly hasOptOut: boolean;
  /** Its computed `touch-action`. */
  readonly touchAction: string;
  /** Its computed `overflow-x`. */
  readonly overflowX: string;
  /** Its content is wider than its box (`scrollWidth > clientWidth`). */
  readonly isWiderThanBox: boolean;
}

/** Text fields and other controls a finger drags inside: the caret, a selection, a range's thumb. */
const FIELD_TAGS: ReadonlySet<string> = new Set(["input", "textarea", "select"]);

/** `touch-action` values that leave every move to the browser; any other value means the element handles some itself. */
const FREE_TOUCH_ACTIONS: ReadonlySet<string> = new Set(["auto", "manipulation"]);

/**
 * Returns whether a sideways move that starts on this element belongs to it (or to what it is part of).
 * @param element - the facts of the touch's target or one of its ancestors
 * @returns true inside a sideways scroller, a text field, `select`, a range or `[role=slider]`, editable content, an
 * element with a `touch-action` other than `auto`/`manipulation`, a `draggable="true"` element or one under
 * {@link SWIPE_OWN_ATTRIBUTE}
 */
export function ownsSidewaysMove(element: StartElement): boolean {
  if (FIELD_TAGS.has(element.tag) || element.role === "slider" || element.isEditable) return true;
  if (element.isDraggable || element.hasOptOut) return true;
  if (!FREE_TOUCH_ACTIONS.has(element.touchAction)) return true;
  return element.isWiderThanBox && (element.overflowX === "auto" || element.overflowX === "scroll");
}

/**
 * Returns whether a touch that starts at the first element of a chain belongs to something else than the menu swipe.
 * @param chain - the touch's target first, then its ancestors up to the root
 */
export function startOwnsSidewaysMove(chain: Iterable<StartElement>): boolean {
  for (const element of chain) if (ownsSidewaysMove(element)) return true;
  return false;
}
