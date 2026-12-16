// The wizard's bubble on the stage (DESIGN-2026-12-05 §5 #7): the first time a game is played on this device,
// how to move through it. It floats at the top of the stage, where the title screen has no words, and goes by
// itself once the game moves on — the person has found the way — or with its close button or Escape.
import type { App } from "../app/state.ts";
import { tipBubble } from "./tips.ts";

/** The view on the live stage (the player's `data-view`), or "" before the player has drawn one. */
function viewOn(root: HTMLElement): string {
  return root.querySelector<HTMLElement>('.qp-stage[data-stage="live"] .qp-view')?.dataset["view"] ?? "";
}

/**
 * Shows the stage bubble over the Play screen when it is due; returns how to remove it with the screen.
 * @param app - the mounted creator, on the Play screen
 * @param screen - the Play screen's element
 * @param root - the player's own element (its stage and control bar)
 */
export function showStageTip(app: App, screen: HTMLElement, root: HTMLElement): () => void {
  let watch: MutationObserver | null = null;
  const bubble = tipBubble(app, "stage", {
    place: "stage",
    focusAfter: () => root.querySelector<HTMLElement>('[data-control="next"]'),
    onClose: () => { watch?.disconnect(); },
  });
  if (!bubble) return () => undefined;
  screen.append(bubble);
  // The player may draw its first view after this (a game that can be played online waits for its online part,
  // play/run.ts): that first view is where the game starts, not a move.
  let first = viewOn(root);
  const observer = new MutationObserver(() => {
    const now = viewOn(root);
    if (first === "") {
      first = now;
      return;
    }
    // The first move on: the bubble is closed as if by its button (the focus stays where the move left it).
    if (now !== first) bubble.querySelector<HTMLButtonElement>("[data-tip-close]")?.click();
  });
  watch = observer;
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-view"] });
  return () => { observer.disconnect(); };
}
