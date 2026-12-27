// Which control has the focus, as a selector that finds the same control again after its pane was drawn anew.

/** A control's own mark: its `data-focus`, else its first `data-*` attribute that is not a note of the styling, or a radio button's name and value. */
function hookOf(element: Element): string | null {
  if (element instanceof HTMLInputElement && element.type === "radio") return `input[name="${element.name}"][value="${CSS.escape(element.value)}"]`;
  const hook = element.getAttributeNode("data-focus") ?? [...element.attributes].find((one) => one.name.startsWith("data-") && one.name !== "data-fit-label");
  return hook ? `[${hook.name}="${CSS.escape(hook.value)}"]` : null;
}

/**
 * Names the focused control inside a box.
 * @param box - the box about to be drawn anew
 * @returns a selector, or `null` when the focus is elsewhere or on something without a mark
 */
export function focusHook(box: HTMLElement): string | null {
  const at = document.activeElement;
  return at !== null && at !== box && box.contains(at) ? hookOf(at) : null;
}
