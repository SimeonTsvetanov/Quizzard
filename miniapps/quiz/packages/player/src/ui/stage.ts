// The stage: what the room sees. It fills the box it is given and scales like a slide — the canvas
// has a fixed design size (1600 × 900 on a 16:9 screen; wider, taller or, on an upright phone,
// narrower with larger type) and is scaled as a whole to the box, so every screen keeps its
// proportions on a projector, a laptop or a phone. It shows the view of the game's screen (looked
// up in the views registry and drawn by its screen slot, ui/screen-slot.ts), the timer dial and the
// cue between questions.
import { EXTENSIBLE } from "../game/extensible.ts";
import { CUE_MS, type GameState } from "../game/state.ts";
import { h } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import type { DrawnMedia, SlideMedia } from "../render/registry.ts";
import type { PlayEnv } from "../views/context.ts";
import { createCurtain } from "./curtain.ts";
import { brand } from "./brand.ts";
import { createDial } from "./dial.ts";
import { createScreenSlot, type SlotOptions } from "./screen-slot.ts";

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

/** Inputs of {@link createStage}: whether the views carry their controls and whether it is the live stage. */
export type StageOptions = SlotOptions;

/** The cue between questions: "Time is up" and, when the game moves on by itself, what comes. */
function showCue(cue: HTMLElement, env: PlayEnv, state: GameState): void {
  const { status, cueMs } = state.timer;
  const isShown = status === "cue" || status === "done";
  cue.hidden = !isShown;
  if (!isShown) return;
  const ends = (): string => (EXTENSIBLE ? env.extension?.endCue?.(state, env.lang) : null) ?? env.t("stage.endCue");
  const comes = (state.screens[state.index + 1]?.seconds ?? 0) > 0 ? env.t("stage.nextCue") : ends();
  cue.firstElementChild?.replaceChildren(status === "cue" ? `${env.t("stage.timeUp")} · ${comes}` : env.t("stage.timeUp"));
  cue.style.setProperty("--qp-cue", String(status === "cue" ? 1 - cueMs / CUE_MS : 0));
  cue.setAttribute("data-status", status);
}

/**
 * The stage's sound (C-14): muted, the clip of the screen plays without a sound and a small mark says so — in the room's
 * window too, where the clips play.
 */
function showMute(mark: HTMLElement, canvas: HTMLElement, state: GameState): void {
  const isMuted = state.mute === true;
  mark.hidden = !isMuted;
  for (const media of canvas.querySelectorAll<HTMLMediaElement>("audio, video")) media.muted = isMuted;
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
  const mute = h("span", { class: "qp-muted", role: "img", "aria-label": env.t("control.soundOff"), title: env.t("control.soundOff"), "data-muted": "" }, icon("mute", 14));
  mute.hidden = true;
  const element = h("div", { class: "qp-stage", role: "region", "aria-label": env.t("stage.label"), "data-stage": isLive ? "live" : "preview" }, canvas, mute);
  if (!isLive) element.inert = true;
  const dial = isLive ? createDial(env.t) : null;
  // Only the live stage plays: its slide's picture and clip follow the game through this link.
  let clip: DrawnMedia | null = null;
  const media: SlideMedia = { command: (command) => { env.dispatch({ type: "media", command }); }, mount: (part) => { clip = part; } };
  const slot = createScreenSlot({
    env, options, element, canvas,
    fit: () => { fit(element, canvas, isLive); },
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
    showMute(mute, canvas, state);
    if (isLive) showCue(cue, env, state);
  };
  return {
    element,
    show,
    redraw() {
      // The new view may have mounted a clip of its own: it follows the game's playback at once.
      const state = slot.redraw();
      if (!state) return;
      clip?.sync(state.media);
      showMute(mute, canvas, state);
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
