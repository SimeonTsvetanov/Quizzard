// Checks a plan by playing its steps on a model of the stage (heroes PLAN §1.2): the final placement is
// `next`, every moved team arrives exactly once (takeover, step-in, landing on a place, or exit), teams that
// keep their place only react, and no step claims a place held by someone it does not displace. The test
// oracle of the planner (the prototype's self-test, ported): it lives with the tests, nothing runs it in a page.
import type { Plan, Step } from "../../src/heroes/director/planner.ts";

/** The result of simulate(): ok, or the first problems found (one line each). */
export interface Simulation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

/** Where a team is during the model run: a place number, or a state between places. */
type Where = number | "off" | "stage" | "aside" | "air" | "knocked" | "edge";

interface Model {
  readonly occupant: Map<number, string>;
  readonly where: Map<string, Where>;
  readonly arrivals: Map<string, number>;
  readonly moved: Set<string>;
}

/** Handles one step kind; returns the problems it found (none: an empty list). */
type Handler<K extends Step["kind"]> = (model: Model, step: Extract<Step, { kind: K }>) => string[];

function whereOf(model: Model, team: string): Where | undefined {
  return model.where.get(team);
}

function vacate(model: Model, team: string): void {
  const at = whereOf(model, team);
  if (typeof at === "number" && model.occupant.get(at) === team) model.occupant.delete(at);
}

function arrive(model: Model, team: string): void {
  model.arrivals.set(team, (model.arrivals.get(team) ?? 0) + 1);
}

/** Whether a team stands where it can walk or act from. */
function isFree(model: Model, team: string): boolean {
  const at = whereOf(model, team);
  return typeof at === "number" || at === "stage" || at === "aside";
}

function settleOn(model: Model, team: string, place: number): void {
  vacate(model, team);
  model.occupant.set(place, team);
  model.where.set(team, place);
  arrive(model, team);
}

function cannotWalk(model: Model, team: string): string[] {
  return isFree(model, team) ? [] : [`cannot walk from ${String(whereOf(model, team))}`];
}

const HANDLERS: { readonly [K in Step["kind"]]: Handler<K> } = {
  enter: (model, step) => {
    const problems = whereOf(model, step.team) === "off" ? [] : ["not offstage"];
    model.where.set(step.team, "stage");
    return problems;
  },
  travel: (model, step) => {
    const problems = cannotWalk(model, step.team);
    vacate(model, step.team);
    model.where.set(step.team, "stage");
    return problems;
  },
  takeover: (model, step) => {
    const problems = isFree(model, step.team) ? [] : [`cannot act from ${String(whereOf(model, step.team))}`];
    const holder = model.occupant.get(step.place);
    if (holder !== step.victim || step.victim === step.team) problems.push(`place ${String(step.place)} is held by ${String(holder)}, not ${step.victim}`);
    settleOn(model, step.team, step.place);
    model.where.set(step.victim, "air");
    return problems;
  },
  "step-in": (model, step) => {
    const problems = cannotWalk(model, step.team);
    const holder = model.occupant.get(step.place);
    if (holder !== undefined) problems.push(`place ${String(step.place)} is held by ${holder}`);
    settleOn(model, step.team, step.place);
    return problems;
  },
  thrown: (model, step) => {
    const at = whereOf(model, step.team);
    model.where.set(step.team, "air");
    return at === "air" || at === "knocked" ? [] : ["not displaced"];
  },
  land: (model, step) => {
    const problems = whereOf(model, step.team) === "air" ? [] : ["not in the air"];
    if (step.place === "edge") {
      model.where.set(step.team, "edge");
      return problems;
    }
    const holder = model.occupant.get(step.place);
    if (holder !== undefined && holder !== step.bumps) problems.push(`place ${String(step.place)} is held by ${holder} who is not bumped`);
    if (step.bumps !== null && holder !== step.bumps) problems.push(`bumps ${step.bumps} who is not there`);
    if (holder !== undefined) model.where.set(holder, "knocked");
    model.occupant.set(step.place, step.team);
    model.where.set(step.team, step.place);
    arrive(model, step.team);
    return problems;
  },
  bump: (model, step) => {
    const problems = whereOf(model, step.team) === "knocked" ? [] : ["not knocked"];
    if (step.up) model.where.set(step.team, "aside");
    return problems;
  },
  getup: (model, step) => {
    const at = whereOf(model, step.team);
    return typeof at === "number" || at === "edge" || at === "aside" ? [] : ["nothing to get up from"];
  },
  fist: (model, step) => (whereOf(model, step.team) === "aside" ? [] : ["not standing aside"]),
  exit: (model, step) => {
    const at = whereOf(model, step.team);
    model.where.set(step.team, "off");
    arrive(model, step.team);
    return at === "air" || at === "edge" ? [] : [`cannot leave from ${String(at)}`];
  },
  react: (model, step) => (model.moved.has(step.team) ? ["a moving team cannot just react"] : []),
  settle: () => [],
};

function run(model: Model, step: Step): string[] {
  // Safe: HANDLERS maps every step kind to the handler of that same kind.
  const handler = HANDLERS[step.kind] as Handler<Step["kind"]>;
  return handler(model, step);
}

/** The model before the first step: `prev` on its places (nobody for an entrance), and the teams whose place changes. */
function startModel(plan: Plan): Model {
  const placeOf = (list: readonly string[], team: string): number | "off" => {
    const index = list.indexOf(team);
    return index < plan.V ? index + 1 : "off";
  };
  const model: Model = { occupant: new Map(), where: new Map(), arrivals: new Map(), moved: new Set() };
  plan.prev.forEach((team, index) => {
    const place = plan.entrance || index >= plan.V ? "off" : index + 1;
    model.where.set(team, place);
    if (place !== "off") model.occupant.set(place, team);
    if ((plan.entrance ? "off" : placeOf(plan.prev, team)) !== placeOf(plan.next, team)) model.moved.add(team);
  });
  return model;
}

/** The final checks: everybody ends at their new place, each moved team was handled once, nobody else was. */
function endProblems(plan: Plan, model: Model): string[] {
  const problems: string[] = [];
  plan.next.forEach((team, index) => {
    const want = index < plan.V ? index + 1 : "off";
    const at = whereOf(model, team);
    if (at !== want) problems.push(`${team} ends at ${String(at)}, expected ${String(want)}`);
    const count = model.arrivals.get(team) ?? 0;
    if (model.moved.has(team) && count !== 1) problems.push(`${team} handled ${String(count)} times`);
    if (!model.moved.has(team) && count > 0) problems.push(`${team} did not move but was handled`);
  });
  return problems;
}

/**
 * Plays a plan's steps on a model of the stage and reports what is wrong with it.
 * @param plan - from plan() or planEntrance()
 */
export function simulate(plan: Plan): Simulation {
  const model = startModel(plan);
  const errors: string[] = [];
  plan.steps.forEach((step, index) => {
    const team = "team" in step ? step.team : "";
    const prefix = `#${String(index)} ${step.kind} ${team}: `;
    if ("team" in step && !model.moved.has(team) && step.kind !== "react") errors.push(`${prefix}refers to a team that does not move`);
    errors.push(...run(model, step).map((problem) => prefix + problem));
  });
  errors.push(...endProblems(plan, model));
  return { ok: errors.length === 0, errors };
}
