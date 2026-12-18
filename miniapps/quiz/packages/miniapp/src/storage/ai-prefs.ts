// What the AI windows remember (screens/ai/): the person's last choices in a form and the assistant they
// give prompts to — each read back through a check, so a broken or hand-made value never reaches a form —
// and which job a prompt was last given for, so an answer shared back from another app goes to that job.
// The main entry, not the draft door: the eager AI buttons (screens/ai-door.ts) read the last job through this file.
import { MAX_SECONDS, MIN_SECONDS, type QuizLang, isQuizLang } from "@simeonts/quizzard-quiz-core";
import type { AnswerChoice, AudienceChoice, DifficultyChoice, QuizWishes, SpecialChoice } from "@simeonts/quizzard-quiz-core/draft";

/** The mini-app's own small preferences (contract `storage.prefs`). */
interface Prefs {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): boolean;
}

const WISHES = "ai.wishes";
const COUNT = "ai.count";
const ASSISTANT = "ai.assistant";
const LAST_JOB = "ai.lastJob";

export const AUDIENCES: readonly AudienceChoice[] = ["friends", "colleagues", "family", "children", "teens", "experts"];
export const DIFFICULTIES: readonly DifficultyChoice[] = ["easy", "medium", "hard", "mixed"];
export const ANSWERS: readonly AnswerChoice[] = ["open", "choice", "trueFalse"];
export const SPECIALS: readonly SpecialChoice[] = ["pyramid", "safe", "laugh", "task"];
export const PER_ROUND: readonly number[] = [3, 4, 5, 6, 7, 8, 10, 12, 15, 20];
export const NEW_QUESTIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];
/** Times per question the lists offer, in seconds; any other whole time from 5 s to 10 min is typed under "Custom…". */
export const SECONDS: readonly number[] = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 600];
export const POINTS: readonly number[] = [1, 2, 3, 5];
export const ASSISTANTS = ["chatgpt", "gemini", "claude", "other"] as const;
export type Assistant = (typeof ASSISTANTS)[number];

/** What a form remembers: everything but the quiz's own name and language. */
export type KeptWishes = Omit<QuizWishes, "name" | "language" | "ui">;

const DEFAULTS: KeptWishes = { topic: "", audience: "friends", difficulty: "medium", rounds: 3, perRound: 6, answers: ["open", "choice", "trueFalse"], seconds: 30, points: 1, specials: [], pictures: true, extra: "" };

/** One of the allowed values, else the fallback. */
function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((one) => one === value) ?? fallback;
}

/**
 * A time per question as the forms keep it: a whole number of seconds the quiz allows (5 s to 10 min), listed or typed.
 * @param value - the kept value
 */
export const isQuestionTime = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= MIN_SECONDS && value <= MAX_SECONDS;

/** The allowed values a stored list holds, or the fallback when it is no list. */
function someOf<T>(value: unknown, allowed: readonly T[], fallback: readonly T[]): T[] {
  return Array.isArray(value) ? allowed.filter((one) => value.includes(one)) : [...fallback];
}

/** A stored text, cut to a length. */
const text = (value: unknown): string => (typeof value === "string" ? value.slice(0, 300) : "");

/**
 * The last choices of the forms, each checked; what is missing or odd takes the default.
 * @param prefs - the mini-app's preferences
 */
export function readWishes(prefs: Prefs): KeptWishes {
  const kept = prefs.get<unknown>(WISHES, null);
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return DEFAULTS;
  const raw = kept as Record<string, unknown>;
  const answers = someOf(raw["answers"], ANSWERS, DEFAULTS.answers);
  return {
    topic: text(raw["topic"]),
    audience: oneOf(raw["audience"], AUDIENCES, DEFAULTS.audience),
    difficulty: oneOf(raw["difficulty"], DIFFICULTIES, DEFAULTS.difficulty),
    rounds: oneOf(raw["rounds"], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], DEFAULTS.rounds),
    perRound: oneOf(raw["perRound"], PER_ROUND, DEFAULTS.perRound),
    answers: answers.length > 0 ? answers : DEFAULTS.answers,
    seconds: isQuestionTime(raw["seconds"]) ? raw["seconds"] : DEFAULTS.seconds,
    points: oneOf(raw["points"], POINTS, DEFAULTS.points),
    specials: someOf(raw["specials"], SPECIALS, DEFAULTS.specials),
    pictures: typeof raw["pictures"] === "boolean" ? raw["pictures"] : DEFAULTS.pictures,
    extra: text(raw["extra"]),
  };
}

