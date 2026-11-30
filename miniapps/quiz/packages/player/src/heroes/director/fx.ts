// The hero stage's effects (heroes PLAN §1.2): a burst where a push hits (bonk), a zap where magic hits, dust
// where a thrown hero lands, and the magic itself — copies of the attacker's own cast sparks (stars, bananas,
// hearts, drops) flying in an arc to the victim, or the unicorn's horn flying nose first. Built with svg()
// and coloured by class (stage.css, palette tokens); placed with CSSOM transforms only. The approved director
// prototype's shapes, sizes and timings.
import { svg } from "../../render/svg.ts";
import type { Point } from "./motion.ts";

/** A box in SVG units. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A spark to fly: a copy without inline styles, and the box of the one in the page it was copied from. */
export interface Spark {
  readonly copy: SVGElement;
  readonly box: Box;
}

/** The magic of one takeover. */
export interface Projectile {
  readonly from: Point;
  readonly to: Point;
  /** One spark: the shot flies nose first; three or more: they spin. */
  readonly sparks: readonly Spark[];
  /** The direction a shot's drawing points to (degrees, 0 = right), or null for spinning sparks. */
  readonly nose: number | null;
  /** An actor's height in px (the size of a spark). */
  readonly actor: number;
  /** Plan ms of the flight. */
  readonly ms: number;
  /** Plan ms are played this many times faster. */
  readonly rate: number;
}

/** The effects of one stage. */
export interface FxLayer {
  /** A burst on a hit: `size` px wide, centred on `at`. */
  burst(kind: "bonk" | "zap", at: Point, size: number, rate: number): void;
  /** A puff of dust under a landing hero (`actor` = an actor's height in px). */
  dust(at: Point, actor: number, rate: number): void;
  projectile(shot: Projectile): void;
  /** Removes every effect at once. */
  clear(): void;
}

/** The rays of a push's burst and of a zap: a jagged star. */
const BONK_RAYS = "M0-46 9-16 38-30 20-6 46 4 17 13 26 42 2 22-18 44-14 15-44 12-20-4-36-32-8-17z";
const ZAP_RAYS = "M0-44 7-12 34-26 15-2 44 8 12 12 18 42 0 20-20 40-12 12-44 6-14-4-30-30-6-14z";

function burstArt(kind: "bonk" | "zap"): SVGSVGElement {
  return svg(
    "svg",
    { viewBox: "-50 -50 100 100" },
    svg("path", { class: `qh-${kind}-rays`, d: kind === "zap" ? ZAP_RAYS : BONK_RAYS }),
    svg("circle", { class: `qh-${kind}-core`, r: kind === "zap" ? 10 : 9 }),
  );
}

function dustArt(): SVGSVGElement {
  const big = { rx: 16, ry: 10 };
  const small = { rx: 10, ry: 7 };
  const puffs = [{ cx: -34, cy: 4, ...big }, { cx: 34, cy: 4, ...big }, { cx: -12, cy: 9, ...small }, { cx: 14, cy: 9, ...small }].map((puff) => svg("ellipse", puff));
  return svg("svg", { viewBox: "-60 -20 120 40" }, svg("g", { class: "qh-dust-puffs" }, ...puffs));
}

/**
 * Returns an element's box in its own SVG units, or `fallback` where there is none (jsdom; Firefox throws for an
 * element that is not rendered).
 */
export function boxOf(element: Element, fallback: Box): Box {
  if (!(element instanceof SVGGraphicsElement) || typeof element.getBBox !== "function") return fallback;
  try {
    const { x, y, width, height } = element.getBBox();
    return { x, y, width, height };
  } catch {
    return fallback;
  }
}

/** Where a spark's copy starts: the box of the rig's own sparks when there is none to read. */
const SPARK_BOX: Box = { x: -12, y: -12, width: 24, height: 24 };

/**
 * Picks the sparks a takeover flies: three of the attacker's cast sparks, or its one `shot` part (the unicorn's
 * horn). The copies come from the art's template (no `style` attribute: a copied one would meet the page's CSP);
 * their boxes from the sparks in the page.
 * @param art - the attacker's art in the page
 * @param template - the same hero's template (rig/figure.ts heroTemplate)
 * @param shot - the catalogue's `shot` selector, if any
 */
export function sparksOf(art: SVGSVGElement, template: SVGSVGElement, shot: string | null): Spark[] {
  const live = [...art.querySelectorAll(".ch-fx-spark")];
  const copies = [...template.querySelectorAll(".ch-fx-spark")];
  const one = shot === null ? null : art.querySelector(`.ch-fx-spark ${shot}`)?.closest(".ch-fx-spark");
  const picks = one === null || one === undefined ? [0, 1, 2] : [live.indexOf(one)];
  return picks.flatMap((index) => {
    const at = live.length === 0 ? -1 : index % live.length;
    const source = live[at];
    const copy = copies[at]?.cloneNode(true);
    if (source === undefined || !(copy instanceof SVGElement)) return [];
    copy.classList.remove("ch-fx-spark");
    return [{ copy, box: boxOf(source, SPARK_BOX) }];
  });
}

