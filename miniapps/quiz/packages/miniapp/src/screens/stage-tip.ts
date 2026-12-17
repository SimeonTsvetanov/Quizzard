// The wizard's bubbles on the stage (DESIGN-2026-12-05 §5 #7; Moni 2026-12-17 for a game played online): the first time
// a game is played on this device, how to move through it; the first time "Play online" is offered on the teams screen,
// what it does; the first time answers from the phones are marked, what is left to do. Each shows once per device
// (storage/tips.ts), floats at the top of the stage, and goes by itself once the game moves on — the person has found
// the way — or with its close button, Escape or a tap anywhere else. Never two at once.
import type { App } from "../app/state.ts";
import type { TipId } from "../storage/tips.ts";
import { tipBubble } from "./tips.ts";

/** A tip of one view of the stage: the view's `data-view`, and what must be on it for the tip to make sense. */
interface ViewTip {
  readonly id: Extract<TipId, "online" | "marking">;
  /** The control the tip is about: without it on the stage the tip is not shown (and stays unseen for a later game). */
  readonly about: string;
}

/** The tips of the stage's views, beside the first screen's own (`stage`). */
const VIEW_TIPS: Readonly<Record<string, ViewTip>> = {
  "teams-view": { id: "online", about: "[data-play-online]" },
  mark: { id: "marking", about: '[data-control="next"]' },
};

/** The view on the live stage (the player's `data-view`), or "" before the player has drawn one. */
function viewOn(root: HTMLElement): string {
  return root.querySelector<HTMLElement>('.qp-stage[data-stage="live"] .qp-view')?.dataset["view"] ?? "";
}

/**
 * Shows the stage's bubbles over the Play screen when each is due; returns how to stop with the screen.
 * @param app - the mounted creator, on the Play screen
 * @param screen - the Play screen's element
 * @param root - the player's own element (its stage and control bar)
 */
export function showStageTip(app: App, screen: HTMLElement, root: HTMLElement): () => void {
  let open: HTMLElement | null = null;
  const show = (id: "stage" | ViewTip["id"], about: string): void => {
    const bubble = tipBubble(app, id, {
      place: "stage",
      follows: id !== "stage",
      focusAfter: () => root.querySelector<HTMLElement>(about),
      onClose: () => { if (open === bubble) open = null; },
    });
    if (!bubble) return;
    open = bubble;
    screen.append(bubble);
  };
  show("stage", '[data-control="next"]');
  // "" while the player is still to draw (run.ts starts it a moment later when "Play online" is offered): its first
  // screen is where the game starts, not a move on.
  let last = viewOn(root);
  const observer = new MutationObserver(() => {
    const now = viewOn(root);
    if (now === last) return;
    const isMove = last !== "";
    last = now;
    // A move on: the bubble is closed as if by its button (the focus stays where the move left it).
    if (isMove) open?.querySelector<HTMLButtonElement>("[data-tip-close]")?.click();
    const tip = VIEW_TIPS[now];
    if (tip !== undefined && open === null && root.querySelector(tip.about) !== null) show(tip.id, tip.about);
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-view"] });
  return () => { observer.disconnect(); };
}
