// Which screen the phone page shows (SPEC O2, O7, O8, B5, B7; the mock-ups P1–P8b of docs/online/screens): a pure
// function of the phone's model (online-core `phoneModel`, which owns every rule of the room) and of what only the page
// knows — the PIN typed, whether the socket is away, a team form's error. join.ts keeps that state; views/ draw it.
import { type Given, type PhoneHead, type PhoneModel, type PhoneQuestion, type PhoneRound, type PhoneStanding, type Result, type Show, questionsOn } from "@simeonts/quizzard-quiz-online-core";
import { type Handed, handedOf } from "./handed.ts";
import { type FinalView, type RevealedView, finalOf, revealedOf, waitedOf } from "./states.ts";
import { type Strip, type Viewed, stripOf } from "./viewing.ts";

/** Why the PIN screen says something under the field. */
export type PinError = "short" | "wrong" | "offline";
/** Why the team screen says something under the picker (`offline`: the room is out of reach, the join waits for it). */
export type TeamError = "name" | "taken" | "full" | "offline";

/** What only the page knows, beside the phone's model. */
export interface PageState {
  readonly model: PhoneModel;
  /** The room this page talks to (its PIN), or `null` while the PIN is typed. */
  readonly room: string | null;
  /** The socket is lost and being tried again. */
  readonly away: boolean;
  /** The phone held a seat when the room said `bye`: "no such room" then means the room is gone, not a wrong PIN. */
  readonly hadSeat: boolean;
  readonly pinError: PinError | null;
  readonly teamError: TeamError | null;
  /** The team changes its name or hero in the lobby. */
  readonly editing: boolean;
  /** The question of the open round the phone stays on (viewing.ts), or `null` = it follows the big screen. */
  readonly viewed: Viewed | null;
}

/** A screen of the phone page. `lost`: the room is out of reach, the screen stays dimmed under the banner (P7). */
export type Screen =
  | { readonly kind: "pin"; readonly error: PinError | null; readonly busy: boolean }
  | { readonly kind: "team"; readonly edit: boolean; readonly late: boolean; readonly error: TeamError | null; readonly busy: boolean }
  | { readonly kind: "connecting" }
  | { readonly kind: "lobby"; readonly lost: boolean }
  | { readonly kind: "wait"; readonly lost: boolean }
  /**
   * `questions`: the show's `q`, then its `more` (a Golden pyramid's four on one screen), or the round's earlier question
   * the phone stays on; `strip`: the round's questions to go to, `null` = none; `paused`: the time stands still.
   */
  | { readonly kind: "question"; readonly questions: readonly PhoneQuestion[]; readonly strip: Strip | null; readonly paused: boolean; readonly lost: boolean }
  | { readonly kind: "final"; readonly final: FinalView; readonly lost: boolean }
  | { readonly kind: "revealed"; readonly revealed: RevealedView; readonly lost: boolean }
  /** A round begins: its name, kind and rules. */
  | { readonly kind: "round"; readonly round: PhoneRound; readonly lost: boolean }
  /** A round is over and its answers come next; `next`: the round after it, `null` = none (or not said). */
  | { readonly kind: "answers"; readonly round: PhoneRound; readonly next: PhoneRound | null; readonly lost: boolean }
  /** The same with the team's answers of the round; `after`: what the big screen says comes next, once it does. */
  | { readonly kind: "handed"; readonly handed: Handed; readonly after: { readonly round: PhoneRound; readonly next: PhoneRound | null } | null; readonly lost: boolean }
  /** One question's answer on the big screen, with the team's result once the room relayed it. */
  | { readonly kind: "answer"; readonly answer: AnswerView; readonly lost: boolean }
  /** A question done in the room (a task, a tiebreak question), with its time. */
  | { readonly kind: "task"; readonly head: PhoneHead; readonly tiebreak: boolean; readonly paused: boolean; readonly lost: boolean }
  /** The round's points: the team's results of the round, each team's points, what comes next. */
  | { readonly kind: "score"; readonly score: ScoreView; readonly lost: boolean }
  /** The leaderboard after a round, with what comes next. */
  | { readonly kind: "board"; readonly board: BoardView; readonly lost: boolean }
  /** A break with its countdown (`paused`: it stands still). */
  | { readonly kind: "break"; readonly paused: boolean; readonly lost: boolean }
  | { readonly kind: "black"; readonly lost: boolean }
  /** First place is shared: the teams level on it, and whether this team is one of them. */
  | { readonly kind: "tiebreak"; readonly teams: readonly PhoneStanding[]; readonly isIn: boolean; readonly lost: boolean }
  /** The game is over; `mine`: the team's own line of the final standings, once the podium is on show. */
  | { readonly kind: "end"; readonly mine: PhoneStanding | null; readonly of: number; readonly lost: boolean }
  | { readonly kind: "removed" }
  /** The room is gone; `early`: the host closed it before the end (Back in the lobby, points by hand, a new game). */
  | { readonly kind: "gone"; readonly early: boolean }
  | { readonly kind: "replaced" }
  | { readonly kind: "outdated" };

