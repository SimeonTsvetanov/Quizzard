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
  /** An `input`'s lower-case `type` ("text", "range", …); null for any other element. */
  readonly inputType: string | null;
  /** The `role` attribute, or null. */
  readonly role: string | null;
  /** `isContentEditable`: the element or an ancestor is `contenteditable`. */
  readonly isEditable: boolean;
  /** It is the focused element (`document.activeElement`) or contains it. */
  readonly hasFocus: boolean;
  /** An `input` or `textarea` that takes typing: neither `readOnly` nor `disabled`; false for any other element. */
  readonly isWritable: boolean;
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

/** `input` kinds that hold a line of text: a caret and a selection are dragged inside them. */
const TEXT_INPUT_TYPES: ReadonlySet<string> = new Set(["text", "search", "email", "url", "tel", "password", "number"]);

/** `touch-action` values that leave every move to the browser; any other value means the element handles some itself. */
const FREE_TOUCH_ACTIONS: ReadonlySet<string> = new Set(["auto", "manipulation"]);

/** Whether the element is a text field: a `textarea` or a one-line text `input`. */
function isTextField({ tag, inputType }: StartElement): boolean {
  return tag === "textarea" || (tag === "input" && inputType !== null && TEXT_INPUT_TYPES.has(inputType));
}

/**
 * Whether a finger drags something inside this control: a range's thumb or a slider always; a text field's caret or
 * selection only while it is being edited (focused and writable); a one-line field's text whenever it is longer than
 * the box — Chromium pans it under a finger even unfocused, and its computed `overflow-x` is `clip`, so the scroller
 * rule does not see it (checked 2026-12-13); editable content only while it holds the focus.
 */
function isDraggedInside(element: StartElement): boolean {
  if (element.inputType === "range" || element.role === "slider") return true;
  if (isTextField(element)) return (element.hasFocus && element.isWritable) || (element.tag === "input" && element.isWiderThanBox);
  return element.isEditable && element.hasFocus;
}

/**
 * Returns whether a sideways move that starts on this element belongs to it (or to what it is part of).
 * @param element - the facts of the touch's target or one of its ancestors
 * @returns true inside a sideways scroller, a range or `[role=slider]`, a text field being edited or one whose line is
 * longer than its box, focused editable content, an element with a `touch-action` other than `auto`/`manipulation`, a
 * `draggable="true"` element or one under {@link SWIPE_OWN_ATTRIBUTE}. A field that is not being edited (an Answer
 * sheet line that only opens its panel, a names box without the caret) and `select` leave the move to the swipe: a
 * flick over them does nothing of its own, and the swipe never focuses them.
 */
export function ownsSidewaysMove(element: StartElement): boolean {
  if (isDraggedInside(element) || element.isDraggable || element.hasOptOut) return true;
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
