// The real `Workspace` of the assistant's tools (agents SPEC §4a, PLAN AG-02): the creator's side of every call.
// Reading here; the changes in write.ts; what the parts share in desk.ts. It also asks the person with the app's own
// question before something is deleted (SPEC R2) — worded so that it is clear the ASSISTANT asks — and shows a quiz,
// a round or a question with the creator's own routes. Nothing is asked or shown over a game.
import { isApart } from "@simeonts/quizzard-quiz-core";
import { type ConfirmAsk, type OpenTarget, type Workspace, summaryOf } from "@simeonts/quizzard-quiz-agent-tools";
import type { Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { withName } from "../i18n/agent.ts";
import { quizWords } from "../i18n/translate.ts";
import { fetchPictures } from "../screens/ai/pictures.ts";
import { shownRoundName } from "../screens/round-name.ts";
import { type CallNote, type Desk, type WorkspaceParts, seen, storedQuiz } from "./desk.ts";
import { createQuiz, removeQuiz, replaceQuiz } from "./write.ts";

export type { AgentServices, CallNote, WorkspaceParts } from "./desk.ts";

/** The workspace of one session: the tools' `Workspace`, and what a call left behind for the list of what was done. */
export interface CallWorkspace extends Workspace {
  /** Starts a call: what the call before read is forgotten. */
  begin(): void;
  /** Why the call running did not do its work, when the app knows. */
  readonly note: CallNote;
  /** The name of a quiz a call touched, by its id. */
  nameOf(quizId: string): string | undefined;
}

/** `Workspace.confirm`: the app's own question, asked for the assistant. */
async function confirm(desk: Desk, ask: ConfirmAsk): Promise<boolean> {
  const { app } = desk;
  // No question over a game, and none from an assistant that is no longer connected.
  if (desk.isStopped() || desk.keeper.isPlaying()) return false;
  const found = await storedQuiz(desk, ask.quizId);
  if (!found) return false;
  const { t } = app;
  const words = desk.words();
  let question = { title: withName(words.askQuiz, found.quiz.name.trim() === "" ? t("library.unnamed") : found.quiz.name), text: t("library.deleteText"), confirm: t("library.deleteConfirm") };
  if (ask.what === "round") {
    const round = found.quiz.rounds.find((one) => one.id === ask.roundId);
    if (!round) return false;
    const count = round.questions.length;
    question = isApart(round, app.env.registries.rounds)
      ? { title: words.askTiebreak, text: t("tiebreak.removeText", { count }), confirm: t("tiebreak.remove") }
      : { title: withName(words.askRound, shownRoundName(app, found.quiz, round)), text: t("round.deleteText", { count }), confirm: t("round.deleteConfirm") };
  }
  const isAgreed = await app.context.shell.confirm({ ...question, cancel: t("cancel"), danger: true });
  if (!isAgreed) desk.note = "declined";
  return isAgreed && !app.signal.aborted && !desk.isStopped();
}

/** `Workspace.open`: shows a quiz, a round or a question; `false` when the app cannot change its screen now. */
async function show(desk: Desk, target: OpenTarget): Promise<boolean> {
  const { app, keeper } = desk;
  if (desk.isStopped() || !(await storedQuiz(desk, target.quizId))) return false;
  const { quizId: quiz, roundId: round, questionId: question } = target;
  let route: Route = { screen: "quiz", quiz };
  if (question !== undefined) route = { screen: "editor", quiz, question };
  else if (round !== undefined) route = { screen: "round", quiz, round };
  const isOnShow = (): boolean => JSON.stringify(app.route) === JSON.stringify(route);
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
      return found;
    },
  };
}

/** The words for what an assistant leaves out, in the app's language. */
function namesOf(app: App): Workspace["names"] {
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
  const desk: Desk = { app, services: parts.services, keeper: parts.keeper, words: parts.words, isStopped: parts.isStopped, fetch: parts.fetch ?? fetchPictures, bases: new Map(), names: new Map(), note: null };
  return {
    begin() {
      desk.bases.clear();
      desk.note = null;
    },
    get note() {
      return desk.note;
    },
    nameOf: (quizId) => desk.names.get(quizId),
    ...reading(desk),
    replace: (quiz, pictures = []) => replaceQuiz(desk, quiz, pictures),
    create: (quiz, pictures = []) => createQuiz(desk, quiz, pictures),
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
