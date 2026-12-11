// The round's settings strip (SPEC F2): default time and points, what a new question starts as,
// optional rules, and the round's own actions. Closed it is one line that says what the round gives;
// changing a value never rebuilds the strip, so the caret stays where it is.
import { RULES_MAX, type Quiz, type Round, freeAnswerTypes, isApart, roundMaxPoints, setRoundDefaults, setRoundPlay, setRoundRules, shapeOf } from "@simeonts/quizzard-quiz-core";
import { applyAllRow } from "./round-apply.ts";
import type { App } from "../app/state.ts";
import { chipPicker, labelButton, textField } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { slideLabels } from "../format.ts";
import { pointsText } from "../render/slide.ts";
import { answerChoices, kindChoices } from "../ui-registry.ts";
import { copyRound, removeRound } from "./round-moves.ts";
import { specialPoints } from "./round-special.ts";
import { roundKindUis, timesInMinutes } from "../round-kinds-ui.ts";
import { minutesField, minutesNumber, pointsFields, secondsField } from "./value-fields.ts";

/** The open round as it is in the quiz right now (the strip outlives many edits). */
function live(app: App, roundId: string): { quiz: Quiz; round: Round } | undefined {
  const quiz = app.current?.quiz;
  const round = quiz?.rounds.find((candidate) => candidate.id === roundId);
  return quiz && round ? { quiz, round } : undefined;
}

/** Whether the round states its own task and so has no questions to set up (round-kinds-ui.ts `ownScreen`). */
function ownsScreen(app: App, round: Round): boolean {
  return shapeOf(round, app.env.registries) !== undefined && roundKindUis.get(round.kind)?.ownScreen !== undefined;
}

/** "30 s · 1 point" — what the closed strip says; the tiebreak's time alone (it plays for no points). */
function gist(app: App, round: Round): string {
  const labels = slideLabels(app.t, app.lang);
  if (isApart(round, app.env.registries.rounds)) return labels.seconds(round.defaults.seconds);
  // A special round's points are its whole: "60 s · 10 points".
  const points = shapeOf(round, app.env.registries) ? labels.points(roundMaxPoints(round)) : pointsText(round.defaults.points, labels);
  // A round that is one screen (own task, Free game) reads its time in minutes: "5 min · 3 points".
  const time = timesInMinutes(round, app.env.registries) ? `${minutesNumber(round.defaults.seconds, app.lang)} ${app.t("unit.minutesShort")}` : labels.seconds(round.defaults.seconds);
  return `${time} · ${points}`;
}

/**
 * The gist as the closed strip shows it: the time and the points each unbreakable ("1 Min.", "10 Punkte") and every "·"
 * bound to the part after it, so a line never ends with a dot (layout review 2026-12-09; round.css); a note the host
 * wrote after them still wraps between its words.
 */
function gistLine(app: App, round: Round): string {
  const glue = (text: string): string => text.replaceAll(" ", "\u00A0");
  return gist(app, round).split(" · ").map((part, index) => (index < 2 ? glue(part) : part)).join(" ·\u00A0");
}

/** The pickers of what a new question starts as. */
function defaultsPickers(app: App, round: Round, onChange: () => void): HTMLElement[] {
  const { t, env, ui } = app;
  const set = (change: { questionKind?: string; answerType?: string }): void => {
    const now = live(app, round.id);
    if (now && app.change(setRoundDefaults(now.quiz, round.id, change))) onChange();
  };
  const isFixed = shapeOf(round, env.registries) !== undefined;
  return [
    chipPicker({ legend: t("round.defaultKind"), name: "quiz-round-kind", options: kindChoices(env.registries.kinds.list().map((kind) => kind.id), ui, t), value: round.defaults.questionKind, soon: t("soon"), hint: t("kind.soonHint"), onPick: (id) => { set({ questionKind: id }); } }),
    // A special round answers every question one way: no picker (SPEC §10).
    ...(isFixed ? [] : [chipPicker({ legend: t("round.defaultAnswer"), name: "quiz-round-answer", options: answerChoices(freeAnswerTypes(env.registries), ui, t), value: round.defaults.answerType, soon: t("soon"), onPick: (id) => { set({ answerType: id }); } })]),
  ];
}

/** One switch of how the round is played: a checkbox with its sentence and a line of what it means. */
function playSwitch(label: string, hint: string, isOn: boolean, hook: string, onChange: (isOn: boolean) => void): HTMLElement {
  const box = h("input", { type: "checkbox", [hook]: "" });
  box.checked = isOn;
  box.addEventListener("change", () => { onChange(box.checked); });
  return h("div", { class: "quiz-group" }, h("label", { class: "quiz-switch" }, box, h("span", {}, label)), h("p", { class: "quiz-hint" }, hint));
}

/** How the round is played: its answers one by one or all at once, and whether it moves on by itself (Moni 2026-11-26). */
function playSwitches(app: App, round: Round, edit: (change: (quiz: Quiz) => Quiz) => void): HTMLElement[] {
  const { t } = app;
  const kind = app.env.registries.rounds.get(round.kind);
  // A round without answers (a task) has none to show; every round has a timer that can bring the next screen.
  const hasAnswers = round.questions.some((question) => app.env.registries.answers.get(question.answer.type)?.reveals !== false) && kind?.statesTask !== true;
  const answers = playSwitch(t("round.oneByOne"), t("round.oneByOneHint"), round.answersTogether !== true, "data-round-one-by-one", (isOn) => { edit((quiz) => setRoundPlay(quiz, round.id, { answersTogether: !isOn })); });
  const auto = playSwitch(t("round.auto"), t("round.autoHint"), round.manualAdvance !== true, "data-round-auto", (isOn) => { edit((quiz) => setRoundPlay(quiz, round.id, { manualAdvance: !isOn })); });
  return hasAnswers ? [answers, auto] : [auto];
}

