// Plays one of the pack's animations on a hero's art: the approved pack's play(el, name, opts) in strict
// TS. The animation itself is CSS (rig.css + pack.css, chosen by the root's data-anim); this sets the
// per-play values, restarts a repeated name, and tells when a one-shot is over.

/** How an animation ends: a loop stays until replaced; "once" returns to idle; "hold" ends in a pose and stays. */
export type AnimationSpec = { readonly kind: "loop" } | { readonly kind: "once" | "hold"; readonly ms: number };

/** The pack's animations: kind and length of the main motion (the pack's KIND and DUR tables). */
export const ANIMATIONS = {
  idle: { kind: "loop" },
  walk: { kind: "loop" },
  cheer: { kind: "loop" },
  push: { kind: "once", ms: 1200 },
  pull: { kind: "once", ms: 1500 },
  pushed: { kind: "once", ms: 1200 },
  fall: { kind: "hold", ms: 1600 },
  cast: { kind: "once", ms: 1600 },
  climb: { kind: "once", ms: 900 },
  land: { kind: "hold", ms: 1200 },
  getup: { kind: "once", ms: 2200 },
  zapped: { kind: "once", ms: 1200 },
  clap: { kind: "loop" },
  "clap-grumpy": { kind: "loop" },
  sulk: { kind: "loop" },
  trudge: { kind: "loop" },
  wave: { kind: "once", ms: 1400 },
  win: { kind: "hold", ms: 2000 },
  "shake-fist": { kind: "once", ms: 1400 },
} as const satisfies Record<string, AnimationSpec>;

/** The name of an animation (the value of `data-anim`). */
export type AnimationName = keyof typeof ANIMATIONS;

/** Per-play values. */
export interface PlayOptions {
  /** pushed, shake-fist: 1 = the other one is on the right, -1 = on the left (`--d`). */
  readonly direction?: 1 | -1;
  /** land: time in the air before the impact, in ms (`--ch-air`); none under reduced motion. */
  readonly airMs?: number;
}

/** Margin after the expected end before the timer ends a play whose animationend never came. */
const SAFETY_MS = 300;

/** How to end the play running on an art; set while a one-shot or hold runs. */
const stops = new WeakMap<SVGSVGElement, () => void>();

/**
 * Returns whether the person asked for reduced motion (read at each call: it can change while a game runs).
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Plays an animation on a hero's art, replacing the one it shows.
 * @param art - the `.ch` root of a hero (art/markup.ts)
 * @param name - the animation
 * @param options - direction and air time
 * @returns a promise that resolves at once for a loop, when the motion is over for "once" (the art is then
 *   back in idle) and "hold" (it keeps its end pose), or when a later play or {@link stopAnimation} cuts it short.
 *   Paused animations never end (reduced motion), so a timer resolves it at the latest after the motion's length.
 */
export function play(art: SVGSVGElement, name: AnimationName, options: PlayOptions = {}): Promise<void> {
  stopAnimation(art);
  const isReduced = prefersReducedMotion();
  if (options.direction === undefined) art.style.removeProperty("--d");
  else art.style.setProperty("--d", String(options.direction));
  const airMs = name === "land" && !isReduced ? Math.max(0, options.airMs ?? 0) : 0;
  if (airMs > 0) art.style.setProperty("--ch-air", `${String(airMs)}ms`);
  else art.style.removeProperty("--ch-air");
  if (art.dataset["anim"] === name) {
    // The same name again must start over: without a style flush between, the change would not count.
    art.dataset["anim"] = "";
    art.getBoundingClientRect();
  }
  art.dataset["anim"] = name;
  const spec: AnimationSpec = ANIMATIONS[name];
  if (spec.kind === "loop") return Promise.resolve();
  return whenOver(art, name, { kind: spec.kind, timeoutMs: airMs + spec.ms + (isReduced ? 0 : SAFETY_MS) });
}

/**
 * Ends the play running on an art without changing its pose; its promise resolves.
 * @param art - the `.ch` root of a hero
 */
export function stopAnimation(art: SVGSVGElement): void {
  stops.get(art)?.();
}

function whenOver(art: SVGSVGElement, name: AnimationName, { kind, timeoutMs }: { kind: "once" | "hold"; timeoutMs: number }): Promise<void> {
  return new Promise((resolve) => {
    const main = `ch-${name}-all`;
    const onEnd = (event: AnimationEvent): void => {
      if (event.animationName === main && event.target instanceof Element && event.target.classList.contains("ch-all")) finish(true);
    };
    const finish = (isNatural: boolean): void => {
      art.removeEventListener("animationend", onEnd);
      clearTimeout(timer);
      stops.delete(art);
      if (isNatural && kind === "once" && art.dataset["anim"] === name) art.dataset["anim"] = "idle";
      resolve();
    };
    const timer = setTimeout(() => {
      finish(true);
    }, timeoutMs);
    stops.set(art, () => {
      finish(false);
    });
    art.addEventListener("animationend", onEnd);
  });
}
