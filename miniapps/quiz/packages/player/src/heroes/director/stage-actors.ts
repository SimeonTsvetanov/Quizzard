// The places and actors of the hero stage and its settled states (heroes PLAN §1.2): blocks and spots sized to
// the measured slots, one block (or ground mark) per rank, so teams level on points stand together on it (H-14);
// an actor is a team's hero with its name tag and its points (and the points it gained, on the board), made only
// for a team that stands on the stage or walks on or off it (≤ V + the movers, not every team of the game). The hard settle (skip, reduced motion, a resize) puts everybody idle on their places at
// once; the soft one (a scene that ended by itself) fixes places, tags and stacking but lets the reactions —
// cheer, clap, sulk, a fist — play on (the tail) until the tail is released.
import type { HeroId, Lang } from "../../hero-types.ts";
import { h } from "../../render/h.ts";
import { createHeroArt, paintTeam } from "../rig/figure.ts";
import { type AnimationName, type PlayOptions, play, stopAnimation } from "../rig/play.ts";
import type { FxLayer } from "./fx.ts";
import { type Geometry, type MoveFrame, standAt, startMove, xOf, yOf } from "./motion.ts";
import { type SlotModel, slotModel } from "./route.ts";

/** A team as the stage draws it. */
export interface StageTeam {
  readonly id: string;
  /** The name as typed (the tag, the captions). */
  readonly name: string;
  readonly hero: HeroId;
  /** 0–11: the team's colour. */
  readonly colour: number;
  /** Points gained this round, over the hero ("+3"), and the bubble's turn to pop (0 first); none for no points. */
  readonly gain?: { readonly text: string; readonly order: number } | undefined;
  /** The team's points and the word after them ("12" "points"), under its name tag on every place; none = not shown. */
  readonly points?: { readonly value: string; readonly unit: string } | undefined;
}

/** One team on the stage: actor (moved by the stage) > face (which way it looks) > the hero's art; its tag. */
export interface Actor {
  readonly id: string;
  readonly root: HTMLDivElement;
  readonly face: HTMLDivElement;
  readonly art: SVGSVGElement;
  /** Where it stands (slot), null before it is placed. */
  s: number | null;
  /** The move running on it. */
  move: Animation | null;
}

/** What the stage's parts share. */
export interface StageState {
  readonly element: HTMLElement;
  readonly caption: HTMLElement;
  readonly lang: Lang;
  /** The layout of the places now: the ranks of the order at rest, or of the order before while a scene's steps play. */
  model: SlotModel;
  /** The block (ranks 1–3) or ground mark (4 on) of each rank; one not in the layout is hidden. */
  readonly places: Map<number, HTMLElement>;
  readonly teams: ReadonlyMap<string, StageTeam>;
  readonly actors: Map<string, Actor>;
  readonly fx: FxLayer;
  geometry: Geometry | null;
  /** The order the stage shows (or ends a running scene in), and the rank of each of its places. */
  shown: readonly string[];
  ranks: readonly number[];
  /** Whether a scene is running (until its natural or forced end). */
  isRunning: boolean;
}

/** Animations that keep playing in a scene's tail (the soft settle leaves them). */
const REACTIONS: ReadonlySet<string> = new Set(["cheer", "clap", "clap-grumpy", "sulk", "shake-fist", "wave"]);

/**
 * Builds the block (ranks 1–3) or ground spot (4–V) of each rank a place can have, its number written on it.
 * @param element - the stage's box
 * @param places - how many places stand on the stage
 * @returns the element of each rank
 */
export function buildPlaces(element: HTMLElement, places: number): Map<number, HTMLElement> {
  const built = new Map<number, HTMLElement>();
  for (let rank = 1; rank <= places; rank++) {
    const place = h("div", { class: rank <= 3 ? "qh-block" : "qh-spot", "data-place": String(rank) }, h("b", {}, String(rank)));
    element.append(place);
    built.set(rank, place);
  }
  return built;
}

