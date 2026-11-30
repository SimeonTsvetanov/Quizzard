// The hero stage as numbers (heroes PLAN §1.2): where the places stand ("slots"), how high each block is,
// the scene timings and the walking route between two slots. Pure: the schedule plans in slots and plan
// milliseconds, so a scene's timing never depends on the screen; the stage turns slots into pixels (H-05).

/** Free ground on each side of the places, in slots: the left wing is where a team knocked off the podium lands; the right wing is the door. */
export const WING = 0.75;

/** Half an actor's width, in slots (the stage's layout keeps it true). */
export const HALF = 0.47;

/**
 * Scene timings in plan milliseconds (the stage plays them `T.BASE` times faster, and a chain longer than
 * `T.LIMIT` faster still). Values of the approved director prototype.
 */
export const T = {
  walk: 480,
  hop: 450,
  trudge: 820,
  leapBase: 520,
  leapPerSlot: 70,
  pushHit: 380,
  push: 1000,
  release: 800,
  cast: 1600,
  pushedThrow: 220,
  zapThrow: 560,
  flyBase: 480,
  flyPerSlot: 110,
  flyMax: 1150,
  impact: 120,
  lie: 320,
  getup: 2200,
  getupRate: 1.55,
  angryRate: 3,
  waveCut: 720,
  fist: 1400,
  fistRate: 1.8,
  fistCut: 480,
  cheer: 800,
  react: 2600,
  cycleGap: 650,
  standoff: 0.5,
  captionDwell: 900,
  captionLag: 350,
  LIMIT: 9400,
  BASE: 1.2,
} as const;

/** Which stage edge: -1 = left, 1 = right. */
export type Side = -1 | 1;

/**
 * The places laid out in slots: in rank order 2 · 1 · 3 · 4 · 5 … (the podium, then the ground spots to its
 * right), so every swap of neighbouring ranks is a swap of neighbouring slots. Slots may be fractions.
 */
export interface SlotModel {
  /** How many places stand on the stage. */
  readonly n: number;
  /** The slot of place 1. */
  readonly mid: number;
  /** The place standing in each slot. */
  readonly order: readonly number[];
  /** The slot of each place (index = place; index 0 unused). */
  readonly slotOf: readonly number[];
  /** The height level of each slot: block 1 = 3, block 2 = 2, block 3 = 1, ground = 0. */
  readonly level: readonly number[];
  /** The left and right ends of the stage (the wings included). */
  readonly lo: number;
  readonly hi: number;
  /** Returns the height level at a slot (0 outside the places). */
  lvl(slot: number): number;
  /** Returns the stage edge nearer to a slot. */
  side(slot: number): Side;
  /** Returns a slot fully outside the stage on one side. */
  off(side: Side): number;
  /** Returns the landing spot in the left wing. */
  edge(): number;
  /** Returns where a team entering through the right door stops. */
  door(): number;
  /** Returns the slot moved inside the stage so a whole actor stands on it. */
  inside(slot: number): number;
}

function levelOf(place: number): number {
  if (place === 1) return 3;
  if (place === 2) return 2;
  return place === 3 ? 1 : 0;
}

/** Default places on the stage (heroes PLAN §3.4: V = 5). */
const DEFAULT_PLACES = 5;
/** Most places a stage can have: the quiz core's MAX_TEAMS (a game never has more teams; heroes import nothing of the core). */
const MOST_PLACES = 12;

/**
 * Returns the places a plan uses, a whole number 1–12: rounded down; 0, not a number or not finite → 5
 * (the default); below 0 → 1; above 12 → 12.
 * @param places - the places asked for (PlanOptions.V)
 */
export function placesOn(places: number | undefined): number {
  const whole = Math.floor(Number(places));
  // The prototype's rule (0 and NaN → the default, below 0 → 1), plus a ceiling and Infinity → the default.
  if (!Number.isFinite(whole) || whole === 0) return DEFAULT_PLACES;
  return Math.min(MOST_PLACES, Math.max(1, whole));
}