/**
 * Keeps the choices a form shows; what it does not show stays as it was (the questions form has no rounds).
 * @param prefs - the mini-app's preferences
 * @param shown - the choices of the fields on show
 */
export function writeWishes(prefs: Prefs, shown: Partial<KeptWishes>): void {
  prefs.set(WISHES, { ...readWishes(prefs), ...shown });
}

/** The last number of new questions asked for a round (a list of its own: 1 and 2 are not a round's size). */
export function readCount(prefs: Prefs): number {
  return oneOf(prefs.get<unknown>(COUNT, 5), NEW_QUESTIONS, 5);
}

/** Keeps the number of new questions. */
export function writeCount(prefs: Prefs, count: number): void {
  prefs.set(COUNT, count);
}

/** The assistant prompts are given to; ChatGPT until one is chosen. */
export function readAssistant(prefs: Prefs): Assistant {
  return oneOf(prefs.get<unknown>(ASSISTANT, "chatgpt"), ASSISTANTS, "chatgpt");
}

/** Keeps the chosen assistant. */
export function writeAssistant(prefs: Prefs, assistant: Assistant): void {
  prefs.set(ASSISTANT, assistant);
}

/** What the instructions asked for, as far as taking the answer needs it: its language and its pictures. */
export interface Asked {
  readonly language: QuizLang;
  readonly pictures: boolean;
  readonly rounds: number;
  readonly perRound: number;
  /** The instructions asked for tiebreak questions: a whole quiz's (since 0.43.0; older kept jobs have none), the tiebreak job's (0.47.0). */
  readonly tiebreak?: true;
}

/** The job a prompt was last given for: its kind, the quiz and round it was about, and what it asked. */
export interface LastJob {
  readonly kind: "quiz" | "round" | "questions" | "tiebreak" | "check";
  readonly quizId?: string;
  readonly roundId?: string;
  readonly asked?: Asked;
}

/** A stored `asked`, checked; `undefined` when it is not one. */
function askedOf(value: unknown): Asked | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const count = (one: unknown): number | undefined => (typeof one === "number" && Number.isInteger(one) && one >= 0 && one <= 50 ? one : undefined);
  const rounds = count(raw["rounds"]);
  const perRound = count(raw["perRound"]);
  if (!isQuizLang(raw["language"]) || typeof raw["pictures"] !== "boolean" || rounds === undefined || perRound === undefined) return undefined;
  return { language: raw["language"], pictures: raw["pictures"], rounds, perRound, ...(raw["tiebreak"] === true ? { tiebreak: true } : {}) };
}

/**
 * The job a prompt was last given for; a new quiz when none is known. A job of many rounds an older version kept ("rounds",
 * Write rounds with AI — DECISIONS 2026-12-13) is not known: as an "Add a round with AI" job it would expect the
 * pictures of all its rounds (code review 2026-12-13).
 */
export function readLastJob(prefs: Prefs): LastJob {
  const kept = prefs.get<unknown>(LAST_JOB, null);
  if (typeof kept !== "object" || kept === null) return { kind: "quiz" };
  const raw = kept as Record<string, unknown>;
  const kind = oneOf(raw["kind"], ["quiz", "round", "questions", "tiebreak", "check"] as const, "quiz");
  const asked = askedOf(raw["asked"]);
  if (raw["kind"] === "rounds" || (kind === "round" && asked !== undefined && asked.rounds > 1)) return { kind: "quiz" };
  const id = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);
  const quizId = id(raw["quizId"]);
  const roundId = id(raw["roundId"]);
  return { kind, ...(quizId === undefined ? {} : { quizId }), ...(roundId === undefined ? {} : { roundId }), ...(asked ? { asked } : {}) };
}

/** Keeps the job a prompt was just given for. */
export function writeLastJob(prefs: Prefs, job: LastJob): void {
  prefs.set(LAST_JOB, job);
}
