// The form of an AI window (screens/ai/window.ts): what the person wants, chosen with lists and ticks
// instead of typed to the assistant — so the assistant writes at once and asks nothing. Its controls are laid out as
// a step of their own, or — for a new quiz — as the one-step door (door.ts: Topic first, the rest under More options). A special round
// and the pictures each have an ⓘ that says what they are. The choices are kept for the next time (the
// number of tiebreak questions is not: it follows what the quiz lacks).
import { type AnswerChoice, type AudienceChoice, type DifficultyChoice, QUIZ_LANGUAGES, QUIZ_LANGUAGE_OWN_NAMES, type QuizLang, type QuizWishes, type SpecialChoice, quizLang } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { ANSWERS, AUDIENCES, DIFFICULTIES, type KeptWishes, NEW_QUESTIONS, PER_ROUND, POINTS, SECONDS, SPECIALS, readCount, readWishes, writeCount, writeWishes } from "../../storage/ai-prefs.ts";
import type { StatusLine } from "./status.ts";

/** Which parts the form has: a new quiz, rounds for a quiz, questions for a round, tiebreak questions (no kinds of answer, no pictures). */
export type FormTarget = "quiz" | "rounds" | "questions" | "tiebreak";

/** The form on screen, and the wishes it holds now. */
export interface WishForm {
  readonly element: HTMLElement;
  wishes(): QuizWishes;
}

/** A label above its control. */
function field(label: string, control: HTMLElement, wide = false): HTMLElement {
  return h("label", { class: `quiz-ai-control${wide ? " quiz-ai-control--wide" : ""}` }, h("span", { class: "quiz-ai-label" }, label), control);
}

/** A list to pick one from; `value` is selected. An option may name its own language (`[value, words, lang]`). */
function select(options: readonly (readonly [string, string, string?])[], value: string, hook: string): HTMLSelectElement {
  const element = h("select", { class: "quiz-input quiz-ai-select", [hook]: "" }, ...options.map(([key, words, lang]) => h("option", { value: key, ...(lang === undefined ? {} : { lang }) }, words)));
  element.value = value;
  return element;
}

/** A tick with its words; the ⓘ beside it (when there is a text for it) opens a line that says what it is. */
function tick(app: App, label: string, isOn: boolean, hook: string, about?: { readonly text: string; readonly name: string }): { readonly row: HTMLElement; readonly box: HTMLInputElement } {
  const box = h("input", { type: "checkbox", class: "quiz-ai-box", [hook]: "" });
  box.checked = isOn;
  const row = h("div", { class: "quiz-ai-tick" }, h("label", { class: "quiz-ai-tick-label" }, box, h("span", {}, label)));
  if (about === undefined) return { row, box };
  const id = `quiz-ai-about-${hook}`;
  const text = h("p", { class: "quiz-ai-about", id, hidden: "" }, about.text);
  const info = h("button", { type: "button", class: "quiz-icon-button quiz-ai-info", "aria-expanded": "false", "aria-controls": id, "aria-label": about.name, title: about.name }, icon("info", 20));
  info.addEventListener("click", () => {
    text.hidden = !text.hidden;
    info.setAttribute("aria-expanded", String(!text.hidden));
  });
  row.append(info, text);
  return { row, box };
}

/** A group of ticks under its heading. */
function group(legend: string, ...rows: HTMLElement[]): HTMLFieldSetElement {
  return h("fieldset", { class: "quiz-ai-group" }, h("legend", { class: "quiz-ai-label" }, legend), ...rows);
}

/** Numbers as list options, with their words. */
const numbers = (values: readonly number[], words: (n: number) => string = String): readonly (readonly [string, string])[] => values.map((n) => [String(n), words(n)] as const);

/** How a time reads in the list: seconds, or minutes from one minute on. */
function secondsWords(app: App, n: number): string {
  return n >= 60 ? app.t("ai.minutesValue", { n: (n / 60).toLocaleString(app.lang, { maximumFractionDigits: 1 }) }) : app.t("ai.secondsValue", { n });
}

