// Plays one timed operation of a schedule on the hero stage (heroes PLAN §1.2): stand, show, turn, animate,
// walk, fly, cast, burst, stack, tag, caption. Ops name teams by id; an op for a team without an actor (it was
// never on the stage) does nothing. Rates: the schedule's plan ms run `rate` times faster.
import { HEROES } from "../catalogue.ts";
import { heroTemplate } from "../rig/figure.ts";
import { h } from "../../render/h.ts";
import { type Part, captionParts } from "../words/fill.ts";
import { boxOf, sparksOf } from "./fx.ts";
import { type Geometry, type Point, arcFrames, moveFrames, pointAt, xOf } from "./motion.ts";
import type { Op } from "./schedule-context.ts";
import { type Actor, type StageState, moveActor, setAnimation, setRate, snap } from "./stage-actors.ts";

/** A `translate(x y)` in a `transform` attribute of the art. */
const TRANSLATE = /translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)/;

/** Turns an actor to look left (-1) or right (1). */
function face(actor: Actor, direction: number): void {
  actor.face.style.transform = direction < 0 ? "scaleX(-1)" : "";
}

/** Whether an actor looks left. */
function looksLeft(actor: Actor): boolean {
  return actor.face.style.transform === "scaleX(-1)";
}

/**
 * Returns where the magic of an actor starts: the centre of its art's flash (in the art's units: its box plus the
 * `translate` of every group around it, the pose at rest), as stage px; the art's centre when it has no flash.
 */
function flashPoint(geometry: Geometry, actor: Actor, slot: number): Point {
  const flash = actor.art.querySelector(".ch-fx-flash");
  if (flash === null) return pointAt(geometry, slot, 0.5);
  const box = boxOf(flash, { x: 0, y: 0, width: 0, height: 0 });
  let x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  // SVG parents: parentNode (parentElement is typed as an HTML element).
  for (let node = flash.parentNode; node instanceof Element && node !== actor.art; node = node.parentNode) {
    const match = TRANSLATE.exec(node.getAttribute("transform") ?? "");
    x += Number(match?.[1] ?? 0);
    y += Number(match?.[2] ?? 0);
  }
  // The art's 200 × 240 units fill the actor's box; a mirrored face mirrors x.
  const unit = geometry.actor / 240;
  const top = pointAt(geometry, slot, 0);
  return { x: top.x - 100 * unit + (looksLeft(actor) ? 200 - x : x) * unit, y: top.y + y * unit };
}

/** The magic flies from `from` to the victim `to`: copies of the attacker's sparks, or its one shot. */
function projectile(state: StageState, geometry: Geometry, op: Extract<Op, { op: "proj" }>, rate: number): void {
  const from = state.actors.get(op.from);
  const to = state.actors.get(op.id);
  const team = state.teams.get(op.from);
  if (from === undefined || from.s === null || to === undefined || to.s === null || team === undefined) return;
  const shot = HEROES[team.hero].shot ?? null;
  state.fx.projectile({
    from: flashPoint(geometry, from, from.s),
    to: pointAt(geometry, to.s, 0.52),
    sparks: sparksOf(from.art, heroTemplate(team.hero), shot?.selector ?? null),
    nose: shot?.nose ?? null,
    actor: geometry.actor,
    ms: op.dur,
    rate,
  });
}

/** A burst on a hit (at the victim's middle), or dust where a hero lands (at its feet). */
function effect(state: StageState, geometry: Geometry, op: Extract<Op, { op: "fx" }>, rate: number): void {
  const slot = state.actors.get(op.id)?.s ?? null;
  if (slot === null) return;
  if (op.kind === "dust") {
    const feet = pointAt(geometry, slot, 0.95);
    state.fx.dust({ x: feet.x, y: feet.y - 0.08 * geometry.actor }, geometry.actor, rate);
  } else state.fx.burst(op.kind, pointAt(geometry, slot, 0.5), 0.62 * geometry.actor, rate);
}

