// Brings the children of a list up to date one by one: a child whose text says the same stays the element it is — with its
// focus, its hover and its place on the screen — and only a changed one is drawn anew. The outline (outline.ts) is drawn
// after every key typed in the form, so it must not be built again each time.

/** One child as it should be. */
export interface Item {
  /** What the child is of; two children of a list never share one. */
  readonly key: string;
  /** Everything the child shows, as one text: when it is the same, the child stays. */
  readonly signature: string;
  build(): HTMLElement;
}

/** What each child was drawn from. */
const drawn = new WeakMap<Element, { readonly key: string; readonly signature: string }>();

/** Puts a new child in the place of an old one; the focus inside goes to the same control of the new one. */
function swap(old: Element, next: HTMLElement): void {
  const at = document.activeElement;
  const hook = at instanceof HTMLElement && old.contains(at) ? [...at.attributes].find((one) => one.name.startsWith("data-")) : undefined;
  old.replaceWith(next);
  if (hook) next.querySelector<HTMLElement>(`[${hook.name}="${CSS.escape(hook.value)}"]`)?.focus({ preventScroll: true });
}

/**
 * Makes a list's children match the items, in their order.
 * @param list - the element whose children are only ever set here
 * @param items - the children as they should be
 */
export function reconcile(list: HTMLElement, items: readonly Item[]): void {
  const byKey = new Map([...list.children].map((child) => [drawn.get(child)?.key ?? "", child]));
  const wanted = new Set(items.map((item) => item.key));
  for (const [key, child] of byKey) if (!wanted.has(key)) child.remove();
  items.forEach((item, index) => {
    const old = byKey.get(item.key);
    let child: Element;
    if (old && drawn.get(old)?.signature === item.signature) child = old;
    else {
      const next = item.build();
      drawn.set(next, { key: item.key, signature: item.signature });
      if (old) swap(old, next);
      child = next;
    }
    if (list.children[index] !== child) list.insertBefore(child, list.children[index] ?? null);
  });
}
