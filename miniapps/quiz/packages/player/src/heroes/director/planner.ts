// The scene planner (heroes PLAN §1.2, §3.4): which hero pushes, zaps, flies, lands and walks so the stage
// goes from one order of teams to the next. Pure — no DOM, no clock, no Math.random — and the approved
// director prototype's logic unchanged: the change is split into permutation cycles over the places; each
// cycle starts with its biggest riser and follows the chain of displacements until it closes.

/** How a hero takes a place from another: walks up and pushes, or casts its own magic. */
export type Takeover = "push" | "magic";

/** How a plan's takeovers are done: all one way, or alternating from a seed. */
export type How = Takeover | "mixed";

/**
 * One step of a plan (`cycle` = its chain). Places: 1–3 podium blocks, 4–V ground; "edge" = left wing; "off" = off stage.
 * - enter: walks in through the door (offstage → stage) and waves
 * - travel: walks or climbs next to place `to` (push only)
 * - takeover: knocks `victim` out of `place` and owns it
 * - thrown: flies from place `from` to a place, the edge or off the stage
 * - land: lands flat on a place or the edge; `bumps` = the occupant it hits
 * - bump: the occupant hit by a landing: `up` → gets up angrily (it goes up), else it flies on
 * - getup: stands up (`angry` = quick, before a fist; `sulk` = after dropping off the podium)
 * - fist: shakes a fist at whoever landed on it
 * - step-in: walks into a place nobody holds (the chain closes)
 * - exit: leaves the stage, thrown off ("air") or trudging ("walk")
 * - react: a team that did not move claps (sourly when somebody jumped over it)
 * - settle: everybody idle at their places
 */
export type Step =
  | { readonly kind: "enter"; readonly team: string; readonly to: number; readonly cycle: number }
  | { readonly kind: "travel"; readonly team: string; readonly to: number; readonly cycle: number }
  | { readonly kind: "takeover"; readonly team: string; readonly place: number; readonly victim: string; readonly how: Takeover; readonly cycle: number }
  | { readonly kind: "thrown"; readonly team: string; readonly from: number; readonly to: number | "edge" | "off"; readonly cycle: number }
  | { readonly kind: "land"; readonly team: string; readonly place: number | "edge"; readonly bumps: string | null; readonly cycle: number }
  | { readonly kind: "bump"; readonly team: string; readonly by: string; readonly place: number; readonly up: boolean; readonly cycle: number }
  | { readonly kind: "getup"; readonly team: string; readonly angry: boolean; readonly sulk: boolean; readonly cycle: number }
  | { readonly kind: "fist"; readonly team: string; readonly at: string; readonly cycle: number }
  | { readonly kind: "step-in"; readonly team: string; readonly place: number; readonly cycle: number }
  | { readonly kind: "exit"; readonly team: string; readonly from: number; readonly via: "air" | "walk"; readonly cycle: number }
  | { readonly kind: "react"; readonly team: string; readonly anim: "clap" | "clap-grumpy"; readonly cycle: number }
  | { readonly kind: "settle"; readonly cycle: number };

/** A planned scene: from `prev` (team ids, best first) to `next` on a stage with `V` places. */
export interface Plan {
  readonly prev: readonly string[];
  readonly next: readonly string[];
  /** How many places stand on the stage (1–3 podium, 4–V ground); teams ranked lower are off the stage. */
  readonly V: number;
  readonly how: How;
  readonly steps: readonly Step[];
  /** Nobody stood on the stage before: every team of `next` up to place V walks in (planEntrance). */
  readonly entrance: boolean;
}

/** What plan() may be told. */
export interface PlanOptions {
  /** Places on the stage (default 5; below 1 or not a number → 5). */
  readonly V?: number;
  /** Default "push". */
  readonly how?: How;
  /** With "mixed": the first takeover is a push for an even seed, magic for an odd one; then they alternate. */
  readonly seed?: number;
}

/** A place on the stage ("p3") or the i-th virtual offstage spot ("o0"), paired between a team that enters and one that leaves. */
type StageNode = `p${string}` | `o${string}`;

/** How the chain member being planned was set in motion. */
type Mode = "first" | "entered" | "thrown" | "bumped";

/** What the chain steps need to know of the whole change. */
interface Change {
  readonly src: ReadonlyMap<string, StageNode>;
  readonly dst: ReadonlyMap<string, StageNode>;
  readonly occupant: ReadonlyMap<StageNode, string>;
  readonly V: number;
  /** A node's rank: its place, or V + 1 for any offstage node. */
  readonly rank: (node: StageNode) => number;
  readonly pickHow: () => Takeover;
}

/** A guard against a broken cycle (the prototype's): a real chain is never longer than the number of teams. */
const MAX_CHAIN = 64;

function placesOn(places: number | undefined): number {
  return Math.max(1, Math.floor(Number(places)) || 5);
}