/** Where a block or spot stands and how high it is (px), from its group's slots. */
export interface PlaceBox {
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Returns the box of each rank's block or spot in the layout (none for a rank no place has).
 * @param geometry - the stage, measured, with the layout's model
 */
export function placeBoxes(geometry: Geometry): Map<number, PlaceBox> {
  const boxes = new Map<number, PlaceBox>();
  for (const group of geometry.model.groups) {
    const left = xOf(geometry, group.first) - geometry.slot / 2 + 1;
    const width = (group.last - group.first + 1) * geometry.slot - 2;
    boxes.set(group.rank, { left, width, height: group.rank <= 3 ? (geometry.blocks[geometry.model.level[group.first] ?? 0] ?? 0) : 0 });
  }
  return boxes;
}

/**
 * Sizes the blocks and spots to the measured slots (blocks by their level's height); a rank nobody has is hidden.
 * @param state - the stage, laid out
 */
export function placeBlocks(state: StageState): void {
  const { geometry } = state;
  if (geometry === null) return;
  const boxes = placeBoxes(geometry);
  for (const [rank, element] of state.places) {
    const box = boxes.get(rank);
    // A regroup's reshape still running ends here: the boxes are the layout's from now on.
    for (const animation of element.getAnimations()) animation.cancel();
    element.hidden = box === undefined;
    if (box === undefined) continue;
    element.style.left = `${box.left.toFixed(1)}px`;
    element.style.width = `${box.width.toFixed(1)}px`;
    if (rank <= 3) element.style.height = `${String(box.height)}px`;
  }
}

/**
 * Lays the places out for the ranks of an order (teams level on points side by side on their block) and sizes
 * the blocks; the actors stay where they are.
 * @param state - the stage
 * @param ranks - the rank of each place from place 1
 */
export function setLayout(state: StageState, ranks: readonly number[]): void {
  state.model = slotModel(state.model.n, ranks);
  if (state.geometry !== null) state.geometry = { ...state.geometry, model: state.model };
  placeBlocks(state);
}

/** Returns a team's actor, made (hidden, off the stage) the first time. */
export function actorOf(state: StageState, id: string): Actor | null {
  const known = state.actors.get(id);
  if (known !== undefined) return known;
  const team = state.teams.get(id);
  if (team === undefined) return null;
  const art = createHeroArt(team.hero, team.colour);
  const face = h("div", { class: "qh-face" }, h("span", { class: "qh-ring" }), art);
  const root = h("div", { class: "qh-actor", "data-team": team.id }, face, h("span", { class: "qh-tag" }, h("i"), team.name));
  // The points under the tag: the same chip on a block as on the ground (a small hero's shows the number only).
  if (team.points !== undefined) root.append(h("span", { class: "qh-points" }, h("b", {}, team.points.value), h("span", {}, ` ${team.points.unit}`)));
  if (team.gain !== undefined) {
    // The bubble rides with the actor; it pops while a scene runs (stage.css), in its turn.
    const bubble = h("span", { class: "qh-gain" }, team.gain.text);
    bubble.style.setProperty("--qh-turn", String(team.gain.order));
    root.append(bubble);
  }
  paintTeam(root, team.colour);
  root.style.visibility = "hidden";
  state.element.append(root);
  const actor: Actor = { id, root, face, art, s: null, move: null };
  state.actors.set(id, actor);
  void play(art, "idle");
  return actor;
}

/** Removes an actor: its moves and its art's play end. */
function dropActor(state: StageState, actor: Actor): void {
  for (const animation of actor.root.getAnimations()) animation.cancel();
  stopAnimation(actor.art);
  actor.root.remove();
  state.actors.delete(actor.id);
}

/** Stands an actor on a slot at once (cancelling its move); before the first layout only the slot is kept. */
export function snap(state: StageState, actor: Actor, slot: number): void {
  actor.move?.cancel();
  actor.move = null;
  actor.s = slot;
  if (state.geometry !== null) actor.root.style.transform = standAt(state.geometry, xOf(state.geometry, slot), yOf(state.geometry, slot));
}

/** Starts a move on an actor, replacing the one it was in. */
export function moveActor(actor: Actor, frames: readonly MoveFrame[], ms: number): void {
  actor.move?.cancel();
  const move = startMove(actor.root, frames, ms);
  actor.move = move;
  move.onfinish = () => {
    if (actor.move === move) actor.move = null;
  };
}

/** Sets the speed of every animation of an actor's art. */
export function setRate(actor: Actor, rate: number): void {
  for (const animation of actor.art.getAnimations({ subtree: true })) animation.playbackRate = rate;
}

/** Plays an animation on an actor (idle again only when it is not idle already); the magic's own sparks show again. */
export function setAnimation(actor: Actor, name: AnimationName, options?: PlayOptions): Promise<void> {
  actor.root.classList.remove("qh-quiet");
  if (actor.art.dataset["anim"] !== name || name !== "idle") return play(actor.art, name, options);
  return Promise.resolve();
}

/** Returns the slot of a place. */
function slotOfPlace(state: StageState, place: number): number {
  return state.model.slotOf[place] ?? state.model.off(1);
}

/** Drops the actors of every team ranked off the stage in `order`. */
function dropOffStage(state: StageState, order: readonly string[]): void {
  const onStage = new Set(order.slice(0, state.model.n));
  for (const actor of [...state.actors.values()]) if (!onStage.has(actor.id)) dropActor(state, actor);
}

/** Marks an actor with its place and the rank it stands on. */
function markPlace(state: StageState, actor: Actor, place: number): void {
  actor.root.dataset["place"] = String(place);
  actor.root.dataset["rank"] = String(state.model.rankOf[place] ?? place);
}

/** The order at rest and its ranks, its places laid out for them. */
function setShown(state: StageState, order: readonly string[], ranks: readonly number[]): void {
  state.shown = [...order];
  state.ranks = [...ranks];
  setLayout(state, ranks);
}

/**
 * The settled state, hard: every effect gone, everybody on the stage idle at their place, nobody else there.
 * @param state - the stage
 * @param order - team ids, best first
 * @param ranks - the rank of each of its places (teams level on points); left out = the ranks shown now
 */
export function applyOrder(state: StageState, order: readonly string[], ranks: readonly number[] = state.ranks): void {
  setShown(state, order, ranks);
  state.fx.clear();
  dropOffStage(state, order);
  order.slice(0, state.model.n).forEach((id, index) => {
    const actor = actorOf(state, id);
    if (actor === null) return;
    for (const animation of actor.root.getAnimations()) animation.cancel();
    actor.face.style.transform = "";
    actor.root.style.zIndex = "";
    actor.root.style.visibility = "";
    actor.root.classList.remove("qh-notag", "qh-quiet");
    markPlace(state, actor, index + 1);
    stopAnimation(actor.art);
    if (actor.art.dataset["anim"] !== "idle") void play(actor.art, "idle");
    setRate(actor, 1);
    snap(state, actor, slotOfPlace(state, index + 1));
  });
}

/**
 * The settled state, soft (a scene that ended by itself): places, tags and stacking are final; the reaction
 * loops play on; anybody else not idle goes idle and looks ahead.
 * @param state - the stage
 * @param order - team ids, best first
 * @param ranks - the rank of each of its places
 */
export function settleSoft(state: StageState, order: readonly string[], ranks: readonly number[]): void {
  setShown(state, order, ranks);
  dropOffStage(state, order);
  order.slice(0, state.model.n).forEach((id, index) => {
    const actor = actorOf(state, id);
    if (actor === null) return;
    const slot = slotOfPlace(state, index + 1);
    actor.root.style.zIndex = "";
    actor.root.style.visibility = "";
    actor.root.classList.remove("qh-notag");
    markPlace(state, actor, index + 1);
    if (actor.move === null || actor.s !== slot) snap(state, actor, slot);
    if (REACTIONS.has(actor.art.dataset["anim"] ?? "")) return;
    if (actor.art.dataset["anim"] !== "idle") void setAnimation(actor, "idle");
    actor.face.style.transform = "";
  });
}

/**
 * Ends a scene's tail: everybody on the stage looks ahead, idle, at normal speed.
 * @param state - the stage
 */
export function releaseTail(state: StageState): void {
  for (const actor of state.actors.values()) {
    actor.face.style.transform = "";
    actor.root.classList.remove("qh-quiet");
    if (actor.art.dataset["anim"] !== "idle") void play(actor.art, "idle");
    setRate(actor, 1);
  }
}

/**
 * Stops everything on the stage for good: moves, effects and every art's play.
 * @param state - the stage
 */
export function stopAll(state: StageState): void {
  state.fx.clear();
  for (const actor of [...state.actors.values()]) dropActor(state, actor);
}
