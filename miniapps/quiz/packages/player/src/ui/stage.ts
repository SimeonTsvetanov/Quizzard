// The stage: what the room sees. It fills the box it is given and scales like a slide — the canvas
// has a fixed design size (1600 × 900 on a 16:9 screen; wider, taller or, on an upright phone,
// narrower with larger type) and is scaled as a whole to the box, so every screen keeps its
// proportions on a projector, a laptop or a phone. It shows the view of the game's screen (looked
// up in the views registry), the timer dial and the cue between questions.
import { CUE_MS, type GameState } from "../game/state.ts";
import { h } from "../render/h.ts";
import type { DrawnMedia, SlideMedia } from "../render/registry.ts";
import { type ContextOptions, contextOf, type DrawnView, type PlayEnv, type ViewContext } from "../views/context.ts";
import { heroMode, heroesApi, heroesKey } from "../views/heroes.ts";
import { fallbackView } from "../views/index.ts";
import { createCurtain } from "./curtain.ts";
import { brand } from "./brand.ts";
import { createDial } from "./dial.ts";

/** The canvas of a box: its design size and which layout it gets. */
export interface Design {
  readonly width: number;
  readonly height: number;
  /** `wide` = the slide layout; `tall` = an upright screen: one column, larger type. */
  readonly shape: "wide" | "tall";
}

const WIDE_HEIGHT = 900;
const WIDE_WIDTH = 1600;
/** Below this width-to-height ratio the box is laid out as an upright screen. */
const TALL_BELOW = 1.2;
const TALL_WIDTH = 820;
const SQUARE_WIDTH = 1300;
const PHONE_RATIO = 0.75;

/**
 * The design size of a box: 1600 × 900 at 16:9, wider or taller as the box is, and for an upright
 * box a narrower canvas, so the type is larger against the screen.
 * @param width - the box's width in px
 * @param height - the box's height in px
 */
export function designOf(width: number, height: number): Design {
  const ratio = width > 0 && height > 0 ? width / height : WIDE_WIDTH / WIDE_HEIGHT;
  if (ratio >= TALL_BELOW) {
    const designWidth = Math.max(WIDE_WIDTH, WIDE_HEIGHT * ratio);
    return { width: designWidth, height: designWidth / ratio, shape: "wide" };
  }
  const between = Math.min(1, Math.max(0, (ratio - PHONE_RATIO) / (TALL_BELOW - PHONE_RATIO)));
  const designWidth = TALL_WIDTH + between * (SQUARE_WIDTH - TALL_WIDTH);
  return { width: designWidth, height: designWidth / ratio, shape: "tall" };
}

/** A stage. */
export interface Stage {
  readonly element: HTMLElement;
  /** Shows a game: draws its screen's view, or brings the one on show up to date. */
  show(state: GameState): void;
  /** Draws the game on show again, as a first draw (no scene): the heroes' code arrived, or the setting changed. */
  redraw(): void;
  /**
   * Ends what the view on show plays (its scene stops at its end state) and makes the next show a first
   * draw: the host's stage hides while the audience window plays (heroes PLAN §3.1).
   */
  rest(): void;
  /** Stops whatever the stage plays and removes its observers. */
  destroy(): void;
}

/** Inputs of {@link createStage}. */
export interface StageOptions {
  /** `true` = the views carry their controls (the host plays in this window). */
  readonly canEdit: boolean;
  /** `false` = a small preview: no dial, no cue, nothing focusable. */
  readonly isLive: boolean;
}

/** The cue between questions: "Time is up" and, when the game moves on by itself, what comes. */
function showCue(cue: HTMLElement, env: PlayEnv, state: GameState): void {
  const { status, cueMs } = state.timer;
  const isShown = status === "cue" || status === "done";
  cue.hidden = !isShown;
  if (!isShown) return;
  const comes = (state.screens[state.index + 1]?.seconds ?? 0) > 0 ? env.t("stage.nextCue") : env.t("stage.endCue");
  cue.firstElementChild?.replaceChildren(status === "cue" ? `${env.t("stage.timeUp")} · ${comes}` : env.t("stage.timeUp"));
  cue.style.setProperty("--qp-cue", String(status === "cue" ? 1 - cueMs / CUE_MS : 0));
  cue.setAttribute("data-status", status);
}

/** Below this scale a 44 px control takes so much of the canvas that the views switch to their compact layouts. */
const COMPACT_BELOW = 0.46;

/**
 * Whether a stage shows one part of a screen at a time: upright, or so small that its controls are
 * enlarged (a phone on its side). The game is told with every `next` and `back` (ui/commands.ts `shaped`).
 */
function isSplit(design: Design, scale: number): boolean {
  return design.shape === "tall" || scale < COMPACT_BELOW;
}

/**
 * Whether a stage shows every part of a screen at once (see {@link isSplit}); a stage not measured yet counts as wide.
 * @param stage - a stage's element
 */
export function showsAllParts(stage: HTMLElement | undefined): boolean {
  return stage?.hasAttribute("data-one-part") !== true;
}

