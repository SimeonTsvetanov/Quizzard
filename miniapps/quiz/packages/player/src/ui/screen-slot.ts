// The view slot of a stage (ui/stage.ts): which view is on the canvas, from which game, and whether the next
// draw arrives from another screen (a scene plays) or is a first draw (the end state; heroes PLAN §3.1). The
// stage owns the canvas, its fit and its overlays; the slot only draws, brings up to date and drops views.
import type { GameState } from "../game/state.ts";
import { type ContextOptions, contextOf, type DrawnView, type PlayEnv, type ViewContext } from "../views/context.ts";
import { heroMode, heroesApi, heroesKey } from "../views/heroes.ts";
import { fallbackView } from "../views/index.ts";
import { fitNames } from "../views/name-fit.ts";

/** How a stage carries its views: with their controls, and whether it is the live one. */
export interface SlotOptions {
  /** `true` = the views carry their controls (the host plays in this window). */
  readonly canEdit: boolean;
  /** `false` = a small preview: no dial, no cue, nothing focusable. */
  readonly isLive: boolean;
}

/** The view a stage drew last: its redraw key and screen. */
interface Drawn {
  readonly key: string;
  readonly index: number;
  readonly view: DrawnView;
}

/** What drawing a view on a stage needs besides the game. */
export interface SlotParts {
  readonly env: PlayEnv;
  readonly options: SlotOptions;
  readonly element: HTMLElement;
  readonly canvas: HTMLElement;
  /** What stays on the canvas above every view: the corner logo, the cue, the curtain. */
  readonly overlays: readonly HTMLElement[];
  /** The stage's own parts of a view's context for a game: the dial, the media link. */
  readonly extras: (state: GameState) => Pick<ContextOptions, "clock" | "media">;
  /** Called before a new view is built: the last one's clip stops. */
  readonly onReplace: () => void;
  /** Fits the canvas to the stage's box (a new view is laid out at the stage's size). */
  readonly fit: () => void;
}

/** The view on a stage's canvas: which one, from which game, and whether the next draw is a first one. */
export interface ScreenSlot {
  show(state: GameState): void;
  /** Draws the game shown last again, whatever its key; returns it (`null` before the first show). */
  redraw(): GameState | null;
  rest(): void;
  layout(): void;
  /** Drops the view (destroy of the stage). */
  drop(): void;
}

/** The key that decides between drawing a view again and bringing it up to date. */
function keyOf(env: PlayEnv, state: GameState): string {
  const entry = env.views.get(state.screens[state.index]?.screen ?? "") ?? fallbackView;
  return `${String(state.index)}:${String(state.step)}:${entry.structure?.(state) ?? ""}:${heroesKey(env, state)}`;
}

/**
 * Gives a drawn view its heroes, when they are on and here: marks how they move (the e2e reads it) and lets the
 * heroes of its screen draw themselves into it (the board's stage, the tie's standoff, the award ceremony); the
 * view takes the layout and end they hand back. Views without heroes of their own come back unchanged.
 */
function withHeroes(view: DrawnView, context: ViewContext): DrawnView {
  const api = heroesApi(context);
  if (api === null) return view;
  const mode = heroMode(context);
  view.element.setAttribute("data-hero-mode", mode);
  const heroes = api.scene(context, view, mode);
  const layout = heroes?.layout;
  if (layout === undefined) return { ...view, ...heroes };
  // The view's own fit first (the shootout's, the tie's), its heroes at their least size, then the heroes measure
  // what it left them and grow into it.
  const fit = view.layout;
  const reset = heroes?.reset;
  const layoutAll = (): void => { withEntranceDone(view.element, () => { reset?.(); fit?.(); layout(); }); };
  // A heading can change its height while the view keeps its own (the Undo strip steps a tie's heading down,
  // styles/confirm.css): the heroes may have grown into the room it takes back, so they grow again from their least
  // size (the view's texts keep their fit: its list scrolls then, as it always did), and its lists are marked again.
  const regrow = heroes?.regrow;
  const head = view.element.querySelector(":scope > .qp-view-head");
  const observer = regrow !== undefined && head !== null && typeof ResizeObserver === "function" ? new ResizeObserver(() => { regrow(); fitNames(view.element); }) : null;
  if (head !== null) observer?.observe(head);
  const destroy = heroes?.destroy ?? view.destroy;
  return { ...view, ...heroes, layout: layoutAll, destroy: () => { observer?.disconnect(); destroy?.(); } };
}

