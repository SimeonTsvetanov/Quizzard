// "Time and points" of one question (SPEC F5, AC2): each shows the round's value with the tag "from
// the round" until it is changed here; then the question keeps its own and a button leads back to
// the round's. The tag and the button share one line, so nothing moves when they swap.
import { type Question, type Quiz, type Round, effectivePoints, effectiveSeconds, findQuestion, isApart, setQuestionPoints, setQuestionSeconds, shapeOf } from "@simeonts/quizzard-quiz-core";
import { roundKindUis, timesInMinutes } from "../round-kinds-ui.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { slideLabels } from "../format.ts";
import { pointsText } from "../render/slide.ts";
import { type PointsFields, minutesField, minutesNumber, pointsFields, secondsField } from "./value-fields.ts";

/** The line under a value: "from the round", or the way back to the round's value. */
interface Origin {
  readonly element: HTMLElement;
  show(isOwn: boolean, roundValue: string): void;
}

function origin(app: App, hook: string, onReset: () => void): Origin {
  const tag = h("span", { class: "quiz-from-round", [`data-${hook}-from-round`]: "" }, app.t("timing.fromRound"));
  const words = h("span", {});
  const reset = h("button", { type: "button", class: "quiz-reset", [`data-${hook}-reset`]: "" }, icon("reset", 16), words);
  reset.addEventListener("click", onReset);
  return {
    element: h("div", { class: "quiz-origin" }, tag, reset),
    show(isOwn, roundValue) {
      tag.hidden = isOwn;
      reset.hidden = !isOwn;
      words.textContent = app.t("timing.useRound", { value: roundValue });
    },
  };
}

/** One of the two values: its fields, its limits' line, and "from the round" or the way back to it. */
interface TimedValue {
  readonly note: HTMLElement;
  readonly origin: HTMLElement;
}

/** The points of a question whose round decides them: said, not asked. */
interface FixedPoints {
  /** The value, or `null` in a tiebreak, which plays for none. */
  readonly value: string | null;
  readonly why: string;
}

/** A question's time and points, for whoever places them (the phone's form, the workspace's rows). */
export interface QuestionTiming {
  readonly time: TimedValue & { readonly element: HTMLElement };
  readonly points: (TimedValue & { readonly fields: PointsFields }) | FixedPoints;
}

/** Why the round gives the points, when it does: a tiebreak has none (TIEBREAK-PLAN §2), a special round's come from its rule (SPEC §10). */
function fixedPoints(app: App, round: Round, question: Question): FixedPoints | null {
  const { t } = app;
  if (isApart(round, app.env.registries.rounds)) return { value: null, why: t("tiebreak.points") };
  const rule = shapeOf(round, app.env.registries) ? roundKindUis.get(round.kind)?.points : undefined;
  return rule === undefined ? null : { value: slideLabels(t, app.lang).points(effectivePoints(round, question).value), why: t(rule) };
}

/**
 * Builds the time and points of a question.
 * @param app - the mounted creator
 * @param questionId - the question being edited
 * @param onChange - called after every change, to redraw the live preview
 * @returns `null` for a question that is gone
 */
export function questionTiming(app: App, questionId: string, onChange: () => void): QuestionTiming | null {
  const { t } = app;
  const labels = slideLabels(t, app.lang);
  const place = (): { quiz: Quiz; round: Round; question: Question } | undefined => {
    const quiz = app.current?.quiz;
    const found = quiz ? findQuestion(quiz, questionId) : undefined;
    return quiz && found ? { quiz, round: found.round, question: found.question } : undefined;
  };
  const start = place();
  if (!start) return null;
  const edit = (change: (quiz: Quiz) => Quiz): void => {
    const now = place();
    if (now && app.change(change(now.quiz))) onChange();
    sync();
  };
  // A Free game's one question is the whole round: its time steps in minutes, as the round's does (audit A-10).
  const inMinutes = timesInMinutes(start.round, app.env.registries);
  const timeText = (seconds: number): string => (inMinutes ? `${minutesNumber(seconds, app.lang)} ${t("unit.minutesShort")}` : labels.seconds(seconds));
  const time = (inMinutes ? minutesField : secondsField)(app, t("timing.time"), effectiveSeconds(start.round, start.question), (seconds) => { edit((quiz) => setQuestionSeconds(quiz, questionId, seconds)); });
  const points = pointsFields(app, t("timing.points"), effectivePoints(start.round, start.question), (value) => { edit((quiz) => setQuestionPoints(quiz, questionId, value)); });
  const timeOrigin = origin(app, "time", () => {
    edit((quiz) => setQuestionSeconds(quiz, questionId, undefined));
    const now = place();
    if (now) time.set(now.round.defaults.seconds);
  });
  const pointsOrigin = origin(app, "points", () => {
    edit((quiz) => setQuestionPoints(quiz, questionId, undefined));
    const now = place();
    if (now) points.set(now.round.defaults.points);
  });
  function sync(): void {
    const now = place();
    if (!now) return;
    timeOrigin.show(now.question.seconds !== undefined, timeText(now.round.defaults.seconds));
    pointsOrigin.show(now.question.points !== undefined, pointsText(now.round.defaults.points, labels));
  }
  sync();
  return {
    time: { element: time.element, note: time.note, origin: timeOrigin.element },
    points: fixedPoints(app, start.round, start.question) ?? { fields: points, note: points.note, origin: pointsOrigin.element },
  };
}

/**
 * Draws the time and points of a question side by side, for the phone's form.
 * @param app - the mounted creator
 * @param questionId - the question being edited
 * @param onChange - called after every change, to redraw the live preview
 */
export function timingFields(app: App, questionId: string, onChange: () => void): HTMLElement {
  const { t } = app;
  const timing = questionTiming(app, questionId, onChange);
  if (!timing) return h("div");
  const { time, points } = timing;
  const label = (key: "timing.time" | "timing.points"): HTMLElement => h("span", { class: "quiz-label" }, t(key));
  const pointsGroup = "why" in points
    ? h("div", { class: "quiz-group", "data-timing": "points", "data-fixed": "" }, label("timing.points"), ...(points.value === null ? [] : [h("p", { class: "quiz-fixed-value" }, points.value)]), h("p", { class: "quiz-hint" }, points.why))
    : h("div", { class: "quiz-group", "data-timing": "points" }, label("timing.points"), points.fields.element, points.note, points.origin, h("p", { class: "quiz-hint" }, t("points.hint")));
  return h("div", { class: "quiz-timing" }, h("div", { class: "quiz-group", "data-timing": "time" }, label("timing.time"), time.element, time.note, time.origin), pointsGroup);
}
