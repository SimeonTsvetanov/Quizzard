// The form of "Add a round with AI" (DECISIONS 2026-12-13; forge design → guided-start: one decision at a time, not a
// control panel): first the kind of round — the five kinds of "Add round", with their icons, names and sentences — then
// what it is about (the fields every AI form has), then only the settings of the kind chosen, and a line that says the
// tiebreak questions it adds. Changing the kind swaps the settings and keeps everything typed; each kind's settings
// and the kind chosen last are kept for the next time (storage/ai-round-prefs.ts). No audio, no video.
import "./texts.ts";
import "../../styles/ai-round.css";
import { PYRAMID_QUESTIONS, SAFE_QUESTIONS, pyramidAsks } from "@simeonts/quizzard-quiz-core";
import { ROUND_CHOICES, type QuizLang, type RoundChoice, type RoundSettings, type RoundWishes, roundDefaults, roundTakesPictures } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import type { TextKey } from "../../i18n/translate.ts";
import { roundKindUis } from "../../round-kinds-ui.ts";
import { readWishes, writeWishes } from "../../storage/ai-prefs.ts";
import { ROUND_FIELDS, type KeptRound, checkedSettings, isRoundTimed, readRoundPrefs, writeRoundPrefs } from "../../storage/ai-round-prefs.ts";
import { aboutFields, answerTicks, field, nearest, numbers, select, tick, timeChoice } from "./form-controls.ts";
import type { StatusLine } from "./status.ts";

/** The form on screen, and the round it asks for now. */
export interface RoundForm {
  readonly element: HTMLElement;
  wishes(): RoundWishes;
}

/** What the form is for: the quiz's language, its status line, and how many tiebreak questions the run adds. */
export interface RoundFormSpec {
  readonly language: QuizLang;
  readonly note: StatusLine;
  /** New tiebreak questions the run asks for; 0 = none (the tiebreak is full): the line about them is left out. */
  readonly tiebreak: number;
}

/** The label of each setting, by its name in the settings. */
const LABELS: Readonly<Record<RoundChoice, Readonly<Record<string, TextKey>>>> = {
  standard: { questions: "ai.roundQuestions", seconds: "ai.seconds", points: "ai.points" },
  pyramid: { seconds: "ai.seconds" },
  safe: { seconds: "ai.seconds", bonus: "roundKind.bonus" },
  laugh: { seconds: "ai.roundTime", first: "roundKind.laughFirst", second: "roundKind.laughSecond" },
  task: { seconds: "ai.roundTime", points: "roundKind.taskMost" },
};

/** One kind's settings: its note, then a list per setting; `read` gives them as chosen. */
interface KindBlock {
  readonly element: HTMLElement;
  read(): RoundSettings;
}

/** The sentence that says what a special round is, with its numbers; none for a standard round. */
function kindNote(app: App, kind: RoundChoice): HTMLElement[] {
  if (kind === "standard") return [];
  const answers = new Intl.ListFormat(app.lang, { type: "conjunction" }).format(Array.from({ length: PYRAMID_QUESTIONS }, (_unused, index) => String(pyramidAsks(index))));
  const count = kind === "pyramid" ? PYRAMID_QUESTIONS : SAFE_QUESTIONS;
  return [h("p", { class: "quiz-ai-text quiz-ai-round-note", "data-ai-round-note": "" }, app.t(`ai.roundNote.${kind}`, { count, answers }))];
}

/** The lists of one kind's settings, each showing what was chosen (or the nearest choice), under the kind's note. */
function kindBlock(app: App, start: RoundSettings): KindBlock {
  const fields = ROUND_FIELDS[start.kind];
  const values = new Map(Object.entries(start).flatMap(([key, value]) => (typeof value === "number" ? [[key, value] as const] : [])));
  // The time has "Custom…" for any time in the limits; the other settings are lists of their whole range.
  const lists = Object.entries(fields).map(([key, choices]) => {
    const hook = `data-ai-round-${key}`;
    const label = app.t(LABELS[start.kind][key] ?? "ai.seconds");
    if (key === "seconds") {
      const time = timeChoice(app, choices, start.seconds, hook, isRoundTimed(start.kind) ? "minutes" : "seconds");
      return { key, read: () => time.seconds(), element: field(label, time.element) };
    }
    const list = select(numbers(choices), String(nearest(choices, values.get(key) ?? 0)), hook);
    return { key, read: () => Number(list.value), element: field(label, list) };
  });
  const element = h("div", { class: "quiz-ai-round-block", "data-ai-round-kind": start.kind }, ...kindNote(app, start.kind), h("div", { class: "quiz-ai-grid" }, ...lists.map((one) => one.element)));
  return { element, read: () => checkedSettings(Object.fromEntries(lists.map((one) => [one.key, one.read()])), start) };
}

