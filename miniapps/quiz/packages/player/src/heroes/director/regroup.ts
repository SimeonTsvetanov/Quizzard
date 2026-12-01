// The regroup at the end of a scene (H-14): the steps play on the blocks of the ranks before the round; then the
// places take the ranks after it — teams level on points gather on their shared block, a block nobody holds any
// more sinks away, one that is new rises — and every hero whose place moved hops onto it (a team that went up
// cheers). Skip, a resize and reduced motion lay the end out at once (stage-actors.ts applyOrder()).
import { hopFrames, xOf, yOf } from "./motion.ts";
import { type Actor, type PlaceBox, type StageState, moveActor, placeBoxes, setAnimation, setLayout, setRate } from "./stage-actors.ts";

/** How long the blocks reshape and the heroes hop, in real ms. */
export const REGROUP_MS = 650;

/** Whether two lists of ranks lay the first `places` places out alike. */
export function isSameLayout(a: readonly number[], b: readonly number[], places: number): boolean {
  for (let index = 0; index < places; index++) if ((a[index] ?? index + 1) !== (b[index] ?? index + 1)) return false;
  return true;
}

/** A block's or spot's box as keyframe values. */
function frame(box: PlaceBox, rank: number): Keyframe {
  const values: Keyframe = { left: `${box.left.toFixed(1)}px`, width: `${box.width.toFixed(1)}px` };
  if (rank <= 3) values["height"] = `${box.height.toFixed(1)}px`;
  return values;
}

/** Reshapes the blocks and spots from their boxes before to the layout's: a new one rises, a gone one sinks. */
function reshape(state: StageState, before: ReadonlyMap<number, PlaceBox>): void {
  if (state.geometry === null) return;
  const after = placeBoxes(state.geometry);
  const timing: KeyframeAnimationOptions = { duration: REGROUP_MS, easing: "ease-in-out" };
  for (const [rank, element] of state.places) {
    const from = before.get(rank);
    const to = after.get(rank);
    if (from !== undefined && to !== undefined) element.animate([frame(from, rank), frame(to, rank)], timing);
    else if (to !== undefined) element.animate([{ opacity: 0, transform: "scaleY(0)" }, { opacity: 1, transform: "none" }], { ...timing, easing: "ease-out" });
    else if (from !== undefined) {
      // Shown while it sinks; hidden again at the end (placeBlocks hid it).
      element.hidden = false;
      const sink = element.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scaleY(0)" }], { ...timing, easing: "ease-in", fill: "forwards" });
      sink.onfinish = () => {
        element.hidden = !state.model.groups.some((group) => group.rank === rank);
        sink.cancel();
      };
    }
  }
}

/** Hops an actor from where it stands now to its place's slot in the new layout; a team that went up cheers. */
function hop(state: StageState, actor: Actor, place: number, before: NonNullable<StageState["geometry"]>): void {
  const geometry = state.geometry;
  const slot = state.model.slotOf[place];
  if (geometry === null || slot === undefined || actor.s === null) return;
  const from = { x: xOf(before, actor.s), y: yOf(before, actor.s) };
  const to = { x: xOf(geometry, slot), y: yOf(geometry, slot) };
  actor.s = slot;
  if (Math.abs(to.x - from.x) < 0.5 && Math.abs(to.y - from.y) < 0.5) return;
  actor.face.style.transform = to.x < from.x ? "scaleX(-1)" : "";
  void setAnimation(actor, "climb");
  setRate(actor, 2);
  moveActor(actor, hopFrames(geometry, from, to), REGROUP_MS);
  // Landed (a cancelled hop never finishes: a hard settle took over).
  actor.move?.addEventListener("finish", () => {
    actor.face.style.transform = "";
    void setAnimation(actor, to.y > from.y + 0.5 ? "cheer" : "idle");
    setRate(actor, 1);
  });
}

/**
 * Takes the stage from the layout of the ranks before to `ranks`: the blocks reshape, the heroes of `order` hop
 * onto their places' new slots. Nothing moves when the layout stays the same.
 * @param state - the stage, laid out, its actors standing at the places of `order`
 * @param order - the order the scene ends in (team ids, best first)
 * @param ranks - the rank of each of its places
 */
export function regroup(state: StageState, order: readonly string[], ranks: readonly number[]): void {
  const before = state.geometry;
  if (before === null || isSameLayout(state.model.rankOf.slice(1), ranks, state.model.n)) return;
  const boxes = placeBoxes(before);
  setLayout(state, ranks);
  reshape(state, boxes);
  order.slice(0, state.model.n).forEach((id, index) => {
    const actor = state.actors.get(id);
    if (actor !== undefined) hop(state, actor, index + 1, before);
  });
}