/** Gives a drawn view the fit of its teams' names, after its own layout (and its heroes'): views/name-fit.ts. */
function withNames(view: DrawnView): DrawnView {
  const layout = view.layout;
  return { ...view, layout: () => { layout?.(); fitNames(view.element); } };
}

/**
 * Runs a layout with the view's entrance at its end: the parts of a new screen rise into place (the player's
 * `qp-*` animations, a transform), and a part still on its way reaches past its box — the heroes' fit took that
 * for a cut and drew them at their smallest on every arrival. Moved to the end and back in one go, so nothing of
 * it is painted; the heroes' own animations are left alone.
 * @param root - the view's root, in the page
 * @param layout - what measures the view
 */
export function withEntranceDone(root: HTMLElement, layout: () => void): void {
  const entrance = root.getAnimations({ subtree: true }).flatMap((animation) => (animation instanceof CSSAnimation && animation.animationName.startsWith("qp-") ? [{ animation, time: animation.currentTime }] : []));
  for (const { animation } of entrance) animation.finish();
  layout();
  for (const { animation, time } of entrance) animation.currentTime = time;
}

/**
 * Replaces what a container holds; the control that had the focus inside `scope` gets it back in the new
 * content by its `data-focus` (a redrawn view's field or button keeps it).
 * @param scope - where the focus may be
 * @param container - what is filled anew
 * @param nodes - the new content
 */
export function replaceKeepingFocus(scope: HTMLElement, container: HTMLElement, ...nodes: Node[]): void {
  const focused = scope.contains(document.activeElement) ? document.activeElement?.getAttribute("data-focus") : null;
  container.replaceChildren(...nodes);
  if (focused != null) container.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
}

/** Puts a new view on the canvas in place of the last one, which is dropped (its scene stops). */
function putView(parts: SlotParts, previous: Drawn | null, view: DrawnView, index: number): void {
  const { element, canvas } = parts;
  previous?.view.destroy?.();
  // Only a new screen comes in with its entrance; a redraw of the same one does not replay it.
  view.element.toggleAttribute("data-enter", previous?.index !== index);
  replaceKeepingFocus(element, canvas, view.element, ...parts.overlays);
  parts.fit();
  view.layout?.();
}

/**
 * Creates the view slot of a stage: it alone knows whether a draw arrives from another screen.
 * @param parts - the game's fixed parts, the stage's box and canvas, and what the stage adds to every view
 */
export function createScreenSlot(parts: SlotParts): ScreenSlot {
  const { env, options } = parts;
  let drawn: Drawn | null = null;
  let shown: GameState | null = null;
  // A first draw shows the end state of a screen: no stage before, or the stage was resting.
  let isFirst = true;
  const draw = (state: GameState, before: GameState | null, key: string): void => {
    const arrived = options.isLive && !isFirst && drawn !== null && drawn.index !== state.index;
    const context = contextOf(env, state, { canEdit: options.canEdit, isLive: options.isLive, arrived, before, ...parts.extras(state) });
    parts.onReplace();
    const view = withNames(withHeroes((env.views.get(context.screen.screen) ?? fallbackView).stage(context), context));
    putView(parts, drawn, view, state.index);
    drawn = { key, index: state.index, view };
    isFirst = false;
    // Once more a frame later: the first look can come before the screen's own layout has settled.
    requestAnimationFrame(() => { if (drawn?.view === view) view.layout?.(); });
  };
  return {
    show(state) {
      const before = shown;
      shown = state;
      const key = keyOf(env, state);
      if (drawn?.key === key) drawn.view.sync?.(state); else draw(state, before, key);
    },
    redraw() {
      if (shown) draw(shown, shown, keyOf(env, shown));
      return shown;
    },
    rest() {
      if (!drawn) return;
      drawn.view.destroy?.();
      const { element } = drawn.view;
      if (element.hasAttribute("data-hero-mode")) element.setAttribute("data-hero-mode", "end");
      // The element stays (hidden behind the host panel) without anything left to stop or sync.
      drawn = { key: "", index: drawn.index, view: { element } };
      isFirst = true;
    },
    layout() { drawn?.view.layout?.(); },
    drop() {
      drawn?.view.destroy?.();
      drawn = null;
    },
  };
}