/** One answer on the big screen as the phone shows it. */
export interface AnswerView {
  readonly head: PhoneHead;
  /** The right answer as the stage shows it. */
  readonly right: string;
  /** The question as the phone was shown it (its options' words), or `null`. */
  readonly question: PhoneQuestion | null;
  /** The team's result once the room relayed it, else `null`. */
  readonly result: Result | null;
  /** The team's answer: the result's own, or before it came the one the room held. */
  readonly own: Given | null;
  /** The phone was shown the question (or has its result): else it says the team did not answer it here. */
  readonly isAsked: boolean;
}

/** The round's points screen. */
export interface ScoreView {
  readonly round: PhoneRound;
  /** The team's results of the round's questions, in their order, each with its question when the phone was shown it. */
  readonly results: readonly ScoredQuestion[];
  readonly teams: readonly PhoneStanding[];
  /** The team's own line, or `null` when the host's game has no line for its seat. */
  readonly mine: PhoneStanding | null;
  readonly next: PhoneRound | null;
}

/** One result on the round's points screen. */
export interface ScoredQuestion {
  readonly result: Result;
  readonly question: PhoneQuestion | null;
}

/** The leaderboard screen. */
export interface BoardView {
  readonly round: PhoneRound | null;
  readonly teams: readonly PhoneStanding[];
  readonly next: PhoneRound | null;
}

/** The team's own line among the standings: the one with its seat. */
function mineOf(model: PhoneModel, teams: readonly PhoneStanding[]): PhoneStanding | null {
  return model.seat === null ? null : (teams.find((team) => team.seat === model.seat) ?? null);
}

/** One answer of the big screen with what the phone knows of it. */
function answerViewOf(model: PhoneModel, head: PhoneHead, right: string): AnswerView {
  const result = model.results.find((each) => each.q === head.id) ?? null;
  const asked = model.asked.find((each) => each.question.id === head.id) ?? null;
  const row = handedOf(model)?.rows.find((each) => each.question.id === head.id) ?? null;
  const question = asked?.question ?? model.seen.find((each) => each.id === head.id) ?? null;
  const own = row?.own ?? asked?.own ?? null;
  return { head, right: result?.right ?? right, question, result, own: result === null ? own : result.own, isAsked: result !== null || asked !== null || row !== null };
}

/** The open question's screen: the big screen's, or the earlier one of its round the phone stays on. */
function questionScreen(page: PageState, show: Extract<Show, { at: "question" }>, lost: boolean): Screen {
  const { model, viewed } = page;
  const strip = stripOf(model, viewed);
  const stays = strip === null || strip.isLive ? undefined : model.sheet?.questions.find((question) => question.id === viewed?.q);
  return { kind: "question", questions: stays === undefined ? questionsOn(show) : [stays], strip, paused: show.paused === true, lost };
}

/** The team's results of a round, in the quiz's order: those of its questions when it says which, else all kept. */
function roundResults(model: PhoneModel, round: PhoneRound): readonly ScoredQuestion[] {
  const { from, to } = round;
  const inRound = (result: Result): boolean => from === undefined || to === undefined || (result.no !== undefined && result.no >= from && result.no <= to);
  const results = [...model.results.filter(inRound)].sort((one, other) => (one.no ?? 0) - (other.no ?? 0));
  return results.map((result) => ({ result, question: model.seen.find((question) => question.id === result.q) ?? null }));
}

/**
 * Returns the screen for the page's state.
 * @param page - the phone's model and the page's own state
 */
