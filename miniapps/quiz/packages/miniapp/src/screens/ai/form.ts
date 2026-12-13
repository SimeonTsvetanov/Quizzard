// The form of an AI window (screens/ai/window.ts): what the person wants, chosen with lists and ticks
// instead of typed to the assistant — so the assistant writes at once and asks nothing. Its controls are laid out as
// a step of their own, or — for a new quiz — as the one-step door (door.ts: Topic first, the rest under More options). A special round
// and the pictures each have an ⓘ that says what they are. The choices are kept for the next time (the
// number of tiebreak questions is not: it follows what the quiz lacks). "Add a round with AI" has a form of its own (round-form.ts).
import { type QuizLang, type QuizWishes, type SpecialChoice, quizLang } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { type KeptWishes, NEW_QUESTIONS, PER_ROUND, POINTS, SECONDS, SPECIALS, readCount, readWishes, writeCount, writeWishes } from "../../storage/ai-prefs.ts";
import { quizLanguageSelect } from "../quiz-language.ts";
import { aboutFields, answerTicks, field, group, nearest, numbers, secondsWords, select, tick } from "./form-controls.ts";
import type { StatusLine } from "./status.ts";

/** Which parts the form has: a new quiz, questions for a round, tiebreak questions (no kinds of answer, no pictures). */
export type FormTarget = "quiz" | "questions" | "tiebreak";

/** Most standard rounds a new quiz's form offers. */
const QUIZ_ROUNDS_MOST = 10;

/** The form on screen, and the wishes it holds now. */
export interface WishForm {
  readonly element: HTMLElement;
  wishes(): QuizWishes;
}

/** The special rounds' ticks, each with its ⓘ: the creator's own words for the kind. */
function specialTicks(app: App, chosen: readonly SpecialChoice[]): { readonly element: HTMLElement; readonly value: () => SpecialChoice[] } {
  const ticks = SPECIALS.map((special) => {
    const name = app.t(`roundKind.${special}`);
    return { special, ...tick(app, name, chosen.includes(special), `data-ai-special-${special}`, { text: app.t(`roundKind.${special}Text`), name: app.t("ai.about", { name }) }) };
  });
  return { element: group(app.t("ai.specials"), ...ticks.map((one) => one.row)), value: () => ticks.filter((one) => one.box.checked).map((one) => one.special) };
}

/** What a form has room for: more questions of a round or of the tiebreak. */
export interface FormRoom {
  /** Most questions that can be asked for (a round has at most 50). */
  readonly questions: number;
  /** The number of questions shown first (tiebreak questions: what the quiz lacks); the last one chosen when left out. */
  readonly start?: number;
}

/** The numbers of the form: rounds and questions, time and points (a round's own time and points are kept). */
function sizeFields(app: App, target: FormTarget, start: KeptWishes, room: FormRoom): { readonly fields: HTMLElement[]; readonly read: () => Pick<QuizWishes, "rounds" | "perRound" | "seconds" | "points"> } {
  const { t } = app;
  const rounds = select(numbers(Array.from({ length: QUIZ_ROUNDS_MOST + 1 }, (_unused, n) => n)), String(Math.min(start.rounds, QUIZ_ROUNDS_MOST)), "data-ai-rounds");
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

/** The quiz's own name and language (a new quiz only). */
function quizFields(app: App, language: QuizLang): { readonly fields: HTMLElement[]; readonly read: () => Pick<QuizWishes, "name" | "language"> } {
  const { t } = app;
  const name = h("input", { type: "text", class: "quiz-input", maxlength: "80", autocomplete: "off", placeholder: t("ai.namePlaceholder"), "data-ai-name": "" });
  const choice = quizLanguageSelect(language, { class: "quiz-input quiz-ai-select", "data-ai-language": "" });
  return { fields: [field(t("ai.name"), name), field(t("ai.language"), choice)], read: () => ({ name: name.value, language: quizLang(choice.value) }) };
}

/** Keeps the choices a form shows — only those: the next window starts where it was left. */
function keep(app: App, target: FormTarget, now: QuizWishes): void {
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
    writeWishes(prefs, { ...shared, rounds: now.rounds, perRound: now.perRound, seconds: now.seconds, points: now.points, specials: now.specials });
  }
}

/** What a form is for, and what it has: its target, the language of its quiz, the room left and its status line. */
export interface FormSpec {
  /** A new quiz, questions for a round or tiebreak questions. */
  readonly target: FormTarget;
  /** The language of the quiz the questions are for (a new quiz asks for it). */
  readonly language: QuizLang;
  /** How many questions still fit. */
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
    keepOn: (element) => { element.addEventListener("change", () => { keep(app, target, wishes()); }); },
  };
}

/**
 * Builds the form of an AI window as a step of its own (questions for a round, tiebreak questions for a quiz).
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