/** The place of a node that must be a place (a broken invariant otherwise). */
function placeOf(node: StageNode): number {
  if (!node.startsWith("p")) throw new Error(`plan: ${node} is not a place`);
  return Number(node.slice(1));
}

function nodeOf(map: ReadonlyMap<string, StageNode>, team: string): StageNode {
  const node = map.get(team);
  if (node === undefined) throw new Error(`plan: ${team} has no place`);
  return node;
}

function checkTeams(prev: readonly string[], next: readonly string[]): void {
  if (new Set(prev).size !== prev.length) throw new Error("plan: duplicate team id");
  const sorted = (ids: readonly string[]): string => [...ids].sort().join("\u0000");
  if (prev.length !== next.length || sorted(prev) !== sorted(next)) throw new Error("plan: prev and next must hold the same teams");
}

/** Where each team stands before and after; teams that enter or leave get paired offstage nodes; teams that stay off get none. */
function nodes(prev: readonly string[], next: readonly string[], places: number): { src: Map<string, StageNode>; dst: Map<string, StageNode> } {
  const src = new Map<string, StageNode>();
  const dst = new Map<string, StageNode>();
  prev.slice(0, places).forEach((id, index) => src.set(id, `p${String(index + 1)}`));
  next.slice(0, places).forEach((id, index) => dst.set(id, `p${String(index + 1)}`));
  const entering = next.filter((id) => !src.has(id) && dst.has(id));
  const leaving = prev.filter((id) => src.has(id) && !dst.has(id));
  entering.forEach((id, index) => src.set(id, `o${String(index)}`));
  leaving.forEach((id, index) => dst.set(id, `o${String(index)}`));
  return { src, dst };
}

/** The teams whose node changes, biggest riser first; ties: the one going to the better place. */
function movers(prev: readonly string[], change: Change): string[] {
  const { rank } = change;
  const rise = (id: string): number => rank(nodeOf(change.src, id)) - rank(nodeOf(change.dst, id));
  const moved = prev.filter((id) => change.src.has(id) && change.src.get(id) !== change.dst.get(id));
  return moved.sort((a, b) => rise(b) - rise(a) || rank(nodeOf(change.dst, a)) - rank(nodeOf(change.dst, b)));
}

/** The chain of displacements that starts with `first` and closes on the node it left. */
function chainFrom(first: string, change: Change): string[] {
  const chain = [first];
  const close = nodeOf(change.src, first);
  let node = nodeOf(change.dst, first);
  while (node !== close) {
    const occupant = change.occupant.get(node);
    if (occupant === undefined || chain.length > MAX_CHAIN) throw new Error("plan: broken cycle");
    chain.push(occupant);
    node = nodeOf(change.dst, occupant);
  }
  return chain;
}

interface Member {
  readonly team: string;
  readonly from: StageNode;
  readonly to: StageNode;
  /** Whom it knocks out of `to`; null when the chain closes there. */
  readonly victim: string | null;
  /** The chain member before it (whoever landed on it, for a bumped one). */
  readonly before: string | undefined;
  readonly cycle: number;
}

/** A team that has to TAKE a place: enters, gets up angrily after a landing hit it, then takes over or steps in. */
function takerSteps(member: Member, mode: Mode, change: Change): Step[] {
  const { team, cycle, victim } = member;
  const place = placeOf(member.to);
  const steps: Step[] = [];
  if (member.from.startsWith("o")) steps.push({ kind: "enter", team, to: place, cycle });
  const lander = mode === "bumped" ? member.before : undefined;
  if (lander !== undefined) steps.push({ kind: "getup", team, angry: true, sulk: false, cycle }, { kind: "fist", team, at: lander, cycle });
  if (victim === null) return [...steps, { kind: "step-in", team, place, cycle }];
  const how = change.pickHow();
  if (how === "push") steps.push({ kind: "travel", team, to: place, cycle });
  steps.push({ kind: "takeover", team, place, victim, how, cycle });
  return steps;
}

/** A displaced team: thrown by a takeover, or knocked flying by a landing (going down). */
function displacedSteps(member: Member, change: Change): { steps: Step[]; mode: Mode } {
  const { team, cycle, victim } = member;
  const from = placeOf(member.from);
  if (member.to.startsWith("o")) {
    // From the ground straight off the screen; from a block it lands at the edge and trudges off.
    const air: Step[] = [{ kind: "thrown", team, from, to: "off", cycle }, { kind: "exit", team, from, via: "air", cycle }];
    const walk: Step[] = [{ kind: "thrown", team, from, to: "edge", cycle }, { kind: "land", team, place: "edge", bumps: null, cycle }];
    walk.push({ kind: "getup", team, angry: false, sulk: false, cycle }, { kind: "exit", team, from, via: "walk", cycle });
    const steps = from > 3 ? air : walk;
    return { steps, mode: "entered" };
  }
  const to = placeOf(member.to);
  const steps: Step[] = [{ kind: "thrown", team, from, to, cycle }, { kind: "land", team, place: to, bumps: victim, cycle }];
  if (victim !== null) {
    const up = change.rank(nodeOf(change.dst, victim)) < change.rank(nodeOf(change.src, victim));
    steps.push({ kind: "bump", team: victim, by: team, place: to, up, cycle });
  }
  steps.push({ kind: "getup", team, angry: false, sulk: from <= 3 && to > 3, cycle });
  return { steps, mode: "bumped" };
}