/** The special rounds' ticks, each with its ⓘ: the creator's own words for the kind. */
function specialTicks(app: App, chosen: readonly SpecialChoice[]): { readonly element: HTMLElement; readonly value: () => SpecialChoice[] } {
  const ticks = SPECIALS.map((special) => {
    const name = app.t(`roundKind.${special}`);
    return { special, ...tick(app, name, chosen.includes(special), `data-ai-special-${special}`, { text: app.t(`roundKind.${special}Text`), name: app.t("ai.about", { name }) }) };
  });
  return { element: group(app.t("ai.specials"), ...ticks.map((one) => one.row)), value: () => ticks.filter((one) => one.box.checked).map((one) => one.special) };
}

/** The kinds of answer, named as the editor names them: at least one stays ticked, and the form says why when the last is unticked. */
function answerTicks(app: App, chosen: readonly AnswerChoice[], note: StatusLine): { readonly element: HTMLElement; readonly value: () => AnswerChoice[] } {
  const ticks = ANSWERS.map((answer) => ({ answer, ...tick(app, app.t(`answer.${answer}`), chosen.includes(answer), `data-ai-answer-${answer}`) }));
  for (const one of ticks) {
    one.box.addEventListener("change", () => {
      if (ticks.some((other) => other.box.checked)) return;
      one.box.checked = true;
      note.say(app.t("ai.keepOneAnswer"));
    });
  }
  return { element: h("div", { class: "quiz-ai-ticks-row" }, note.under(group(app.t("ai.answers"), ...ticks.map((one) => one.row)))), value: () => ticks.filter((one) => one.box.checked).map((one) => one.answer) };
}

/** The lists every form has: what about and for whom (the door shows both its own way, first), how hard. */
function aboutFields(app: App, start: KeptWishes): { readonly topic: HTMLElement; readonly topicInput: HTMLInputElement; readonly audience: HTMLSelectElement; readonly audienceField: HTMLElement; readonly fields: HTMLElement[]; readonly read: () => Pick<QuizWishes, "topic" | "audience" | "difficulty"> } {
  const { t } = app;
  const topicInput = h("input", { type: "text", class: "quiz-input", maxlength: "200", autocomplete: "off", enterkeyhint: "done", placeholder: t("ai.topicPlaceholder"), "data-ai-topic": "" });
  topicInput.value = start.topic;
  const audience = select(AUDIENCES.map((one) => [one, t(`ai.audiences.${one}`)] as const), start.audience, "data-ai-audience");
  const difficulty = select(DIFFICULTIES.map((one) => [one, t(`ai.difficulties.${one}`)] as const), start.difficulty, "data-ai-difficulty");
  return {
    topic: field(t("ai.topic"), topicInput, true),
    topicInput,
    audience,
    audienceField: field(t("ai.audience"), audience),
    fields: [field(t("ai.difficulty"), difficulty)],
    read: () => ({ topic: topicInput.value, audience: audience.value as AudienceChoice, difficulty: difficulty.value as DifficultyChoice }),
  };
}

/** What a form has room for: more rounds of a quiz, more questions of a round. */
export interface FormRoom {
  /** Most standard rounds that can be asked for (a quiz has at most 20). */
  readonly rounds: number;
  /** Most questions that can be asked for (a round has at most 50). */
  readonly questions: number;
  /** The number of questions shown first (tiebreak questions: what the quiz lacks); the last one chosen when left out. */
  readonly start?: number;
}

/** The allowed number nearest to the wanted one. */
const nearest = (values: readonly number[], wanted: number): number => values.reduce((best, one) => (Math.abs(one - wanted) < Math.abs(best - wanted) ? one : best), values[0] ?? wanted);

