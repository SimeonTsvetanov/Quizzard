// What the AI jobs (ai/jobs.ts, ai/rounds-job.ts, ai/tiebreak-job.ts, ai/check.ts) share when they take an
// assistant's answer: reading the pasted text, whether the quiz is still open, fetching the pictures it names (a hero
// does its magic at the counter meanwhile, pictures-wait.ts),
// the rules text of special rounds, a free quiz name, keeping the fetched files, and the tiebreak questions a
// quiz must bring (counted, put in, topped up, taken back by Undo). A job that is stopped (its window closed)
// changes nothing.
import { type Env, type MediaEntry, type Question, type Quiz, ROUND_NAME_MAX, type Registries, type Round, TIEBREAK_AI, addQuestion, addTiebreak, cut, fillTiebreak, isApart, isQuestionReady, removeTiebreak, shootoutQuestions, tiebreakOf } from "@simeonts/quizzard-quiz-core";
import { type DraftIssue, type PendingPicture, type QuizWishes, picturesNeeded, readPasted } from "@simeonts/quizzard-quiz-core/draft";
import type { Asked } from "../../storage/ai-prefs.ts";
import type { App } from "../../app/state.ts";
import { quizWords } from "../../i18n/translate.ts";
import { givenRules } from "../round-rules.ts";
import { fetchPictures } from "./pictures.ts";
import { picturesWait } from "./pictures-wait.ts";
import type { AiWindow } from "./window.ts";

/** Fetched pictures: their descriptions, their files and the names Commons does not have. */
export interface Fetched {
  readonly entries: readonly MediaEntry[];
  readonly files: ReadonlyMap<string, Blob>;
  readonly issues: readonly DraftIssue[];
}

/** The words for what a draft leaves out. */
export function draftOptions(app: App): { now: string; language: string; quizName: string; roundName: (n: number) => string } {
  return { now: new Date().toISOString(), language: app.lang, quizName: app.t("library.newName"), roundName: (n) => app.t("round.defaultName", { n }) };
}

/** The refusal of a form that asks for nothing. */
export function nothingChosen(app: App, wishes: QuizWishes): string | null {
  return wishes.rounds === 0 && wishes.specials.length === 0 ? app.t("ai.nothing") : null;
}

/** The open quiz, when it is still the one a job is for; else the window says it changed. */
export function stillOpen(app: App, window: AiWindow, quizId: string, roundId?: string): NonNullable<App["current"]> | undefined {
  if (window.signal.aborted) return undefined;
  const latest = app.current;
  if (latest?.quiz.id === quizId && (roundId === undefined || latest.quiz.rounds.some((round) => round.id === roundId))) return latest;
  window.say(app.t("ai.gone"), true);
  return undefined;
}

/** Reads the pasted text as a draft; says why not when it cannot. */
export function pasted(app: App, window: AiWindow): Readonly<Record<string, unknown>> | undefined {
  const read = readPasted(window.field.value);
  if (read.ok) return read.draft;
  const words = { empty: "ai.empty", "no-json": "ai.noJson", broken: "ai.broken", "too-long": "ai.tooLong" } as const;
  // A cut answer: the next part the person pastes is joined on to what the field holds (it is kept).
  if (read.reason === "cut") window.say(read.parts > 1 ? app.t("ai.cutMore", { parts: read.parts }) : app.t("ai.cut"), true);
  else window.say(app.t(words[read.reason]), true);
  window.field.focus();
  return undefined;
}

/** Fetches the pictures a draft named; `undefined` when it could not (the window says why) or the window was closed. */
export async function pictures(app: App, window: AiWindow, list: readonly PendingPicture[], usedBytes: number): Promise<Fetched | undefined> {
  if (list.length === 0) return { entries: [], files: new Map(), issues: [] };
  window.say("");
  const wait = picturesWait(app, window);
  const outcome = await fetchPictures(list, usedBytes, window.signal, (done, count) => { wait.step(done, count); }).finally(() => { wait.end(); });
  if (window.signal.aborted) return undefined;
  if (outcome.ok) {
    window.say("");
    return outcome;
  }
  if (outcome.reason === "stopped") return undefined;
  const words = { offline: "ai.picturesOffline", busy: "ai.picturesBusy", space: "notSaved" } as const;
  window.say(app.t(words[outcome.reason]), true);
  return undefined;
}