/**
 * The body of the tiebreak's strip (TIEBREAK-PLAN §2): its time, why it has no points, and its rules — empty, with
 * the text the stage says in their place as the placeholder — and Remove. No defaults to apply, no way to play it.
 */
function tiebreakBody(app: App, round: Round, time: readonly HTMLElement[], edit: (change: (quiz: Quiz) => Quiz) => void): HTMLElement[] {
  const { t } = app;
  const rules = textField({ label: t("round.rules"), value: round.rules ?? "", max: RULES_MAX, rows: 2, placeholder: t("tiebreak.rules"), hint: t("tiebreak.rulesHint"), props: { "data-round-rules": "" }, onInput: (value) => { edit((quiz) => setRoundRules(quiz, round.id, value)); } });
  const remove = labelButton("trash", t("tiebreak.remove"), { class: "button button--destructive", "data-delete-round": "" });
  remove.addEventListener("click", () => { void removeRound(app, round.id); });
  return [
    h("div", { class: "quiz-group" }, h("span", { class: "quiz-label" }, t("round.time")), ...time),
    h("div", { class: "quiz-group", "data-tiebreak-points": "" }, h("span", { class: "quiz-label" }, t("round.points")), h("p", { class: "quiz-fixed-line" }, t("tiebreak.points"))),
    rules,
    h("div", { class: "quiz-settings-actions" }, remove),
  ];
}

/**
 * Draws the settings strip of a round.
 * @param app - the mounted creator
 * @param round - the round as it is now
 * @param onChange - called after every change that the question cards show (time, points)
 */
export function roundSettings(app: App, round: Round, onChange: () => void): HTMLElement {
  const { t } = app;
  const summaryText = h("span", { class: "quiz-settings-gist", "data-round-gist": "" }, gistLine(app, round));
  const freshRules = (): void => { void import("./round-rules.ts").then(({ syncRules }) => syncRules(app, round.id)).catch(() => undefined); };
  // Also once when the round is shown: a quiz made before the text followed its numbers is put right.
  freshRules();
  const changed = (): void => {
    const now = live(app, round.id);
    if (now) summaryText.textContent = gistLine(app, now.round);
    onChange();
    // The rules text the round was given names these numbers: it follows them (screens/round-rules.ts).
    freshRules();
  };
  const edit = (change: (quiz: Quiz) => Quiz): void => {
    const now = live(app, round.id);
    if (now && app.change(change(now.quiz))) changed();
  };
  const isOwn = ownsScreen(app, round);
  // A Free game is one screen too: its one timer reads in minutes, not "per question" (audit A-10).
  const inMinutes = timesInMinutes(round, app.env.registries);
  const timeLabel = t(inMinutes ? "round.timeOwn" : "round.time");
  const time = (inMinutes ? minutesField : secondsField)(app, timeLabel, round.defaults.seconds, (seconds) => { edit((quiz) => setRoundDefaults(quiz, round.id, { seconds })); });
  const summary = h("summary", { class: "quiz-settings-summary" }, icon("settings", 20), h("span", { class: "quiz-settings-head" }, h("span", { class: "quiz-settings-name" }, t("round.settings")), summaryText));
  if (isApart(round, app.env.registries.rounds)) return strip(app, summary, tiebreakBody(app, round, [time.element, time.note], edit), false);
  const points = pointsFields(app, t("round.points"), round.defaults.points, (value) => { edit((quiz) => setRoundDefaults(quiz, round.id, { points: value })); });
  const rules = textField({ label: t("round.rules"), value: round.rules ?? "", max: RULES_MAX, rows: 2, placeholder: t("round.rulesPlaceholder"), props: { "data-round-rules": "" }, onInput: (value) => { edit((quiz) => setRoundRules(quiz, round.id, value)); } });
  const copy = labelButton("copy", t("round.duplicate"), { class: "button", "data-duplicate-round": "" });
  copy.addEventListener("click", () => { copyRound(app, round.id); });
  const trash = labelButton("trash", t("round.delete"), { class: "button button--destructive", "data-delete-round": "" });
  trash.addEventListener("click", () => { void removeRound(app, round.id); });
  return strip(app, summary, [
    h("div", { class: "quiz-group" }, h("span", { class: "quiz-label" }, timeLabel), time.element, time.note),
    ...(specialPoints(app, round, changed) ?? [h("div", { class: "quiz-group" }, h("span", { class: "quiz-label" }, t("round.points")), points.element, points.note, h("p", { class: "quiz-hint" }, t("points.hint")))]),
    // A round that states its own task has no questions to set up: time and prizes are all it asks (rules written earlier stay editable).
    ...(isOwn ? [] : [applyAllRow(app, round.id, () => gist(app, live(app, round.id)?.round ?? round), changed), ...defaultsPickers(app, round, changed)]),
    ...playSwitches(app, round, edit),
    ...(isOwn && (round.rules ?? "") === "" ? [] : [rules]),
    h("div", { class: "quiz-settings-actions" }, copy, trash)], isOwn);
}

/** The folding strip around a body; open as the host left it, or always for a round that is one screen. */
function strip(app: App, summary: HTMLElement, body: readonly HTMLElement[], isAlwaysOpen: boolean): HTMLElement {
  const element = h("details", { class: "quiz-settings quiz-panel", "data-round-settings": "" }, summary, h("div", { class: "quiz-settings-body" }, ...body));
  element.open = app.view.isSettingsOpen || isAlwaysOpen;
  element.addEventListener("toggle", () => { app.view.isSettingsOpen = element.open; });
  return element;
}