/** Fits the canvas to its box; `isLive` = the stage people play on (a small preview always shows every part). */
function fit(element: HTMLElement, canvas: HTMLElement, isLive: boolean): void {
  const { width, height } = element.getBoundingClientRect();
  if (width === 0 || height === 0) return;
  const design = designOf(width, height);
  const scale = width / design.width;
  canvas.style.width = `${String(design.width)}px`;
  canvas.style.height = `${String(design.height)}px`;
  canvas.style.transform = `scale(${String(scale)})`;
  // A control on the stage is never smaller than 44 px on the real screen.
  canvas.style.setProperty("--qp-touch", `${String(Math.ceil(44 / scale))}px`);
  element.setAttribute("data-shape", design.shape);
  element.toggleAttribute("data-compact", scale < COMPACT_BELOW);
  // An upright or a small stage has no room for the parts a wide one shows side by side (views/score.ts).
  element.toggleAttribute("data-one-part", isLive && isSplit(design, scale));
}

/** The view a stage drew last: its redraw key and screen. */
interface Drawn {
  readonly key: string;
  readonly index: number;
  readonly view: DrawnView;
}

/** What drawing a view on a stage needs besides the game. */
interface SlotParts {
  readonly env: PlayEnv;
  readonly options: StageOptions;
  readonly element: HTMLElement;
  readonly canvas: HTMLElement;
  /** What stays on the canvas above every view: the corner logo, the cue, the curtain. */
  readonly overlays: readonly HTMLElement[];
  /** The stage's own parts of a view's context for a game: the dial, the media link. */
  readonly extras: (state: GameState) => Pick<ContextOptions, "clock" | "media">;
  /** Called before a new view is built: the last one's clip stops. */
  readonly onReplace: () => void;
}

/** The view on a stage's canvas: which one, from which game, and whether the next draw is a first one. */
interface ScreenSlot {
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

/** Marks a view with how its heroes move, when they are on and here (later scenes and the e2e read it). */
function markHeroMode(view: DrawnView, context: ViewContext): void {
  if (heroesApi(context) !== null) view.element.setAttribute("data-hero-mode", heroMode(context));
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
  fit(element, canvas, parts.options.isLive);
  view.layout?.();
}

/** Creates the view slot of a stage: it alone knows whether a draw arrives from another screen. */
function createScreenSlot(parts: SlotParts): ScreenSlot {
  const { env, options } = parts;
  let drawn: Drawn | null = null;
  let shown: GameState | null = null;
  // A first draw shows the end state of a screen: no stage before, or the stage was resting.
  let isFirst = true;
  const draw = (state: GameState, before: GameState | null, key: string): void => {
    const arrived = options.isLive && !isFirst && drawn !== null && drawn.index !== state.index;
    const context = contextOf(env, state, { canEdit: options.canEdit, isLive: options.isLive, arrived, before, ...parts.extras(state) });
    parts.onReplace();
    const view = (env.views.get(context.screen.screen) ?? fallbackView).stage(context);
    markHeroMode(view, context);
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

/** The cue between questions, hidden until a timer runs out. */
function createCue(): HTMLElement {
  const cue = h("div", { class: "qp-cue", role: "status" }, h("span", { class: "qp-cue-text" }), h("span", { class: "qp-cue-bar", "aria-hidden": "true" }));
  cue.hidden = true;
  return cue;
}

/**
 * Creates a stage.
 * @param env - the game's fixed parts
 * @param options - whether it carries controls and whether it is the live one
 */
export function createStage(env: PlayEnv, options: StageOptions): Stage {
  const { canEdit, isLive } = options;
  const cue = createCue();
  const curtain = createCurtain(env, canEdit && isLive);
  const canvas = h("div", { class: "qp-canvas" });
  const element = h("div", { class: "qp-stage", role: "region", "aria-label": env.t("stage.label"), "data-stage": isLive ? "live" : "preview" }, canvas);
  if (!isLive) element.inert = true;
  const dial = isLive ? createDial(env.t) : null;
  // Only the live stage plays: its slide's picture and clip follow the game through this link.
  let clip: DrawnMedia | null = null;
  const media: SlideMedia = { command: (command) => { env.dispatch({ type: "media", command }); }, mount: (part) => { clip = part; } };
  const slot = createScreenSlot({
    env, options, element, canvas,
    // The logo in a corner; the title and the final screen carry their own, large one (styles/brand.css).
    overlays: [brand(env, "corner"), cue, curtain.element],
    extras: (state) => ({ clock: dial && (state.screens[state.index]?.seconds ?? 0) > 0 ? dial.element : null, ...(isLive ? { media } : {}) }),
    onReplace: () => {
      clip?.destroy();
      clip = null;
    },
  });
  const observer = new ResizeObserver(() => {
    fit(element, canvas, isLive);
    slot.layout();
    curtain.layout();
  });
  observer.observe(element);
  // A font that arrives after the screen was laid out changes the size of its texts (a long answer list): lay it out again.
  const relayout = (): void => { slot.layout(); };
  // (A test's document may have no font set.)
  const fonts = "fonts" in document ? document.fonts : null;
  fonts?.addEventListener("loadingdone", relayout);
  const show = (state: GameState): void => {
    dial?.update(state.timer);
    slot.show(state);
    clip?.sync(state.media);
    curtain.show(state);
    if (isLive) showCue(cue, env, state);
  };
  return {
    element,
    show,
    redraw() {
      // The new view may have mounted a clip of its own: it follows the game's playback at once.
      const state = slot.redraw();
      if (state) clip?.sync(state.media);
    },
    rest: () => { slot.rest(); },
    destroy() {
      observer.disconnect();
      fonts?.removeEventListener("loadingdone", relayout);
      slot.drop();
      clip?.destroy();
      clip = null;
    },
  };
}
