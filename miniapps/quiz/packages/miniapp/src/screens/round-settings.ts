// A round's settings (SPEC F2): default time and points, what a new question starts as, how it is played, optional rules —
// each part once ({@link roundParts}, also the workspace's form of a round) — and the strip the phone's steps fold them in:
// closed it is one line that says what the round gives, open it ends with the round's own actions.
import { RULES_MAX, type Quiz, type Round, isApart, roundMaxPoints, setRoundDefaults, setRoundPlay, setRoundRules, shapeOf } from "@simeonts/quizzard-quiz-core";
import { applyAllRow } from "./round-apply.ts";
import type { App } from "../app/state.ts";
import { chipPicker, labelButton, textField } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { slideLabels } from "../format.ts";
import { pointsText } from "../render/slide.ts";
import { kindChoices } from "../ui-registry.ts";
import { answerOptions } from "./question-pickers.ts";
import { copyRound, removeRound } from "./round-moves.ts";
import { type RoundValue, specialPoints } from "./round-special.ts";
import { roundKindUis, timesInMinutes } from "../round-kinds-ui.ts";
import { type PointsFields, type SecondsField, minutesField, minutesNumber, pointsFields, secondsField } from "./value-fields.ts";

/** The open round as it is in the quiz right now (its settings outlive many edits). */
function live(app: App, roundId: string): { quiz: Quiz; round: Round } | undefined {
  const quiz = app.current?.quiz;
  const round = quiz?.rounds.find((candidate) => candidate.id === roundId);
  return quiz && round ? { quiz, round } : undefined;
}

/** Whether the round states its own task and so has no questions to set up (round-kinds-ui.ts `ownScreen`). */
function ownsScreen(app: App, round: Round): boolean {
  return shapeOf(round, app.env.registries) !== undefined && roundKindUis.get(round.kind)?.ownScreen !== undefined;
}

/**
 * "30 s · 1 point" — what the closed strip says; the tiebreak's time alone (it plays for no points).
 * @param app - gives the translator and the registries
 * @param round - the round
 */