/** The steps of one chain. */
function cycleSteps(chain: readonly string[], change: Change, cycle: number): Step[] {
  const { rank } = change;
  const [first] = chain;
  if (first === undefined) return [];
  const close = nodeOf(change.src, first);
  const steps: Step[] = [];
  let mode: Mode = "first";
  chain.forEach((team, index) => {
    const from = nodeOf(change.src, team);
    const to = nodeOf(change.dst, team);
    const member: Member = { team, from, to, victim: to === close ? null : (chain[index + 1] ?? null), before: chain[index - 1], cycle };
    if (mode === "first" || mode === "entered" || (mode === "bumped" && rank(to) < rank(from))) {
      steps.push(...takerSteps(member, mode, change));
      if (member.victim !== null) mode = "thrown";
      return;
    }
    const displaced = displacedSteps(member, change);
    steps.push(...displaced.steps);
    mode = displaced.mode;
  });
  return steps;
}

/** Teams that keep their place on the stage clap, sourly when somebody jumped over them. */
function bystanders(next: readonly string[], moved: readonly string[], change: Change, cycle: number): Step[] {
  const { rank } = change;
  const steps: Step[] = [];
  next.slice(0, change.V).forEach((team, index) => {
    if (change.src.get(team) !== change.dst.get(team)) return;
    const place = index + 1;
    const isJumped = moved.some((id) => rank(nodeOf(change.src, id)) > place && rank(nodeOf(change.dst, id)) < place);
    steps.push({ kind: "react", team, anim: isJumped ? "clap-grumpy" : "clap", cycle });
  });
  return steps;
}

/**
 * Plans the scene that takes the stage from one order of teams to another.
 * @param prev - team ids, best first, as the stage shows them now
 * @param next - the same ids in their new order
 * @param options - places on the stage, how takeovers are done, the seed of "mixed"
 * @throws {@link Error} when an id repeats or the two lists do not hold the same teams
 */
export function plan(prev: readonly string[], next: readonly string[], options: PlanOptions = {}): Plan {
  const V = placesOn(options.V);
  const how = options.how ?? "push";
  const seed = (options.seed ?? 0) | 0;
  checkTeams(prev, next);
  const { src, dst } = nodes(prev, next, V);
  const occupant = new Map([...src].map(([id, node]) => [node, id]));
  let takes = 0;
  const pickHow = (): Takeover => {
    const isOdd = (seed + takes) % 2 !== 0;
    takes++;
    if (how !== "mixed") return how;
    return isOdd ? "magic" : "push";
  };
  const rank = (node: StageNode): number => (node.startsWith("p") ? Number(node.slice(1)) : V + 1);
  const change: Change = { src, dst, occupant, V, rank, pickHow };
  const moved = movers(prev, change);
  const done = new Set<string>();
  const steps: Step[] = [];
  let cycle = 0;
  for (const first of moved) {
    if (done.has(first)) continue;
    const chain = chainFrom(first, change);
    chain.forEach((team) => done.add(team));
    steps.push(...cycleSteps(chain, change, cycle));
    cycle++;
  }
  steps.push(...bystanders(next, moved, change, cycle), { kind: "settle", cycle });
  return { prev: [...prev], next: [...next], V, how, steps, entrance: false };
}

/**
 * Plans the first appearance: nobody stands on the stage, then the teams walk in from place V (or the last
 * team) up to the leader, last — each through the door, waving, then into its place.
 * @param next - team ids, best first
 * @param places - places on the stage (V; default 5)
 * @throws {@link Error} when an id repeats
 */
export function planEntrance(next: readonly string[], places?: number): Plan {
  const V = placesOn(places);
  checkTeams(next, next);
  const count = Math.min(V, next.length);
  const steps: Step[] = [];
  next.slice(0, count).reverse().forEach((team, cycle) => {
    const place = count - cycle;
    steps.push({ kind: "enter", team, to: place, cycle }, { kind: "step-in", team, place, cycle });
  });
  steps.push({ kind: "settle", cycle: count });
  return { prev: [...next], next: [...next], V, how: "push", steps, entrance: true };
}

/**
 * Returns the seed of a round's scene: FNV-1a (32 bit) of `roundId|prev|next`, so every window that shows the
 * same change plays the same scene, and another round or another change gets another mix of push and magic.
 * @param roundId - the round the standings are after
 * @param prev - the order before (team ids, best first)
 * @param next - the order after
 * @returns an unsigned 32-bit integer
 */
export function sceneSeed(roundId: string, prev: readonly string[], next: readonly string[]): number {
  const text = `${roundId}|${prev.join()}|${next.join()}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
