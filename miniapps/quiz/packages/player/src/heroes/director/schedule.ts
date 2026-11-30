// Turns a plan into the timed operations the hero stage plays (heroes PLAN §1.2): the driver walks the steps
// (chains overlap, each starting T.cycleGap after the first hit of the one before), lets the bystanders clap
// from the first hit on, times the captions, and compresses a scene longer than T.LIMIT. Pure: the same plan
// gives the same operations on every window.
import { byTime, mergeCaptions } from "./captions.ts";
import type { Plan } from "./planner.ts";
import { type SlotModel, T, slotModel } from "./route.ts";
import { type Op, type SayOp, type SceneContext, createContext, op } from "./schedule-context.ts";
import { scheduleStep } from "./schedule-steps.ts";

/** A scheduled scene. */
export interface Schedule {
  /** Operations by plan time, then order of creation. */
  readonly ops: readonly Op[];
  /** Plan ms until everybody stands at their new place (the scene; the stage's run() resolves then). */
  readonly total: number;
  /** Plan ms of the last operation: reactions (cheer, clap, fist, sulk) may run on after `total`. */
  readonly tailEnd: number;
  /** Extra speed for a long scene: plan ms are played `T.BASE × rate` times faster (1 when it fits T.LIMIT). */
  readonly rate: number;
  readonly model: SlotModel;
}

/** What schedule() may be told. */
export interface ScheduleOptions {
  /** Whether a team's hero claps sourly whenever it claps (catalogue `grumpy`); default: nobody. */
  readonly isGrumpy?: (team: string) => boolean;
}

/** Walks the plan's steps; a new chain starts T.cycleGap after the first hit of the chain before. */
function scheduleSteps(context: SceneContext): void {
  context.plan.steps.forEach((step, index) => {
    if (step.cycle !== context.cycle && step.kind !== "react" && step.kind !== "settle") {
      if (context.cycle >= 0 && context.cycleFirstHit !== null) context.cursor = context.cycleFirstHit + T.cycleGap;
      context.cycle = step.cycle;
      context.cycleFirstHit = null;
    }
    scheduleStep(context, step, index);
  });
}

/** Bystanders clap (or clap sourly) from the first hit on, one after another, never after `total`. */
function clapBystanders(context: SceneContext, total: number, isGrumpy: (team: string) => boolean): void {
  const start = context.firstHit === null ? 300 : context.firstHit + 150;
  context.reacts.forEach((step, index) => {
    const name = isGrumpy(step.team) && step.anim === "clap" ? "clap-grumpy" : step.anim;
    op(context, Math.min(start + index * 110, total), { op: "anim", id: step.team, name });
  });
}

function isSay(item: Op): item is SayOp {
  return item.op === "say";
}

/**
 * Schedules a plan: the operations the stage plays and how long they take.
 * @param plan - from plan() or planEntrance()
 * @param options - who claps sourly
 */
export function schedule(plan: Plan, options: ScheduleOptions = {}): Schedule {
  const model = slotModel(plan.V);
  const context = createContext(plan, model);
  scheduleSteps(context);
  let total = context.cursor;
  for (const ready of context.ready.values()) total = Math.max(total, ready);
  clapBystanders(context, total, options.isGrumpy ?? (() => false));
  const captions = mergeCaptions(context.ops.filter(isSay));
  const last = captions.at(-1);
  // The last caption may hold the end a little, never more than 300 ms.
  if (last !== undefined) total = Math.max(total, Math.min(last.t + 500, total + 300));
  total += 250;
  const ops = [...context.ops.filter((item) => !isSay(item)), ...captions].sort(byTime);
  const tailEnd = ops.reduce((latest, item) => Math.max(latest, item.t), total);
  const rate = total > T.LIMIT ? total / T.LIMIT : 1;
  return { ops, total, tailEnd, rate, model };
}

/**
 * Returns how long a scheduled scene plays, in real ms (`total` at T.BASE × rate × speed).
 * @param scene - from schedule()
 * @param speed - an extra speed factor (default 1)
 */
export function playedMs(scene: Pick<Schedule, "total" | "rate">, speed = 1): number {
  return scene.total / (T.BASE * scene.rate * speed);
}