/** The numbers of the form: rounds and questions, time and points (a round's own time and points are kept). */
function sizeFields(app: App, target: FormTarget, start: KeptWishes, room: FormRoom): { readonly fields: HTMLElement[]; readonly read: () => Pick<QuizWishes, "rounds" | "perRound" | "seconds" | "points"> } {
  const { t } = app;
  const roundCount = Math.min(room.rounds, 10);
  const rounds = select(numbers(Array.from({ length: roundCount + 1 }, (_unused, n) => n)), String(Math.min(start.rounds, roundCount)), "data-ai-rounds");
  const isCount = target === "questions" || target === "tiebreak";
  const counts = isCount ? NEW_QUESTIONS.filter((n) => n <= room.questions) : PER_ROUND;
  const wanted = room.start ?? (target === "questions" ? readCount(app.context.storage.prefs) : start.perRound);
  const per = select(numbers(counts), String(nearest(counts, wanted)), "data-ai-per-round");
  const seconds = select(numbers(SECONDS, (n) => secondsWords(app, n)), String(start.seconds), "data-ai-seconds");
  const points = select(numbers(POINTS), String(start.points), "data-ai-points");
  const fields = isCount
    ? [field(t(target === "tiebreak" ? "ai.tiebreakCount" : "ai.count"), per)]
    : [field(t("ai.rounds"), rounds), field(t("ai.perRound"), per), field(t("ai.seconds"), seconds), field(t("ai.points"), points)];
  return { fields, read: () => ({ rounds: Number(rounds.value), perRound: Number(per.value), seconds: Number(seconds.value), points: Number(points.value) }) };
}

/**
 * The quiz languages in the order the form lists them: Bulgarian first, as since the form came in (2026-11-28), then the
 * others in the list's order — English, German (languages G-03: a new language joins at the end, nothing moves).
 */
const LANGUAGE_CHOICES: readonly QuizLang[] = ["bg", ...QUIZ_LANGUAGES.filter((code) => code !== "bg")];

/** The quiz's own name and language (a new quiz only). */
function quizFields(app: App, language: QuizLang): { readonly fields: HTMLElement[]; readonly read: () => Pick<QuizWishes, "name" | "language"> } {
  const { t } = app;
  const name = h("input", { type: "text", class: "quiz-input", maxlength: "80", autocomplete: "off", placeholder: t("ai.namePlaceholder"), "data-ai-name": "" });
  const choice = select(LANGUAGE_CHOICES.map((code) => [code, QUIZ_LANGUAGE_OWN_NAMES[code], code] as const), language, "data-ai-language");
  return { fields: [field(t("ai.name"), name), field(t("ai.language"), choice)], read: () => ({ name: name.value, language: quizLang(choice.value) }) };
}

/** Keeps the choices a form shows — only those: the next window starts where it was left. */
function keep(app: App, target: FormTarget, now: QuizWishes, room: FormRoom): void {
  const { prefs } = app.context.storage;
  const about = { topic: now.topic, audience: now.audience, difficulty: now.difficulty, extra: now.extra };
  if (target === "tiebreak") {
    writeWishes(prefs, about);
    return;
  }
  const shared = { ...about, answers: now.answers, pictures: now.pictures };
  if (target === "questions") {
    writeWishes(prefs, shared);
    writeCount(prefs, now.perRound);
  } else {
    writeWishes(prefs, { ...shared, perRound: now.perRound, seconds: now.seconds, points: now.points, specials: now.specials, ...(room.rounds >= 10 ? { rounds: now.rounds } : {}) });
  }
}

/** What a form is for, and what it has: its target, the language of its quiz, the room left and its status line. */
export interface FormSpec {
  /** A new quiz, rounds for a quiz, questions for a round or tiebreak questions. */
  readonly target: FormTarget;
  /** The language of the quiz the rounds or questions are for (a new quiz asks for it). */
  readonly language: QuizLang;
  /** How many rounds and questions still fit. */
  readonly room: FormRoom;
  /** The form's status line, put under the kinds of answer. */
  readonly note: StatusLine;
  /** Topic as the window opens (a topic idea on Home): shown in place of the kept one, and kept only once the person changes something. */
  readonly topic?: string;
}

