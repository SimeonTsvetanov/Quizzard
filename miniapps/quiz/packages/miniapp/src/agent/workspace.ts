// The real `Workspace` of the assistant's tools (agents SPEC §4a, PLAN AG-02): the creator's side of every call.
// Reading here; the changes in write.ts; what the parts share in desk.ts. It also asks the person with the app's own
// question before something is deleted (SPEC R2) — worded so that it is clear the ASSISTANT asks — and shows a quiz,
// a round or a question with the creator's own routes. Nothing is asked or shown over a game.
import { type MediaEntry, type Quiz, isApart } from "@simeonts/quizzard-quiz-core";
import { type ConfirmAnswer, type ConfirmAsk, type OpenTarget, type Workspace, type WriteOutcome, summaryOf } from "@simeonts/quizzard-quiz-agent-tools";
import type { Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { type MediaAct, withName } from "../i18n/agent.ts";
import { quizWords } from "../i18n/translate.ts";
import { fetchPictures } from "../screens/ai/pictures.ts";
import { shownRoundName } from "../screens/round-name.ts";
import { CONFIRM_WAIT_MS, CUT_WAIT_MS, type CallNote, type Desk, PICTURES_WAIT_MS, type WorkspaceParts, seen, startWait, storedQuiz } from "./desk.ts";
import { fetchClips, mediaOf, withWaits } from "./media.ts";
import { createQuiz, keepNewQuiz, removeQuiz, replaceQuiz } from "./write.ts";

export type { AgentServices, CallNote, WorkspaceParts } from "./desk.ts";

/** The workspace of one session: the tools' `Workspace`, and what a call left behind for the list of what was done. */
export interface CallWorkspace extends Workspace {
  /**
   * Starts a call: what the call before read is forgotten.
   * @param signal - the caller's own signal that it no longer wants the call
   */
  begin(signal?: AbortSignal): void;
  /** The person said no to the running call's question just now (not a "no" remembered from before). */
  readonly saidNo: boolean;
  /** Why the call running did not do its work, when the app knows. */
  readonly note: CallNote;
  /** What the call running did to a question's clip; `null` when nothing. */
  readonly act: MediaAct | null;
  /** The name of a quiz a call touched, by its id. */
  nameOf(quizId: string): string | undefined;
  /** What a cut that went on after its call came to when it did not work, once: the next call about the quiz says it. */
  takeLate(quizId: string): string | undefined;
  /** Keeps a new quiz whose pictures are fetched already (the inbox fetches them before its turn in the queue). */
  keepNew(quiz: Quiz, entries: readonly MediaEntry[], files: ReadonlyMap<string, Blob>): Promise<WriteOutcome>;
}

/** Nobody was asked, or nobody answered: noted for the list. */
function notAsked(desk: Desk): ConfirmAnswer {
  desk.note = "busy";
  return "busy";
}

/**
 * `Workspace.confirm`: the app's own question, asked for the assistant. A "no" is kept for the session — the same
 * thing is not asked about twice (SPEC R1) — and the question has a third way out, "Disconnect the assistant". It
 * closes by itself when the session ends, the caller cancels or nobody answers in time.
 */
async function confirm(desk: Desk, ask: ConfirmAsk): Promise<ConfirmAnswer> {
  const { app } = desk;
  const isOff = (): boolean => desk.isStopped() || app.signal.aborted || desk.callSignal?.aborted === true;
  // No question over a game, and none from an assistant that is no longer connected or no longer waits.
  if (isOff() || desk.keeper.isPlaying()) return notAsked(desk);
  const found = await storedQuiz(desk, ask.quizId);
  if (!found) return "gone";
  const { t } = app;
  const words = desk.words();
  let question = { title: withName(words.askQuiz, found.quiz.name.trim() === "" ? t("library.unnamed") : found.quiz.name), text: t("library.deleteText"), confirm: t("library.deleteConfirm") };
  if (ask.what === "round") {
    const round = found.quiz.rounds.find((one) => one.id === ask.roundId);
    if (!round) return "gone";
    const count = round.questions.length;
    question = isApart(round, app.env.registries.rounds)
      ? { title: words.askTiebreak, text: t("tiebreak.removeText", { count }), confirm: t("tiebreak.remove") }
      : { title: withName(words.askRound, shownRoundName(app, found.quiz, round)), text: t("round.deleteText", { count }), confirm: t("round.deleteConfirm") };
  }
  const key = ask.what === "round" ? `round:${ask.quizId}:${ask.roundId}` : `quiz:${ask.quizId}`;
  if (desk.declined.has(key)) {
    desk.note = "declined";
    return "no";
  }
  if (isOff() || desk.keeper.isPlaying()) return notAsked(desk);
  const wait = startWait(desk, desk.waits.confirm);
  const asked = app.context.shell.confirm({ ...question, cancel: t("cancel"), danger: true, other: { label: words.askDisconnect, run: desk.disconnect }, signal: wait.signal });
  // Raced with the wait: a host that does not close its question on the signal must not keep the call.
  const answer = await Promise.race([asked.catch(() => null), wait.aborted.then(() => null)]);
  wait.end();
  if (answer === null || wait.signal.aborted || isOff()) return notAsked(desk);
  if (answer) return "yes";
  desk.declined.add(key);
  desk.saidNo = true;
  desk.note = "declined";
  return "no";
}

/** `Workspace.open`: shows a quiz, a round or a question; `false` when the app cannot change its screen now. */
async function show(desk: Desk, target: OpenTarget): Promise<boolean> {
  const { app, keeper } = desk;
  if (desk.isStopped() || !(await storedQuiz(desk, target.quizId))) return false;
  const { quizId: quiz, roundId: round, questionId: question } = target;
  let route: Route = { screen: "quiz", quiz };
  if (question !== undefined) route = { screen: "editor", quiz, question };
  else if (round !== undefined) route = { screen: "round", quiz, round };
  // The workspace on a computer shows a quiz with one of its questions selected: that quiz is on show too.
  const isInWorkspace = (): boolean => route.screen === "quiz" && app.view.workspace !== null && "quiz" in app.route && app.route.quiz === quiz;
  const isOnShow = (): boolean => JSON.stringify(app.route) === JSON.stringify(route) || isInWorkspace();
  if (isOnShow()) return !keeper.isPlaying();
  if (!keeper.canMove()) return false;
  // A round after a round, a question after a question: in the same history entry, as the screen's own arrows do.
  const from: Route = app.route;
  const isStep = from.screen === route.screen && "quiz" in from && from.quiz === quiz;
  app.go(route, isStep ? "replace" : "push");
  await app.shown();
  return isOnShow();
}

/** What a tool reads: every quiz, and one quiz as it is now. */
function reading(desk: Desk): Pick<Workspace, "list" | "read"> {
  const { app } = desk;
  return {
    async list() {
      // The list reads the store: what was typed a moment ago is written first.
      await app.saver.flush().catch(() => undefined);
      const lines = await app.store.list();
      const quizzes = await Promise.all(lines.filter((line) => line.problem === undefined).map((line) => storedQuiz(desk, line.id)));
      return quizzes.flatMap((quiz) => (quiz ? [summaryOf({ quiz: seen(desk, quiz.quiz), isOpen: quiz.isOpen }, app.env.registries)] : []));
    },
    async read(quizId) {
      const found = await storedQuiz(desk, quizId);
      if (found) desk.bases.set(quizId, seen(desk, found.quiz));
      return found && withWaits(desk, found);
    },
  };
}

/**
 * The words for what an assistant leaves out, in the app's language.
 * @param app - the mounted creator
 */
export function namesOf(app: App): Workspace["names"] {
  return {
    get quiz() {
      return app.t("library.newName");
    },
    round: (number) => app.t("round.defaultName", { n: number }),
    tiebreak: async (language) => (await quizWords(language, app.lang)).words("tiebreak.name"),
  };
}

/**
 * Makes the workspace of a session.
 * @param app - the mounted creator
 * @param parts - the screen's keeper, the words, whether the session ended
 */
export function createWorkspace(app: App, parts: WorkspaceParts): CallWorkspace {
  const desk: Desk = {
    app, services: parts.services, keeper: parts.keeper, words: parts.words, isStopped: parts.isStopped, fetch: parts.fetch ?? fetchPictures, signal: parts.signal ?? app.signal,
    disconnect: parts.disconnect ?? ((): void => undefined), waits: { confirm: parts.waits?.confirm ?? CONFIRM_WAIT_MS, pictures: parts.waits?.pictures ?? PICTURES_WAIT_MS, cut: parts.waits?.cut ?? CUT_WAIT_MS },
    bases: new Map(), names: new Map(), declined: new Set(), callSignal: undefined, saidNo: false, note: null, act: null, keepUndo: parts.keepUndo, late: new Map(),
  };
  return {
    begin(signal) {
      desk.bases.clear();
      desk.note = null;
      desk.act = null;
      desk.saidNo = false;
      desk.callSignal = signal;
    },
    get note() {
      return desk.note;
    },
    get act() {
      return desk.act;
    },
    get saidNo() {
      return desk.saidNo;
    },
    nameOf: (quizId) => desk.names.get(quizId),
    takeLate(quizId) {
      const said = desk.late.get(quizId);
      desk.late.delete(quizId);
      return said;
    },
    ...reading(desk),
    replace: (quiz, pictures = []) => fetchClips(desk, quiz.id, replaceQuiz(desk, quiz, pictures)),
    create: (quiz, pictures = []) => fetchClips(desk, quiz.id, createQuiz(desk, quiz, pictures)),
    keepNew: (quiz, entries, files) => fetchClips(desk, quiz.id, keepNewQuiz(desk, quiz, { entries, files })),
    media: mediaOf(desk),
    remove: (quizId) => removeQuiz(desk, quizId),
    confirm: (ask) => confirm(desk, ask),
    open: (target) => show(desk, target),
    now: parts.now ?? ((): string => new Date().toISOString()),
    ids: app.env.ids,
    get language() {
      return app.lang;
    },
    names: namesOf(app),
  };
}
