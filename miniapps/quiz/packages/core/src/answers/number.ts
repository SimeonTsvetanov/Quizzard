import { z } from "zod";
import { NUMBER_UNIT_MAX, cut } from "../limits.ts";
import type { AnswerType } from "./answer-type.ts";
import { numberReady } from "../ready.ts";
import { normalizeNumber } from "./number-text.ts";
import { type NumberAnswer, numberReveal } from "./shapes.ts";

export { isNumberAnswer, numberReveal, numberValue, type NumberAnswer } from "./shapes.ts";

// No range here (limits.ts: `open()` never locks out a saved quiz); the setters below clamp. Zod 4's
// `z.number()` refuses Infinity and NaN, as `isNumberAnswer` does.
const schema = z.looseObject({ type: z.literal("number"), value: z.number().optional(), unit: z.string().optional() });

/**
 * Answer type `number`: one right number and an optional unit — a tiebreak's "closest wins" answer,
 * offered in every free round. Not finished until the number is typed.
 */
export const numberAnswer: AnswerType = {
  id: "number",
  schema,
  defaults: (): NumberAnswer => ({ type: "number" }),
  isComplete: numberReady,
  revealText: numberReveal,
};

/** The answer without one of its fields; anything else it carries (a newer version's field) is kept. */
function without(answer: NumberAnswer, field: "value" | "unit"): NumberAnswer {
  const kept: Record<string, unknown> = { ...answer };
  Reflect.deleteProperty(kept, field);
  return { ...kept, type: "number" };
}

/**
 * The answer with its number set (clamped and rounded, see `normalizeNumber`) or — with `null` — cleared.
 * @param answer - the answer being edited
 * @param value - the number as read, or `null`
 */
export function setNumberValue(answer: NumberAnswer, value: number | null): NumberAnswer {
  const rest = without(answer, "value");
  return value === null ? rest : { ...rest, value: normalizeNumber(value) };
}

/**
 * The answer with its unit set, cut to {@link NUMBER_UNIT_MAX} characters; an empty unit is left out.
 * @param answer - the answer being edited
 * @param unit - the unit as typed
 */
export function setNumberUnit(answer: NumberAnswer, unit: string): NumberAnswer {
  const rest = without(answer, "unit");
  const kept = cut(unit, NUMBER_UNIT_MAX);
  return kept.trim() === "" ? rest : { ...rest, unit: kept };
}
