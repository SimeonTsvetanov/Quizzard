// The shapes of the catalogue (docs/agents/SPEC.md §4a, §4c): a tool, its answer, and the `Workspace` — the only way
// a tool reads or changes anything. The creator gives the real workspace (its open quiz, its store, its sheets); the
// tests give the fake one (fake.ts). Everything here is plain data and functions: no DOM, no storage, no clock.
import type { IdSource, MediaEntry, Quiz, QuizLang, Registries } from "@simeonts/quizzard-quiz-core";
import type { DraftIssue, PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import type { WorkspaceMedia } from "./media-types.ts";

/** Any value JSON can hold: what a tool's `data` and a schema are made of. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

/** A JSON object. */
export type JsonObject = Readonly<Record<string, Json>>;

/** A tool's refusal: nothing was changed, and `text` says why in a sentence an assistant can act on (SPEC R4). */
export interface Failure {
  readonly ok: false;
  readonly text: string;
}

/** What a tool answers: `text` is always there; `data` is compact JSON (ids, texts, counts), never media bytes. */
export type ToolResult = { readonly ok: true; readonly text: string; readonly data?: Json } | Failure;

/** What a door tells the assistant's host about a tool (WebMCP annotations, MCP hints). */
export interface ToolHints {
  /** The tool changes nothing, in the quiz or on the screen. */
  readonly readOnly: boolean;
  /** The tool may ask the person in the app before it does its work (SPEC R2). */
  readonly asksPerson: boolean;
  /** The answer holds text a person typed: untrusted for the assistant (SPEC R6). */
  readonly returnsUserText: boolean;
}

/** One property of a tool's input: a JSON Schema with its description (at most 150 characters). */
export type PropertySchema = JsonObject & { readonly description: string };

/** A tool's input as JSON Schema: an object whose every property is described. Plain data: a door can send it as it is. */
export interface InputSchema {
  readonly type: "object";
  readonly properties: Readonly<Record<string, PropertySchema>>;
  readonly required: readonly string[];
  readonly additionalProperties: false;
}

/** What a tool needs beside the workspace: the registries of question kinds, answer types and round kinds. */
export interface ToolEnv {
  readonly registries: Registries;
}

/** One tool of the catalogue. */
export interface Tool {
  /** The name an assistant calls it by: lower case with underscores, at most 30 characters. */
  readonly name: string;
  /** A few words for a list of tools a person reads. */
  readonly title: string;
  /** What it does and when to use it, for the assistant: at most 500 characters, never text a person typed. */
  readonly description: string;
  readonly inputSchema: InputSchema;
  readonly hints: ToolHints;
  /**
   * Runs the tool. The input is checked here, whatever the schema says; a refusal changes nothing.
   * @param input - what the assistant sent (anything)
   * @param workspace - the app's side
   * @param env - the registries; the app's shared ones when left out
   */
  run(input: unknown, workspace: Workspace, env?: ToolEnv): Promise<ToolResult>;
}

/** A quiz as a list shows it. */
export interface QuizSummary {
  readonly id: string;
  readonly name: string;
  readonly language: string;
  /** ISO 8601. */
  readonly updatedAt: string;
  /** The quiz is the one open in the creator: the person sees its changes at once. */
  readonly isOpen: boolean;
  /** Played rounds (the tiebreak is not counted). */
  readonly rounds: number;
  /** Questions, the tiebreak's included. */
  readonly questions: number;
  /** Questions that are not finished. */
  readonly unfinished: number;
}

/** A quiz as the workspace holds it: the quiz, the descriptions of its files (never their bytes) and whether it is open. */
export interface StoredQuiz {
  readonly quiz: Quiz;
  readonly media: readonly MediaEntry[];
  readonly isOpen: boolean;
  /**
   * Why a free clip the quiz names is not being fetched right now, by `<questionId>:<place>` — what the quiz itself
   * does not hold: the app waits to try again (`busy`, `offline`, `space`, `quiz-full`, `failed`), waits for the
   * person's yes (`tap`), or has not been asked for it in this visit (`idle`). A place that is not named is being fetched.
   */
  readonly clipWaits?: Readonly<Record<string, string>>;
}

/**
 * What became of a change. `gone`: the quiz is no longer there. `busy`: the app cannot take a change now (a game is
 * on, another change runs). `offline` / `space`: the pictures could not be fetched or kept. `slow`: fetching them took
 * too long. `pictures`: some pictures do not exist — each is an issue in the draft's words. After anything but `ok: true`, nothing was changed.
 */
export type WriteOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "gone" | "busy" | "offline" | "space" | "slow" }
  | { readonly ok: false; readonly reason: "pictures"; readonly issues: readonly DraftIssue[] };