/**
 * Returns the slot model of a stage with `V` places (1–3 on the podium, 4–V on the ground).
 * @param places - V: how many places stand on the stage, a whole number ≥ 1 (plan() gives one)
 * @throws {@link RangeError} for anything else (Infinity would never end the walk over the places)
 */
export function slotModel(places: number): SlotModel {
  if (!Number.isInteger(places) || places < 1) throw new RangeError(`slotModel: ${String(places)} is not a number of places`);
  const order = [2, 1, 3].filter((place) => place <= places);
  for (let place = 4; place <= places; place++) order.push(place);
  const slotOf: number[] = [];
  const level: number[] = [];
  order.forEach((place, slot) => {
    slotOf[place] = slot;
    level[slot] = levelOf(place);
  });
  const n = order.length;
  const mid = slotOf[1] ?? 0;
  const lo = -0.5 - WING;
  const hi = n - 0.5 + WING;
  return {
    n,
    mid,
    order,
    slotOf,
    level,
    lo,
    hi,
    lvl: (slot) => {
      const index = Math.round(slot);
      return index >= 0 && index < n ? (level[index] ?? 0) : 0;
    },
    side: (slot) => (slot < mid ? -1 : 1),
    off: (side) => (side < 0 ? lo - 0.8 : hi + 0.8),
    edge: () => lo + HALF + 0.06,
    door: () => hi - HALF - 0.06,
    inside: (slot) => Math.max(lo + HALF, Math.min(hi - HALF, slot)),
  };
}

/** A part of a walk: flat, or a hop over a block edge where the height changes. */
export type Segment =
  | { readonly type: "walk"; readonly s0: number; readonly s1: number; readonly ms: number }
  | { readonly type: "hop"; readonly s0: number; readonly s1: number; readonly ms: number; readonly up: boolean };

/** The block edges (half slots) strictly between two slots, in walking order. */
function edgesBetween(model: SlotModel, s0: number, s1: number): number[] {
  const direction = s1 > s0 ? 1 : -1;
  const edges: number[] = [];
  for (let k = -3; k <= model.n + 2; k++) {
    const edge = k + 0.5;
    if ((edge - s0) * direction > 0 && (s1 - edge) * direction > 0) edges.push(edge);
  }
  return direction < 0 ? edges.reverse() : edges;
}

/**
 * Returns the walking route between two slots: flat walks, and a hop at every block edge with a height change.
 * @param model - the stage's slot model
 * @param s0 - where the walk starts (slot)
 * @param s1 - where it ends (slot)
 * @param perSlot - plan ms per slot walked (`T.walk` when left out; `T.trudge` for a sad walk)
 * @returns no segments when the two slots are (nearly) the same
 */
export function route(model: SlotModel, s0: number, s1: number, perSlot: number = T.walk): Segment[] {
  const segments: Segment[] = [];
  if (Math.abs(s1 - s0) < 0.02) return segments;
  const direction = s1 > s0 ? 1 : -1;
  let current = s0;
  for (const edge of edgesBetween(model, s0, s1)) {
    const before = model.lvl(edge - 0.5 * direction);
    const after = model.lvl(edge + 0.5 * direction);
    if (before === after) continue;
    const hopStart = direction > 0 ? Math.max(current, edge - 0.3) : Math.min(current, edge + 0.3);
    const hopEnd = direction > 0 ? Math.min(s1, edge + 0.3) : Math.max(s1, edge - 0.3);
    if (Math.abs(hopStart - current) > 0.01) segments.push({ type: "walk", s0: current, s1: hopStart, ms: Math.abs(hopStart - current) * perSlot });
    segments.push({ type: "hop", s0: hopStart, s1: hopEnd, ms: T.hop, up: after > before });
    current = hopEnd;
  }
  if (Math.abs(s1 - current) > 0.01) segments.push({ type: "walk", s0: current, s1, ms: Math.abs(s1 - current) * perSlot });
  return segments;
}