/** The controls of a form before they are laid out: as a step of its own ({@link wishForm}) or as the door of a new quiz (door.ts). */
export interface WishParts {
  /** Topic, with its label. */
  readonly topic: HTMLElement;
  /** Topic's own field. */
  readonly topicInput: HTMLInputElement;
  /** Who plays: the list of every choice — the value the prompt reads (the door's tiles set it, with the same words). */
  readonly audience: HTMLSelectElement;
  /** That list with its label "Who plays": a step of its own shows it; the door shows its tiles instead, never both (B-09). */
  readonly audienceField: HTMLElement;
  /** Labelled lists in small groups, two a row: how hard, the quiz's own name and language, its size. */
  readonly grids: readonly (readonly HTMLElement[])[];
  /** The groups of ticks: kinds of answer, special rounds, pictures. */
  readonly ticks: readonly HTMLElement[];
  /** "Anything else?", with its label. */
  readonly extra: HTMLElement;
  wishes(): QuizWishes;
  /** Keeps the choices whenever a control inside `element` changes. */
  keepOn(element: HTMLElement): void;
}

/**
 * Builds the controls of the form of an AI window.
 * @param app - the mounted creator
 * @param spec - what the form is for, and the topic it opens with
 */
export function wishParts(app: App, spec: FormSpec): WishParts {
  const { t } = app;
  const { target, room } = spec;
  const kept = readWishes(app.context.storage.prefs);
  const start = spec.topic === undefined ? kept : { ...kept, topic: spec.topic };
  const about = aboutFields(app, start);
  const own = target === "quiz" ? quizFields(app, spec.language) : { fields: [], read: () => ({ name: "", language: spec.language }) };
  const size = sizeFields(app, target, start, room);
  // Tiebreak questions have one kind of answer (a number) and no pictures.
  const isTiebreak = target === "tiebreak";
  const answers = isTiebreak ? undefined : answerTicks(app, start.answers, spec.note);
  const specials = target === "questions" || isTiebreak ? undefined : specialTicks(app, start.specials);
  const pictures = isTiebreak ? undefined : tick(app, t("ai.pictures"), start.pictures, "data-ai-pictures", { text: t("ai.picturesInfo"), name: t("ai.picturesAbout") });
  const extra = h("textarea", { class: "quiz-input quiz-ai-extra", rows: "2", maxlength: "300", placeholder: t("ai.extraPlaceholder"), "data-ai-extra": "" });
  extra.value = start.extra;
  const ticks = [...(answers ? [answers.element] : []), ...(specials ? [specials.element] : []), ...(pictures ? [h("div", { class: "quiz-ai-group" }, pictures.row)] : [])];
  const wishes = (): QuizWishes => ({ ...about.read(), ...own.read(), ...size.read(), answers: answers?.value() ?? [], specials: specials?.value() ?? [], pictures: pictures?.box.checked ?? false, extra: extra.value, ui: app.lang });
  return {
    topic: about.topic,
    topicInput: about.topicInput,
    audience: about.audience,
    audienceField: about.audienceField,
    grids: [about.fields, own.fields, size.fields].filter((fields) => fields.length > 0),
    ticks,
    extra: field(t("ai.extra"), extra, true),
    wishes,
    keepOn: (element) => { element.addEventListener("change", () => { keep(app, target, wishes(), room); }); },
  };
}

/**
 * Builds the form of an AI window as a step of its own (rounds, questions or tiebreak questions for a quiz).
 * @param app - the mounted creator
 * @param spec - what the form is for
 */
export function wishForm(app: App, spec: FormSpec): WishForm {
  const parts = wishParts(app, spec);
  // Three small groups, two lists a row: what about, for whom and how hard, the quiz's own name and language, its size.
  const [first = [], ...rest] = parts.grids;
  const grids = [[parts.topic, parts.audienceField, ...first], ...rest].map((fields) => h("div", { class: "quiz-ai-grid" }, ...fields));
  const element = h("div", { class: "quiz-ai-form" }, ...grids, ...parts.ticks, parts.extra);
  parts.keepOn(element);
  return { element, wishes: () => parts.wishes() };
}