/** Plays a pack animation; a one-shot that turned the actor (a fist at its attacker) turns it back when over. */
function animate(state: StageState, actor: Actor, op: Extract<Op, { op: "anim" }>, rate: number): void {
  if (op.toward !== undefined && actor.s !== null && state.geometry !== null) {
    const target = state.actors.get(op.toward)?.s ?? null;
    face(actor, target !== null && xOf(state.geometry, target) < xOf(state.geometry, actor.s) ? -1 : 1);
  }
  void setAnimation(actor, op.name, op.options).then(() => {
    if (op.name !== "idle" && actor.art.dataset["anim"] === "idle" && !state.isRunning) face(actor, 1);
  });
  // The rig's own cast sparks hide while the projectile carries copies of them (they would reach a neighbour first).
  if (op.quiet === true) actor.root.classList.add("qh-quiet");
  setRate(actor, rate * (op.rate ?? 1));
}

/** The slots of the visible actors other than `id` (a flight clears their heads). */
function othersOf(state: StageState, id: string): number[] {
  return [...state.actors.values()].filter((actor) => actor.id !== id && actor.s !== null && actor.root.style.visibility !== "hidden").map((actor) => actor.s ?? 0);
}

/** Moves an actor along a walk or a flight. */
function travel(state: StageState, geometry: Geometry, actor: Actor, op: Extract<Op, { op: "move" | "arc" }>, rate: number): void {
  if (op.op === "move") {
    const { frames, total } = moveFrames(geometry, op.segs);
    moveActor(actor, frames, total / rate);
    actor.s = op.segs.at(-1)?.s1 ?? actor.s;
    return;
  }
  moveActor(actor, arcFrames(geometry, op, othersOf(state, actor.id)), op.dur / rate);
  actor.s = op.s1;
}

/**
 * Shows a caption under the stage (or under the podium): team names in bold, two merged captions joined by " · ".
 * Text nodes only.
 * @param state - the stage, or anything with a caption element
 * @param parts - the filled caption
 */
export function showCaption(state: Pick<StageState, "caption">, parts: readonly Part[]): void {
  state.caption.replaceChildren(...parts.map((part) => (typeof part === "string" ? part : h("b", {}, part.name))));
}

/**
 * Returns the text of a say op: its captions (one, or two merged, joined by " · ") with the teams' names.
 * @param state - the stage (its language and teams)
 * @param op - the say op
 */
export function sayParts(state: Pick<StageState, "lang" | "teams">, op: Extract<Op, { op: "say" }>): Part[] {
  const teams = {
    name: (id: string): string => state.teams.get(id)?.name ?? id,
    hero: (id: string) => state.teams.get(id)?.hero ?? "wizard",
  };
  return op.parts.flatMap((caption, index) => [...(index > 0 ? [" · "] : []), ...captionParts(state.lang, caption, teams)]);
}

/** The caption of a say op. */
function say(state: StageState, op: Extract<Op, { op: "say" }>): void {
  showCaption(state, sayParts(state, op));
}

/** Plays an op on its actor (every op but say and proj has one). */
function onActor(state: StageState, geometry: Geometry, actor: Actor, op: Exclude<Op, { op: "say" | "proj" }>, rate: number): void {
  switch (op.op) {
    case "place": snap(state, actor, op.s); break;
    case "vis": actor.root.style.visibility = op.on ? "" : "hidden"; break;
    case "face": face(actor, op.dir); break;
    case "z": actor.root.style.zIndex = String(op.z); break;
    case "tag": actor.root.classList.toggle("qh-notag", !op.on); break;
    case "anim": animate(state, actor, op, rate); break;
    case "fx": effect(state, geometry, op, rate); break;
    case "move":
    case "arc": travel(state, geometry, actor, op, rate); break;
  }
}

/**
 * Plays one operation of a schedule on the stage (after its first layout).
 * @param state - the stage
 * @param op - the operation
 * @param rate - plan ms are played this many times faster
 */
export function perform(state: StageState, op: Op, rate: number): void {
  const { geometry } = state;
  if (geometry === null) return;
  if (op.op === "say") say(state, op);
  else if (op.op === "proj") projectile(state, geometry, op, rate);
  else {
    const actor = state.actors.get(op.id);
    if (actor !== undefined) onActor(state, geometry, actor, op, rate);
  }
}
