// The player's views with "Play online" in them (online ARCHITECTURE §2 `views`): the teams screen is the lobby while
// the room waits for its teams, a question the phones answer gets the row of who has answered on a live stage, and the
// reveal of such a question — or its round's score screen while an answer waits for a mark — is the host's marking
// (marking-stage.ts). Every other view, and these outside an online
// game, are the player's own, untouched.
import { type DrawnView, type PlayerExtension, type ViewContext, type ViewEntry, h, roundIds } from "@simeonts/quizzard-quiz-player/kit";
import { onlineOf } from "../game/model.ts";
import { fill, hostWords } from "../i18n/index.ts";
import { answeredRow } from "./answered.ts";
import { TEAMS_SCREEN } from "./face.ts";
import type { HostUi } from "./host-ui.ts";
import { lobbyPanel, lobbyStage } from "./lobby.ts";
import { type QuizMemo, withMarking } from "./marking-stage.ts";

/** The registry of views a player draws from (`PlayerExtension.views`' argument). */
export type Views = Parameters<NonNullable<PlayerExtension["views"]>>[0];

/** The views of the screens on which the phones answer: a question's own, a Golden pyramid's (all of a round at once). */
const ASKING_VIEWS: ReadonlySet<string> = new Set(["question", "pyramid"]);

/**
 * The views the host marks on: a question's reveal and a round's score entry (the player's `STANDARD_SCREENS.answer` and
 * `.score`).
 */
const MARKING_VIEWS: ReadonlySet<string> = new Set(["answer", "score"]);

/** The "Answers" divider before a round's answers (the player's `answersView`). */
const ANSWERS_VIEW = "answers";

/** Whether a game is online and in its lobby. */
function isLobby(context: Pick<ViewContext, "state">): boolean {
  return onlineOf(context.state)?.phase === "lobby";
}

/** The teams screen: the lobby while the room waits (drawn again when it starts or ends), else the player's own. */
function withLobby(entry: ViewEntry, ui: HostUi): ViewEntry {
  return {
    ...entry,
    stage: (context) => (isLobby(context) ? lobbyStage(context, ui) : entry.stage(context)),
    panel: (context) => (isLobby(context) ? lobbyPanel(context, ui) : (entry.panel?.(context) ?? null)),
    structure: (state) => (onlineOf(state)?.phase === "lobby" ? "online-lobby" : (entry.structure?.(state) ?? "")),
  };
}

/**
 * A view with the row of who has answered at its foot, kept in step by the view's own sync. The row takes its room from
 * the view, so the view is fitted again whenever the row comes, goes or changes its teams.
 */
function withRow(view: DrawnView, context: ViewContext): DrawnView {
  const row = answeredRow(context.env, context.state);
  view.element.append(row.element);
  const sync = view.sync;
  return { ...view, sync: (state) => { sync?.(state); if (row.sync(state)) view.layout?.(); } };
}

/** A screen the phones answer on: the row on a live stage (the host's and the room's), never in a preview. */
function withAnswered(entry: ViewEntry): ViewEntry {
  return {
    ...entry,
    stage: (context) => {
      const view = entry.stage(context);
      return context.isLive && onlineOf(context.state) !== undefined ? withRow(view, context) : view;
    },
  };
}

/** The line that names the round after the answers: its name or "Round 3/4", its questions in brackets; or "the last round". */
function nextRoundLine(context: ViewContext): string {
  const { env, state, round } = context;
  const words = hostWords(env.lang);
  const ids = roundIds(state);
  const at = round === undefined ? -1 : ids.indexOf(round.id);
  const next = at === -1 ? undefined : env.file.quiz.rounds.find((each) => each.id === ids[at + 1]);
  if (next === undefined) return words.answersLast;
  const count = next.questions.length;
  const name = next.name.trim() === "" ? fill(words.roundNumbered, { no: at + 2, of: ids.length }) : next.name.trim();
  const questions = fill(new Intl.PluralRules(env.lang).select(count) === "one" ? words.questionsOne : words.questionsOther, { n: count });
  return fill(words.answersNext, { round: count === 0 ? name : `${name} (${questions})` });
}

/**
 * "Answers" before a round's answers: in an online game its line says the round is over — no team holds a pen — and a
 * second line names the round that comes after the answers.
 */
function withRoundOver(entry: ViewEntry): ViewEntry {
  return {
    ...entry,
    stage: (context) => {
      const view = entry.stage(context);
      const sub = onlineOf(context.state) === undefined ? null : view.element.querySelector(".qp-sub");
      if (sub !== null) {
        sub.textContent = hostWords(context.env.lang).answersSub;
        sub.after(h("p", { class: "qp-sub", "data-next-round": "" }, nextRoundLine(context)));
      }
      return view;
    },
    structure: (state) => `${onlineOf(state) === undefined ? "" : "online:"}${entry.structure?.(state) ?? ""}`,
  };
}

/**
 * Returns the player's views with "Play online" in them; the registry handed in stays as it is.
 * @param views - the player's registry
 * @param ui - the page's QR code and marks, and (in the host's window) the way a choice changes the game
 */
export function onlineViews(views: Views, ui: HostUi): Views {
  const wrapped = new WeakMap<ViewEntry, ViewEntry>();
  const memo: QuizMemo = { quiz: undefined };
  const wrap = (entry: ViewEntry): ViewEntry => {
    const known = wrapped.get(entry);
    if (known !== undefined) return known;
    let made = entry;
    if (entry.id === TEAMS_SCREEN) made = withLobby(entry, ui);
    else if (ASKING_VIEWS.has(entry.id)) made = withAnswered(entry);
    else if (MARKING_VIEWS.has(entry.id)) made = withMarking(entry, ui, memo);
    else if (entry.id === ANSWERS_VIEW) made = withRoundOver(entry);
    wrapped.set(entry, made);
    return made;
  };
  return {
    register: (entry) => { views.register(entry); },
    get: (id) => {
      const entry = views.get(id);
      return entry === undefined ? undefined : wrap(entry);
    },
    has: (id) => views.has(id),
    list: () => views.list().map(wrap),
  };
}