/** The transform that centres a `width` × `height` element on a point. */
function centredOn(at: Point, width: number, height: number): string {
  return `translate(${(at.x - width / 2).toFixed(1)}px,${(at.y - height / 2).toFixed(1)}px)`;
}

/** The turn of one projectile at u: a spin, or a shot's nose along the arc's tangent (mirrored when flying left, so it never flies upside down). */
function turnAt(shot: Projectile, u: number, k: number, lift: number): string {
  const { from, to, nose } = shot;
  const toLeft = to.x < from.x;
  if (nose === null) return `rotate(${String((toLeft ? -1 : 1) * (300 + 120 * k) * u)}deg)`;
  const dy = to.y - from.y - lift * 4 * (1 - 2 * u);
  // Measured mirrored when flying left, so the angle stays within -90…90 and never wraps at ±180 between frames.
  if (toLeft) return `rotate(${(nose - (Math.atan2(dy, from.x - to.x) * 180) / Math.PI).toFixed(1)}deg) scaleX(-1)`;
  return `rotate(${((Math.atan2(dy, to.x - from.x) * 180) / Math.PI - nose).toFixed(1)}deg)`;
}

/** The keyframes of projectile k: an arc 0.18 (+0.08 each) of an actor high, swelling in the middle. */
function projectileFrames(shot: Projectile, k: number, size: number): Keyframe[] {
  const { from, to, actor } = shot;
  const lift = (0.18 + 0.08 * k) * actor;
  const frames: Keyframe[] = [];
  for (let step = 0; step <= 10; step++) {
    const u = step / 10;
    const y = to.y + (k - 1) * 0.08 * actor;
    const at = { x: from.x + (to.x - from.x) * u, y: from.y + (y - from.y) * u - lift * 4 * u * (1 - u) };
    frames.push({ transform: `${centredOn(at, size, size)} ${turnAt({ ...shot, to: { x: to.x, y } }, u, k, lift)} scale(${(0.7 + 0.5 * Math.sin(Math.PI * u)).toFixed(3)})`, offset: u });
  }
  return frames;
}

/** A square view box around a spark's box, 4 units of room on each side. */
function viewAround(box: Box): string {
  const side = Math.max(box.width, box.height) + 8;
  return `${String(box.x + box.width / 2 - side / 2)} ${String(box.y + box.height / 2 - side / 2)} ${String(side)} ${String(side)}`;
}

/**
 * Creates the effects layer of a stage: every effect is an element of `root`, removed when its animation ends.
 * @param root - the stage (positioned; effects are placed from its top left corner)
 */
export function createFx(root: HTMLElement): FxLayer {
  const live = new Set<HTMLElement>();
  const add = (kind: string, size: { width: number; height: number }, at: Point, art: SVGElement): HTMLElement => {
    const element = document.createElement("div");
    element.className = `qh-fx qh-${kind}`;
    element.style.width = `${size.width.toFixed(1)}px`;
    element.style.height = `${size.height.toFixed(1)}px`;
    element.style.transform = centredOn(at, size.width, size.height);
    element.append(art);
    root.append(element);
    live.add(element);
    return element;
  };
  const drop = (element: HTMLElement): void => {
    live.delete(element);
    element.remove();
  };
  const run = (element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
    element.animate(frames, options).onfinish = () => { drop(element); };
  };
  return {
    burst(kind, at, size, rate) {
      const element = add(kind, { width: size, height: size }, at, burstArt(kind));
      const base = element.style.transform;
      run(element, [{ opacity: 0, transform: `${base} scale(.3) rotate(0deg)` }, { opacity: 1, transform: `${base} scale(1.1) rotate(20deg)`, offset: 0.3 }, { opacity: 0, transform: `${base} scale(1.35) rotate(40deg)` }], { duration: 420 / rate, easing: "ease-out" });
    },
    dust(at, actor, rate) {
      const element = add("dust", { width: 1.3 * actor, height: 0.43 * actor }, at, dustArt());
      const base = element.style.transform;
      run(element, [{ opacity: 1, transform: `${base} scale(.4,.6)` }, { opacity: 0, transform: `${base} scale(1.25,1)` }], { duration: 520 / rate, easing: "ease-out" });
    },
    projectile(shot) {
      const size = (shot.nose === null ? 0.4 : 0.5) * shot.actor;
      shot.sparks.forEach((spark, k) => {
        const art = svg("svg", { class: "ch", viewBox: viewAround(spark.box) }, spark.copy);
        const element = add("proj", { width: size, height: size }, shot.from, art);
        run(element, projectileFrames(shot, k, size), { duration: (shot.ms + k * 90) / shot.rate, delay: (k * 70) / shot.rate, easing: "linear", fill: "backwards" });
      });
    },
    clear() {
      for (const element of [...live]) drop(element);
    },
  };
}