/** The kinds as a group of choices: icon, name and its sentence, the one chosen tinted. */
function kindChoices(app: App, chosen: RoundChoice): { readonly element: HTMLElement; readonly value: () => RoundChoice } {
  const inputs = ROUND_CHOICES.map((kind) => {
    const face = roundKindUis.get(kind);
    const input = h("input", { type: "radio", class: "quiz-ai-kind-input", name: "quiz-ai-kind", value: kind, "data-ai-kind": kind });
    input.checked = kind === chosen;
    const words = h("span", { class: "quiz-ai-kind-words" }, h("span", { class: "quiz-ai-kind-name" }, face ? app.t(face.label) : kind), ...(face ? [h("span", { class: "quiz-ai-kind-detail" }, app.t(face.text))] : []));
    return { kind, input, label: h("label", { class: "quiz-ai-kind" }, input, ...(face ? [icon(face.icon, 20)] : []), words) };
  });
  const element = h("fieldset", { class: "quiz-ai-group quiz-ai-kinds", "data-ai-kinds": "" }, h("legend", { class: "quiz-ai-label" }, app.t("ai.roundKind")), ...inputs.map((one) => one.label));
  return { element, value: () => inputs.find((one) => one.input.checked)?.kind ?? "standard" };
}

/** Shows the parts of the kind chosen and hides the others: its settings, the kinds of answer, the pictures, how hard. */
function showKind(kind: RoundChoice, parts: { readonly blocks: ReadonlyMap<RoundChoice, KindBlock>; readonly answers: HTMLElement; readonly pictures: HTMLElement; readonly difficulty: HTMLElement }): void {
  for (const [one, block] of parts.blocks) block.element.hidden = one !== kind;
  parts.answers.hidden = kind !== "standard";
  parts.pictures.hidden = !roundTakesPictures(kind);
  // A joke or a task has no questions to make harder.
  parts.difficulty.hidden = kind === "laugh" || kind === "task";
}

/**
 * Builds the form of "Add a round with AI".
 * @param app - the mounted creator
 * @param spec - the quiz's language, the form's status line and the number of tiebreak questions the run adds
 */
export function roundForm(app: App, spec: RoundFormSpec): RoundForm {
  const { t } = app;
  const { prefs } = app.context.storage;
  const wishes = readWishes(prefs);
  const kept = readRoundPrefs(prefs, (kind) => roundDefaults(kind, app.env.registries));
  const kinds = kindChoices(app, kept.kind);
  const about = aboutFields(app, wishes);
  const blocks = new Map(ROUND_CHOICES.map((kind) => [kind, kindBlock(app, kept.settings[kind])]));
  const answers = answerTicks(app, wishes.answers, spec.note);
  const pictures = tick(app, t("ai.pictures"), wishes.pictures, "data-ai-pictures", { text: t("ai.picturesInfo"), name: t("ai.picturesAbout") });
  const picturesGroup = h("div", { class: "quiz-ai-group" }, pictures.row);
  const [difficulty = h("span")] = about.fields;
  const extra = h("textarea", { class: "quiz-input quiz-ai-extra", rows: "2", maxlength: "300", placeholder: t("ai.extraPlaceholder"), "data-ai-extra": "" });
  extra.value = wishes.extra;
  const line = spec.tiebreak > 0 ? [h("p", { class: "quiz-ai-text quiz-ai-round-tiebreak", "data-ai-round-tiebreak": "" }, t("ai.roundTiebreak", { count: spec.tiebreak }))] : [];
  const parts = { blocks, answers: answers.element, pictures: picturesGroup, difficulty };
  showKind(kinds.value(), parts);
  const element = h("div", { class: "quiz-ai-form" }, kinds.element, h("div", { class: "quiz-ai-grid" }, about.topic, about.audienceField, difficulty), ...[...blocks.values()].map((block) => block.element), answers.element, picturesGroup, field(t("ai.extra"), extra, true), ...line);
  const now = (): RoundWishes => ({ ...about.read(), language: spec.language, answers: answers.value(), pictures: pictures.box.checked, extra: extra.value, ui: app.lang, round: blocks.get(kinds.value())?.read() ?? roundDefaults(kinds.value(), app.env.registries) });
  element.addEventListener("change", () => {
    showKind(kinds.value(), parts);
    const chosen = now();
    writeWishes(prefs, { topic: chosen.topic, audience: chosen.audience, difficulty: chosen.difficulty, extra: chosen.extra, answers: chosen.answers, pictures: chosen.pictures });
    const settings = Object.fromEntries([...blocks].map(([kind, block]) => [kind, block.read()])) as KeptRound["settings"]; // because `blocks` has every kind
    writeRoundPrefs(prefs, { kind: kinds.value(), settings });
  });
  return { element, wishes: now };
}