/** What the person is asked before it is deleted: a round of a quiz, or the whole quiz. */
export type ConfirmAsk = { readonly what: "quiz"; readonly quizId: string } | { readonly what: "round"; readonly quizId: string; readonly roundId: string };

/**
 * What became of asking the person. `yes` / `no`: they answered (a "no" stands for the rest of the session: the app
 * does not ask about the same thing again). `busy`: nobody was asked, or nobody answered — a game is on, the session
 * ended, the question could not be shown, or it got no answer in time. `gone`: what was to be deleted is not there.
 */
export type ConfirmAnswer = "yes" | "no" | "busy" | "gone";

/** What the app is asked to show: a quiz, one of its rounds or one question. */
export interface OpenTarget {
  readonly quizId: string;
  readonly roundId?: string;
  readonly questionId?: string;
}

/** The words for what an assistant leaves out, in the app's language. */
export interface WorkspaceNames {
  /** The name of a quiz without one. */
  readonly quiz: string;
  /** The name of a round without one; `number` counts the played rounds from 1. */
  round(number: number): string;
  /** The tiebreak's name in a quiz's language (the creator loads that language's words). */
  tiebreak(language: string): Promise<string>;
}

/** The app's side of every tool: the one way a tool reads, changes, asks or shows anything. */
export interface Workspace {
  /** Every quiz on the device, the newest change first. */
  list(): Promise<readonly QuizSummary[]>;
  /** A quiz with the descriptions of its files; `undefined` when there is none of this id. */
  read(quizId: string): Promise<StoredQuiz | undefined>;
  /**
   * Puts a changed quiz in the place of the one with its id — on the screen when it is the open one, in the store
   * otherwise — and fetches the pictures it newly points at (their media ids are already in the quiz). Media no
   * question points at any more is the workspace's to drop.
   * @param quiz - the whole quiz after the change
   * @param pictures - pictures to fetch first; when one cannot be had, nothing is changed
   */
  replace(quiz: Quiz, pictures?: readonly PendingPicture[]): Promise<WriteOutcome>;
  /**
   * Keeps a new quiz (it is not opened: `open` does that).
   * @param quiz - the new quiz
   * @param pictures - pictures to fetch first; when one cannot be had, nothing is kept
   */
  create(quiz: Quiz, pictures?: readonly PendingPicture[]): Promise<WriteOutcome>;
  /** Deletes a quiz with its files. The tool has asked the person first (`confirm`). */
  remove(quizId: string): Promise<WriteOutcome>;
  /** Asks the person in the app, with the app's own sheet; closing it is a "no". Only `yes` allows the delete. */
  confirm(ask: ConfirmAsk): Promise<ConfirmAnswer>;
  /** Shows a quiz, a round or a question on the person's screen; `false` when the app cannot now (a game is on). */
  open(target: OpenTarget): Promise<boolean>;
  /** Everything about audio and video. */
  readonly media: WorkspaceMedia;
  /** The current time, ISO 8601. */
  now(): string;
  /** New ids for quizzes, rounds, questions, options and media. */
  readonly ids: IdSource;
  /** The app's language: the language of a new quiz that names none. */
  readonly language: QuizLang;
  readonly names: WorkspaceNames;
}