/** The rules text every special round is given, in the language the quiz is played in, where it has none. */
export async function withRules(app: App, rounds: readonly Round[], language: string): Promise<Round[]> {
  const lang = language === "bg" ? "bg" : "en";
  return Promise.all(rounds.map(async (round) => {
    if ((round.rules ?? "") !== "") return round;
    const rules = await givenRules(round, lang, app.env.registries);
    return rules === undefined ? round : { ...round, rules };
  }));
}

/** A name no quiz of the library has: the quiz's own, or "… 2", "… 3". */
export function freeName(app: App, name: string): string {
  const lines = app.library === null || app.library === "error" ? [] : app.library;
  const taken = new Set(lines.map((line) => line.name));
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) {
    if (!taken.has(`${name} ${String(n)}`)) return `${name} ${String(n)}`;
  }
}

/** Puts fetched pictures in the open quiz's storage and its media list; the quiz itself is changed by the caller. */
export async function keepFiles(app: App, quizId: string, files: ReadonlyMap<string, Blob>): Promise<void> {
  for (const [id, blob] of files) {
    await app.store.putMedia(quizId, id, blob);
    app.media.add(id, blob);
  }
}

/** The media list with the fetched pictures added. */
export function withFetched(media: readonly MediaEntry[], fetched: Fetched, add: (list: readonly MediaEntry[], entry: MediaEntry) => readonly MediaEntry[]): readonly MediaEntry[] {
  return fetched.entries.reduce<readonly MediaEntry[]>((list, entry) => add(list, entry), media);
}

/**
 * Too few pictures for what the instructions asked (fewer than half the number they required): the issue that
 * says so, for the assistant — or nothing when pictures were not asked, or the person takes the answer as it is.
 * @param asked - what the instructions asked (from this window, or kept with the job a shared answer comes back to)
 * @param target - what was asked for
 * @param found - pictures the answer names
 */
export function pictureShortfall(asked: Asked | undefined, target: "quiz" | "rounds" | "questions", found: number): DraftIssue | undefined {
  if (asked?.pictures !== true) return undefined;
  const needed = picturesNeeded({ target, rounds: asked.rounds, perRound: asked.perRound });
  return found * 2 < needed ? { level: "error", path: "", code: "pictures-missing", values: { found, needed } } : undefined;
}

/**
 * Too few tiebreak questions for what the whole quiz's instructions asked (exactly 5, TIEBREAK-PLAN §3.4): the
 * issue that says so, for the assistant — or nothing when they were not asked (an answer pasted without the
 * instructions, or kept from an older job) or the quiz has 5 or more that can be played.
 * @param asked - what the instructions asked
 * @param quiz - the quiz the answer makes
 * @param registries - which round kinds stand apart
 */
export function tiebreakShortfall(asked: Asked | undefined, quiz: Quiz, registries: Registries): DraftIssue | undefined {
  if (asked?.tiebreak !== true) return undefined;
  const round = tiebreakOf(quiz, registries.rounds);
  const found = round ? shootoutQuestions(round).length : 0;
  return found < TIEBREAK_AI ? { level: "error", path: "tiebreak", code: "tiebreak-missing", values: { expected: TIEBREAK_AI, found } } : undefined;
}

/**
 * The quiz taken as it is although its tiebreak questions are short: the tiebreak — made when none came — is
 * topped up with empty Number questions to 5, so "Play anyway" lists what the author still has to write.
 * @param quiz - the quiz the answer makes
 * @param name - the tiebreak's name, in the quiz's language
 * @param env - gives the ids and the registries
 */