export function gist(app: App, round: Round): string {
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
    ...(isFixed ? [] : [chipPicker({ legend: t("round.defaultAnswer"), name: "quiz-round-answer", options: answerOptions(app), value: round.defaults.answerType, soon: t("soon"), onPick: (id) => { set({ answerType: id }); } })]),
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

/** The round's own points; or, where a rule gives them, what says so: a special round's values, the tiebreak's "none". */
type RoundPoints = { readonly label: string; readonly fields: PointsFields } | { readonly values: readonly RoundValue[] };

/** A round's settings, each once: the phone's steps fold them in a strip, the workspace shows them as its form. */
export interface RoundParts {
  readonly time: SecondsField & { readonly label: string };
  readonly points: RoundPoints;
  /** "Apply to all questions"; hidden while no question has its own time or points. */
  readonly applyAll: HTMLElement | null;
  /** What a new question starts as. */
  readonly defaults: readonly HTMLElement[];
  /** Its answers one by one, its questions by themselves. */
  readonly play: readonly HTMLElement[];
  readonly rules: HTMLElement | null;
}

/** The text shown before the round; the tiebreak's placeholder is what the stage says in its place. */
function rulesField(app: App, round: Round, edit: (change: (quiz: Quiz) => Quiz) => void): HTMLElement {
  const { t } = app;
  const words = isApart(round, app.env.registries.rounds) ? { placeholder: t("tiebreak.rules"), hint: t("tiebreak.rulesHint") } : { placeholder: t("round.rulesPlaceholder") };
  return textField({ label: t("round.rules"), value: round.rules ?? "", max: RULES_MAX, rows: 2, ...words, props: { "data-round-rules": "" }, onInput: (value) => { edit((quiz) => setRoundRules(quiz, round.id, value)); } });
}

/** A round's points: its own fields, a special round's rule (round-special.ts), or why the tiebreak has none. */
function pointsPart(app: App, round: Round, edit: (change: (quiz: Quiz) => Quiz) => void, onChange: () => void): RoundPoints {
  const { t } = app;
  if (isApart(round, app.env.registries.rounds)) return { values: [{ label: t("round.points"), control: h("p", { class: "quiz-fixed-line", "data-tiebreak-points": "" }, t("tiebreak.points")), note: null }] };
  const special = specialPoints(app, round, onChange);
  if (special) return { values: special };
  const label = t("round.points");
  return { label, fields: pointsFields(app, label, round.defaults.points, (value) => { edit((quiz) => setRoundDefaults(quiz, round.id, { points: value })); }) };
}

/**
 * Draws the settings of a round. Changing a value never rebuilds one, so the caret stays where it is.
 * @param app - the mounted creator
 * @param round - the round as it is now
 * @param onChange - called after every change of the round
 */
export function roundParts(app: App, round: Round, onChange: () => void): RoundParts {
  const { t } = app;
  const { rounds } = app.env.registries;
  const freshRules = (): void => { void import("./round-rules.ts").then(({ syncRules }) => syncRules(app, round.id)).catch(() => undefined); };
  // Also once when the round is shown: a quiz made before the text followed its numbers is put right.
  freshRules();
  const changed = (): void => {
    onChange();
    // The rules text the round was given names these numbers: it follows them (screens/round-rules.ts).
    freshRules();
  };
  const edit = (change: (quiz: Quiz) => Quiz): void => {
    const now = live(app, round.id);
    if (now && app.change(change(now.quiz))) changed();
  };
  const isTiebreak = isApart(round, rounds);
  const isOwn = ownsScreen(app, round);
  // A Free game is one screen too: its one timer reads in minutes, not "per question" (audit A-10).
  const inMinutes = !isTiebreak && timesInMinutes(round, app.env.registries);
  const timeLabel = t(inMinutes ? "round.timeOwn" : "round.time");
  const time = (inMinutes ? minutesField : secondsField)(app, timeLabel, round.defaults.seconds, (seconds) => { edit((quiz) => setRoundDefaults(quiz, round.id, { seconds })); });
  // The tiebreak has no defaults to apply and one way to be played; a round that states its own task has no questions to
  // set up: time and prizes are all it asks (rules written earlier stay editable).
  const isPlain = !isTiebreak && !isOwn;
  return {
    time: { ...time, label: timeLabel },
    points: pointsPart(app, round, edit, changed),
    applyAll: isPlain ? applyAllRow(app, round.id, () => gist(app, live(app, round.id)?.round ?? round), changed) : null,
    defaults: isPlain ? defaultsPickers(app, round, changed) : [],
    play: isTiebreak ? [] : playSwitches(app, round, edit),
    rules: isOwn && (round.rules ?? "") === "" ? null : rulesField(app, round, edit),
  };
}

/** The round's own actions at the strip's end: duplicate and delete, the tiebreak's Remove. */
function stripActions(app: App, round: Round): HTMLElement {
  const { t } = app;
  const isTiebreak = isApart(round, app.env.registries.rounds);
  const trash = labelButton("trash", t(isTiebreak ? "tiebreak.remove" : "round.delete"), { class: "button button--destructive", "data-delete-round": "" });
  trash.addEventListener("click", () => { void removeRound(app, round.id); });
  if (isTiebreak) return h("div", { class: "quiz-settings-actions" }, trash);
  const copy = labelButton("copy", t("round.duplicate"), { class: "button", "data-duplicate-round": "" });
  copy.addEventListener("click", () => { copyRound(app, round.id); });
  return h("div", { class: "quiz-settings-actions" }, copy, trash);
}

/** The time and the points as the strip shows them: a name over its fields. */
function valueGroups({ time, points }: RoundParts, t: App["t"]): HTMLElement[] {
  const group = (label: string, ...parts: HTMLElement[]): HTMLElement => h("div", { class: "quiz-group" }, h("span", { class: "quiz-label" }, label), ...parts);
  const shown = "values" in points ? points.values.map(({ label, control, note }) => group(label, control, ...(note ? [note] : []))) : [group(points.label, points.fields.element, points.fields.note, h("p", { class: "quiz-hint" }, t("points.hint")))];
  return [group(time.label, time.element, time.note), ...shown];
}

/**
 * Draws the settings strip of a round.
 * @param app - the mounted creator
 * @param round - the round as it is now
 * @param onChange - called after every change that the question cards show (time, points)
 */
export function roundSettings(app: App, round: Round, onChange: () => void): HTMLElement {
  const summaryText = h("span", { class: "quiz-settings-gist", "data-round-gist": "" }, gistLine(app, round));
  const parts = roundParts(app, round, () => {
    const now = live(app, round.id);
    if (now) summaryText.textContent = gistLine(app, now.round);
    onChange();
  });
  const summary = h("summary", { class: "quiz-settings-summary" }, icon("settings", 20), h("span", { class: "quiz-settings-head" }, h("span", { class: "quiz-settings-name" }, app.t("round.settings")), summaryText));
  const body = [...valueGroups(parts, app.t), parts.applyAll, ...parts.defaults, ...parts.play, parts.rules, stripActions(app, round)].filter((part) => part !== null);
  return strip(app, summary, body, ownsScreen(app, round));
}

/** The folding strip around a body; open as the host left it, or always for a round that is one screen. */
function strip(app: App, summary: HTMLElement, body: readonly HTMLElement[], isAlwaysOpen: boolean): HTMLElement {
  const element = h("details", { class: "quiz-settings quiz-panel", "data-round-settings": "" }, summary, h("div", { class: "quiz-settings-body" }, ...body));
  element.open = app.view.isSettingsOpen || isAlwaysOpen;
  element.addEventListener("toggle", () => { app.view.isSettingsOpen = element.open; });
  return element;
}
