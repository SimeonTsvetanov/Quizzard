// The marking in the game (online SPEC O6, B6, §4b; ARCHITECTURE §6 steps 7–9; screens H4a, H4b, H5a–H5c): the answer
// slide of a question the phones answered becomes the marking view, and so does a round's score screen while one of its
// questions has an answer to mark (a round with its answers together, or a jump past the answer slides). With one screen the host marks on the stage (the room
// sees it, without the keys' line); with the audience's window open the host marks in the panel — the card with the keys'
// line, beside the room's card — while the big screen, and the panel's preview of it, says "The quizmaster is checking the
// answers" until nothing waits, then shows the points. A tap is a `mark` of the online game; the view follows the game.
import { type DrawnView, type PlayEnv, type SoloQuiz, type ViewContext, type ViewEntry, h, playedRounds, soloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import { markOfGroup } from "../game/marking.ts";
import { onlineOf } from "../game/model.ts";
import { hostWords } from "../i18n/index.ts";
import type { HostUi } from "./host-ui.ts";
import { inviteButtons } from "./invite.ts";
import { takesLateTeam } from "./invite-model.ts";
import { pinGroups } from "./lobby-model.ts";
import type { MarkingParts } from "./marking.ts";
import { gameMarking, markingKey } from "./marking-game.ts";
import type { MarkingModel, MarkingTeam } from "./marking-model.ts";
import { type MarkingView, type RoomFacts, checkingStage, markingCard, markingStage, roomCard } from "./marking-view.ts";
import { teamFigure } from "./parts.ts";

/** The quiz as the solo moves read it, once per game (as the player's own views build it: the stage's language). */
const QUIZZES = new WeakMap<PlayEnv, SoloQuiz>();

/**
 * Returns the quiz of a player's game as the solo moves read it.
 * @param env - the player's environment
 */
export function quizOf(env: PlayEnv): SoloQuiz {
  const known = QUIZZES.get(env);
  if (known !== undefined) return known;
  const made = soloQuiz(env.file.quiz, env.lang);
  QUIZZES.set(env, made);
  return made;
}

/**
 * The quiz of the game one player's online views last drew: a view's `structure` is read with the game alone, and which
 * question a score screen marks needs the quiz. Empty until a view of the game was drawn.
 */
export interface QuizMemo {
  quiz: SoloQuiz | undefined;
}

/** The marking's key, with the quiz noted for the views' structure. */
function keyOf(context: ViewContext, memo: QuizMemo): string | null {
  memo.quiz = quizOf(context.env);
  return markingKey(context.state, memo.quiz);
}

/** "Round 2/5 · History", as the stage's kicker reads (the rounds played that have questions). */
function kickerOf(env: PlayEnv, roundId: string | undefined): string {
  const played = playedRounds(env.file.quiz).filter((round) => round.questions.length > 0);
  const at = played.findIndex((round) => round.id === roundId);
  const round = played[at];
  return round === undefined ? "" : `${env.labels.round} ${String(at + 1)}/${String(played.length)} · ${round.name}`;
}

/** The marking of the reveal on show, or `null`. */
function modelOf(env: PlayEnv, state: ViewContext["state"]): MarkingModel | null {
  return gameMarking(state, { quiz: quizOf(env), labels: env.labels }, kickerOf(env, state.screens[state.index]?.roundId));
}

/** A team's hero head before its name (the player's `.qp-head`); `null` while the heroes are on their way. */
function headOf(env: PlayEnv, team: MarkingTeam): HTMLElement | null {
  const figure = teamFigure(env, team.hero, team.colour);
  return figure === null ? null : h("span", { class: "qp-head" }, figure);
}

/** The view's words and heads; in the host's window also what a tap and Undo do. */
function partsOf(env: PlayEnv, ui: HostUi, q: string): MarkingParts {
  const words = hostWords(env.lang);
  const head = (team: MarkingTeam): HTMLElement | null => headOf(env, team);
  const act = ui.act;
  if (act === undefined) return { words, head, mark: ui.mark };
  return {
    words, head, mark: ui.mark,
    onMark: (group, right, text) => {
      const action = markOfGroup(q, group, right, text);
      if (action !== null) act(action);
    },
    onUndo: () => { act({ type: "undoMark" }); },
  };
}

/** A drawn marking that follows the game on its sync. */
function following(env: PlayEnv, view: MarkingView): DrawnView {
  return { element: view.element, sync: (state) => {
    const model = modelOf(env, state);
    if (model !== null) view.update(model);
  } };
}

/** The view the audience sees, and the panel's preview of it: what it shows now, drawn into one element. */
function watched(env: PlayEnv, model: MarkingModel, ui: HostUi): { element: HTMLElement; update: (model: MarkingModel) => void } {
  if (model.left > 0) {
    const element = checkingStage(model, { words: hostWords(env.lang), figure: (team) => teamFigure(env, team.hero, team.colour) });
    return { element, update: () => undefined };
  }
  // Read only: no intents, so no Undo; the rows have given way to the points, or are all the app's.
  return markingStage(model, { ...partsOf(env, { ...(ui.mark === undefined ? {} : { mark: ui.mark }) }, model.questionId) });
}

/** What makes the watched view draw anew: checking or not, and who waits with the room. */
function watchedKey(model: MarkingModel): string {
  return model.left > 0 ? JSON.stringify(["checking", model.kicker, model.teams]) : "marking";
}

/** The watched view: "checking" while rows wait, then the marking without its buttons — swapped inside one element. */
function watching(env: PlayEnv, first: MarkingModel, ui: HostUi): DrawnView {
  let shown = watched(env, first, ui);
  let key = watchedKey(first);
  const element = shown.element;
  return { element, sync: (state) => {
    const model = modelOf(env, state);
    if (model === null) return;
    const next = watchedKey(model);
    if (next === key) {
      shown.update(model);
      return;
    }
    const fresh = watched(env, model, ui);
    // The stage holds the first element: the new view's class, view name and parts move into it.
    element.className = fresh.element.className;
    element.setAttribute("data-view", fresh.element.getAttribute("data-view") ?? "");
    element.replaceChildren(...fresh.element.childNodes);
    shown = { element, update: fresh.update };
    key = next;
  } };
}

/** The panel's part with two screens (H4a): the marking card, and the room's card beside it. */
function hostPanel(env: PlayEnv, first: MarkingModel, ui: HostUi, state: ViewContext["state"]): DrawnView {
  const card = markingCard(first, { ...partsOf(env, ui, first.questionId), showKeys: true });
  const words = hostWords(env.lang);
  let latest = state;
  const invite = inviteButtons({ env, ui, read: () => latest, look: "qp-button" });
  const factsOf = (now: ViewContext["state"]): RoomFacts & { readonly takesTeam: boolean } => {
    const online = onlineOf(now);
    return { online: Object.keys(online?.seats ?? {}).length, pin: pinGroups(online?.pin ?? ""), takesTeam: takesLateTeam(now) };
  };
  const roomOf = (now: ViewContext["state"]): HTMLElement => {
    const facts = factsOf(now);
    const card = roomCard(facts, words, ui.mark);
    // For a team that comes late: the same two buttons as in the lobby, while the room takes one.
    if (facts.takesTeam) card.append(invite);
    return card;
  };
  let room = roomOf(state);
  let shown = JSON.stringify(factsOf(state));
  const element = h("div", { class: "qp-mark-panel" }, card.element, room);
  return { element, sync: (now) => {
    const model = modelOf(env, now);
    if (model !== null) card.update(model);
    latest = now;
    const facts = JSON.stringify(factsOf(now));
    if (facts === shown) return;
    shown = facts;
    const before = room;
    room = roomOf(now);
    before.replaceWith(room);
  } };
}

/**
 * Returns the answer slide's view, or a round's score screen's, with the marking in an online game: the stage and the
 * panel draw the marking of a question the phones answered — on a score screen each one with an answer still to mark, in
 * turn, then the player's own points table; any other such screen, and every one outside an online game, is the
 * player's own.
 * @param entry - the player's answer or score view
 * @param ui - the page's marks and, in the host's window, the way a tap reaches the game
 * @param memo - the quiz of the game last drawn, for the view's structure
 */
export function withMarking(entry: ViewEntry, ui: HostUi, memo: QuizMemo): ViewEntry {
  return {
    ...entry,
    stage: (context) => {
      const model = keyOf(context, memo) === null ? null : modelOf(context.env, context.state);
      if (model === null) return entry.stage(context);
      if (context.canEdit && ui.act !== undefined) return following(context.env, markingStage(model, partsOf(context.env, ui, model.questionId)));
      return watching(context.env, model, ui);
    },
    panel: (context) => {
      const model = keyOf(context, memo) === null || ui.act === undefined ? null : modelOf(context.env, context.state);
      return model === null ? (entry.panel?.(context) ?? null) : hostPanel(context.env, model, ui, context.state);
    },
    structure: (state) => markingKey(state, memo.quiz) ?? entry.structure?.(state) ?? "",
  };
}