export function withTiebreakTopUp(quiz: Quiz, name: string, env: Env): Quiz {
  let made = tiebreakOf(quiz, env.registries.rounds) ? quiz : addTiebreak(quiz, name, env);
  const round = tiebreakOf(made, env.registries.rounds);
  if (!round) return made;
  for (let count = round.questions.length; count < TIEBREAK_AI; count += 1) made = addQuestion(made, round.id, {}, env);
  return made;
}

/**
 * The rounds with the tiebreak named in the quiz's language: the draft is read before that language is
 * known (the instructions' language wins over the answer's), so the reader's name is replaced here.
 * @param rounds - the quiz's rounds
 * @param name - the tiebreak's name, in the quiz's language
 * @param registries - which round kinds stand apart
 */
export function withTiebreakName(rounds: readonly Round[], name: string, registries: Registries): Round[] {
  return rounds.map((round) => (isApart(round, registries.rounds) ? { ...round, name: cut(name, ROUND_NAME_MAX) } : round));
}

/**
 * What a job's instructions ask, to be kept: its language, pictures and whether they asked for tiebreak questions.
 * @param wishes - the choices the prompt is made from (`perRound`: the number of questions of the tiebreak job)
 * @param tiebreak - whether the prompt asks for tiebreak questions (a whole quiz's always; new rounds' while the quiz lacks some)
 */
export function askedFrom(wishes: { readonly language: "en" | "bg"; readonly pictures: boolean; readonly rounds: number; readonly perRound: number }, tiebreak = false): Asked {
  return { language: wishes.language, pictures: wishes.pictures, rounds: wishes.rounds, perRound: wishes.perRound, ...(tiebreak ? { tiebreak: true } : {}) };
}

/**
 * The tiebreak's name in a quiz's language.
 * @param app - the mounted creator
 * @param language - the quiz's language
 */
export async function tiebreakName(app: App, language: string): Promise<string> {
  return (await quizWords(language, app.lang)).words("tiebreak.name");
}

/**
 * Too few new tiebreak questions for what the instructions of new rounds or of the tiebreak job asked: the
 * issue that says so, for the assistant — or nothing when none were asked or enough came.
 * @param asked - what the instructions asked (`tiebreak`: they asked for tiebreak questions)
 * @param expected - how many were asked for (the job knows: what the quiz lacks, or the number chosen)
 * @param added - the new tiebreak questions the answer brings
 */
export function newTiebreakShortfall(asked: Asked | undefined, expected: number, added: readonly Question[]): DraftIssue | undefined {
  const found = added.filter(isQuestionReady).length;
  if (asked?.tiebreak !== true || expected <= 0 || found >= expected) return undefined;
  return { level: "error", path: "tiebreak", code: "tiebreak-few", values: { expected, found } };
}

/**
 * The quiz with an answer's new tiebreak questions in its tiebreak (its empty ones filled first, one made when
 * it has none) and — taken as it is although they were short — topped up to 5 with empty Number questions.
 * @param quiz - the quiz
 * @param added - the new tiebreak questions
 * @param name - the name of a new tiebreak, in the quiz's language
 * @param isTopUp - the person took the answer as it is
 * @param env - gives the ids and the registries
 */
export function withNewTiebreak(quiz: Quiz, added: readonly Question[], name: string, isTopUp: boolean, env: Env): Quiz {
  const filled = fillTiebreak(quiz, added, name, env);
  return isTopUp ? withTiebreakTopUp(filled, name, env) : filled;
}

/**
 * Undo of a job that changed the tiebreak: the tiebreak as it was before, or none when the quiz had none.
 * @param quiz - the quiz now
 * @param before - the tiebreak before the job
 * @param registries - which round kinds stand apart
 */
export function withTiebreakBack(quiz: Quiz, before: Round | undefined, registries: Registries): Quiz {
  if (!before) return removeTiebreak(quiz, registries);
  const now = tiebreakOf(quiz, registries.rounds);
  return { ...quiz, rounds: now ? quiz.rounds.map((round) => (round === now ? before : round)) : [...quiz.rounds, before] };
}