export function screenOf(page: PageState): Screen {
  const { model } = page;
  if (model.bye !== null) return farewellScreen(page, model.bye);
  if (page.room === null) return { kind: "pin", error: page.pinError, busy: false };
  const { picture } = model;
  if (picture === null) {
    if (model.seat !== null) return { kind: "connecting" };
    if (model.lobby === null) return { kind: "pin", error: page.away ? "offline" : page.pinError, busy: true };
    if (page.away) return { kind: "team", edit: false, late: model.lobby.state !== "lobby", error: "offline", busy: true };
    return { kind: "team", edit: false, late: model.lobby.state !== "lobby", error: page.teamError, busy: model.link === "joining" };
  }
  const lost = model.link !== "on";
  const { show } = picture;
  const revealed = revealedOf(model);
  if (revealed !== null) return { kind: "revealed", revealed, lost };
  switch (show.at) {
    case "lobby":
      return page.editing && !lost ? { kind: "team", edit: true, late: false, error: page.teamError, busy: false } : { kind: "lobby", lost };
    case "wait": {
      // The big screen went back into a round that is over: its answers. A Golden pyramid's screen of several stays as it was.
      const handed = model.asked.length > 1 ? null : handedOf(model);
      if (handed !== null) return { kind: "handed", handed, after: null, lost };
      // The question just closed: its final answers stay until the next screen.
      const final = waitedOf(model);
      return final === null ? { kind: "wait", lost } : { kind: "final", final, lost };
    }
    case "question": {
      // The round just ended: the big screen's next screen is a moment away, the answers are shown at once.
      const handed = show.soft === true ? handedOf(model) : null;
      if (handed !== null) return { kind: "handed", handed, after: null, lost };
      const final = finalOf(model);
      return final === null ? questionScreen(page, show, lost) : { kind: "final", final, lost };
    }
    case "round":
      return { kind: "round", round: show.round, lost };
    case "answers": {
      const handed = handedOf(model);
      const next = show.next ?? null;
      return handed === null ? { kind: "answers", round: show.round, next, lost } : { kind: "handed", handed, after: { round: show.round, next }, lost };
    }
    case "answer":
      return { kind: "answer", answer: answerViewOf(model, show.q, show.right), lost };
    case "task":
      return { kind: "task", head: show.q, tiebreak: show.tiebreak === true, paused: show.paused === true, lost };
    case "score":
      return { kind: "score", score: { round: show.round, results: roundResults(model, show.round), teams: show.teams, mine: mineOf(model, show.teams), next: show.next ?? null }, lost };
    case "board":
      return { kind: "board", board: { round: show.round ?? null, teams: show.teams, next: show.next ?? null }, lost };
    case "break":
      return { kind: "break", paused: show.clock !== null && !show.clock.run, lost };
    case "black":
      return { kind: "black", lost };
    case "tiebreak":
      return { kind: "tiebreak", teams: show.teams, isIn: mineOf(model, show.teams) !== null, lost };
    case "end":
      return { kind: "end", mine: mineOf(model, show.teams ?? []), of: show.teams?.length ?? 0, lost };
  }
}

/** The screen after the room said `bye`. */
function farewellScreen(page: PageState, why: NonNullable<PhoneModel["bye"]>): Screen {
  switch (why) {
    case "none":
      return page.hadSeat ? { kind: "gone", early: false } : { kind: "pin", error: "wrong", busy: false };
    case "removed":
      return { kind: "removed" };
    case "ended":
      // Closed by the host while the stage showed anything but the end: Back in the lobby, "Play on with points by hand",
      // or "New game" of "Start the game again" (Moni 2026-12-16) — the team may join the next game with its PIN.
      return { kind: "gone", early: page.model.picture !== null && page.model.picture.show.at !== "end" };
    case "expired":
      return { kind: "gone", early: false };
    case "replaced":
      return { kind: "replaced" };
    case "version":
      return { kind: "outdated" };
    case "busy":
      return { kind: "team", edit: false, late: false, error: "full", busy: false };
  }
}

/**
 * Returns what a screen is, apart from what changes in place (errors, busy, the taken heroes, the clock, the banner):
 * the page builds a screen anew only when this changes, so a field keeps its focus and what was typed.
 * @param screen - a screen
 */
export function screenKey(screen: Screen): string {
  switch (screen.kind) {
    case "team":
      return screen.edit ? "team-edit" : "team";
    case "question":
      return `question:${screen.questions.map((question) => question.id).join(",")}`;
    case "final":
      // A late refusal is news of its own (P5b): its screen is built anew and its title read.
      return `final:${screen.final.answers.map((answer) => answer.question.id).join(",")}:${screen.final.answers.some((answer) => answer.late !== null) ? "late" : ""}`;
    case "revealed":
      // A new mark, points, or the result of another question of the screen change it in place (each result is a live
      // region); the screen is built anew only for other questions.
      return `revealed:${screen.revealed.items.map((item) => item.question?.id ?? item.result?.q ?? "").join(",")}`;
    case "round":
      return `round:${String(screen.round.no)}`;
    case "answers":
      return `answers:${String(screen.round.no)}:${screen.next === null ? "" : `${String(screen.next.no)}:${screen.next.name}`}`;
    case "handed":
      // The quizmaster's word on the answers and what comes next change it in place.
      return `handed:${screen.handed.round}`;
    case "answer":
      // Its result comes later and changes the card in place.
      return `answer:${screen.answer.head.id}`;
    case "task":
      // Paused or not changes in place.
      return `task:${screen.head.id}`;
    case "score":
      // Points the quizmaster corrects, or a result that comes late, draw the screen anew.
      return `score:${JSON.stringify(screen.score)}`;
    case "board":
      return `board:${JSON.stringify(screen.board)}`;
    case "tiebreak":
      return `tiebreak:${JSON.stringify(screen.teams)}`;
    case "end":
      return `end:${screen.mine === null ? "" : JSON.stringify(screen.mine)}`;
    case "break":
    case "black":
    case "pin":
    case "connecting":
    case "lobby":
    case "wait":
    case "removed":
    case "gone":
    case "replaced":
    case "outdated":
      return screen.kind;
  }
}
