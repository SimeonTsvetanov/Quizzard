// The online game's own events (online ARCHITECTURE §3, §6): the room opened, a phone in the lobby or joining late, the
// host's rename and remove in the lobby (lobby.ts), a team answered, the room's frozen answers, the host's marks and their
// Undo, the link, and the way back to a game on this device. A team's answers → final → marks → points go only through the solo functions, run on `asTeam` and
// folded back (SPEC B3, one book); `state.solo` is never written while the game is online. Pure.
import { type GameState, type PlacedQuestion, type Solo, answersOf, cleanGiven, withSolo, withSoloPoints } from "@simeonts/quizzard-quiz-player/kit";
import { type FrozenAnswers, type Online, type OnlineAction, type OnlineRules, asTeam, fold, onlineOf, sheetOf, withOnline, withSheet, without } from "./model.ts";
import { lobbyName, lobbyRemove, lobbySeat } from "./lobby.ts";
import { markedAlone } from "./marking.ts";
import { moveOnline } from "./move.ts";
import { askedAt, withPhase, withUndoChecked } from "./settle.ts";

type Of<T extends OnlineAction["type"]> = Extract<OnlineAction, { type: T }>;

/** The team a seat plays, if any. */
function teamOfSeat(online: Online, seat: number): string | undefined {
  return Object.entries(online.seats).find(([, taken]) => taken === seat)?.[0];
}

/** The room is open: a new online part in the lobby, or the same game's room again (after a reload). */
function opened(state: GameState, { pin, joinUrl, lang }: Of<"opened">): GameState {
  const online = onlineOf(state);
  if (online !== undefined) return withOnline(state, { ...online, pin, joinUrl, lang, link: "on" });
  const sheets = Object.fromEntries(state.teams.map((team): [string, Solo] => [team.id, { answers: {}, marks: {} }]));
  return withOnline(state, { v: 1, pin, joinUrl, lang, link: "on", phase: "lobby", lobby: [], seats: {}, sheets });
}

/** The game with another lobby; the same object when nothing changed. */
function lobbyOf(state: GameState, online: Online, next: Online): GameState {
  return next === online ? state : withOnline(state, next);
}

/**
 * A phone after Start: a seat the game does not know joins late — today's `addTeam`, an empty sheet, the seat (B7). A
 * seat whose team the host removed is not one: the room may list it until it has taken the removal.
 */
function lateSeat(state: GameState, online: Online, action: Of<"seat">, rules: OnlineRules): GameState {
  if (action.state !== "in" || teamOfSeat(online, action.seat) !== undefined || online.removed?.includes(action.seat) === true) return state;
  const added = rules.inner(state, { type: "addTeam", name: action.name, hero: action.hero }, rules.kinds, rules.quiz);
  const team = added.teams.at(-1);
  if (added === state || team === undefined) return state;
  const now = onlineOf(added) ?? online;
  const joined: Online = { ...now, seats: { ...now.seats, [team.id]: action.seat }, sheets: { ...now.sheets, [team.id]: { answers: {}, marks: {} } } };
  return withOnline(added, withUndoChecked(state, added, joined));
}

/** A team answered the open question (its hero lights up); once. */
function answered(state: GameState, online: Online, { q, seat }: Of<"answered">): GameState {
  const teamId = teamOfSeat(online, seat);
  if (online.open?.q !== q || teamId === undefined || online.open.answered.includes(teamId)) return state;
  return withOnline(state, { ...online, open: { ...online.open, answered: [...online.open.answered, teamId] } });
}

/** Whether the question is answered on the slide in this team's game: a round all answered there, not by hand, not closed. */
function takesFrozen(sheet: Solo, placed: PlacedQuestion, rules: OnlineRules): boolean {
  const { round } = placed;
  const isOnSlide = round.questions.every((question, index) => answersOf({ round, question, index }, rules.quiz) > 0);
  return isOnSlide && sheet.byHand?.includes(round.id) !== true && sheet.closed?.includes(round.id) !== true;
}

/** One team's sheet with its frozen answer (cleaned as alone; none, or one that does not fit, = "No answer") made final. */
function frozenSheet(sheet: Solo, placed: PlacedQuestion, raw: unknown, rules: OnlineRules): Solo {
  const id = placed.question.id;
  const given = raw === undefined ? null : (cleanGiven(placed.question, raw, answersOf(placed, rules.quiz)) ?? null);
  const before = Object.hasOwn(sheet.answers, id) ? sheet.answers[id] : undefined;
  const answers = Object.fromEntries(Object.entries(sheet.answers).filter(([key]) => key !== id));
  const isSame = JSON.stringify(before ?? null) === JSON.stringify(given);
  // A changed answer drops its marks, as alone (solo-step.ts `soloAnswer`).
  const marks = isSame ? sheet.marks : Object.fromEntries(Object.entries(sheet.marks).filter(([key]) => key !== id));
  const itemMarks = isSame ? sheet.itemMarks : Object.fromEntries(Object.entries(sheet.itemMarks ?? {}).filter(([key]) => key !== id));
  const locked = sheet.locked?.includes(id) === true ? sheet.locked : [...(sheet.locked ?? []), id];
  return { ...sheet, answers: given === null ? answers : { ...answers, [id]: given }, marks, ...(itemMarks === undefined ? {} : { itemMarks }), locked };
}

/** The online part once the room froze another question of the open one's screen: the phones are not asked it again. */
function withoutAsked(online: Online, q: string): Online {
  const { open } = online;
  if (open?.more?.includes(q) !== true) return online;
  const more = open.more.filter((id) => id !== q);
  return { ...online, open: { q: open.q, answered: open.answered, ...(more.length === 0 ? {} : { more }) } };
}

/**
 * The room's frozen answers: every team's written and made final; then the move that waited for them runs. Only for the
 * open question or one the screen on show asks (a Golden pyramid freezes all of its questions under one `open`): a late
 * set for a question the game has left — "Start the game again" — is ignored, so it is asked of the phones again.
 */
function frozen(state: GameState, online: Online, { q, by }: Of<"frozen">, rules: OnlineRules): GameState {
  const placed = rules.quiz.questions.get(q);
  if (placed === undefined || (online.open?.q !== q && !askedAt(state, state.index, rules).includes(q))) return state;
  const game = state.teams.reduce((current, team) => {
    const sheet = sheetOf(onlineOf(current) ?? online, team.id);
    if (!takesFrozen(sheet, placed, rules)) return current;
    const seat = online.seats[team.id];
    const raw: unknown = seat === undefined ? undefined : rawOf(by, seat);
    const alone = withSolo(asTeam(current, team.id), frozenSheet(sheet, placed, raw, rules));
    return fold(current, team.id, withSoloPoints(alone, rules.quiz, rules.kinds));
  }, state);
  const checked = withUndoChecked(state, game, onlineOf(game) ?? online);
  const now = withoutAsked(checked, q);
  if (now.open?.q !== q) return now === onlineOf(game) ? game : withOnline(game, now);
  const done: Online = { ...without(now, "open", "pending"), phase: "revealed" };
  const revealed = withOnline(game, withPhase(game, done, rules));
  const pending = now.pending;
  return pending === undefined ? revealed : moveOnline(revealed, onlineOf(revealed) ?? done, pending, rules);
}

/** A seat's frozen answer, read as anything: the room's record is keyed by seat number. */
function rawOf(by: FrozenAnswers, seat: number): unknown {
  return Object.hasOwn(by, seat) ? by[seat] : undefined;
}

/** A team's place of a list's answer in a mark: its own in `slots`, else the mark's `item`. */
function itemOf({ item, slots }: Of<"mark">, teamId: string): number | undefined {
  return slots !== undefined && Object.hasOwn(slots, teamId) ? slots[teamId] : item;
}

/**
 * The host marks a group's answers: every team of it through `soloMark` (marking.ts: on the reveal or the score screen),
 * then its points — one step, so one Undo puts back every sheet it changed; the mark's text names it for Undo.
 */
function mark(state: GameState, online: Online, action: Of<"mark">, rules: OnlineRules): GameState {
  const { q, teams, right } = action;
  const known = [...new Set(teams)].filter((teamId) => state.teams.some((team) => team.id === teamId));
  const undo: Record<string, Solo> = {};
  const game = known.reduce((current, teamId) => {
    const marked = markedAlone(current, teamId, { q, right, item: itemOf(action, teamId) }, rules);
    if (marked === null) return current;
    undo[teamId] = sheetOf(online, teamId);
    return fold(current, teamId, withSoloPoints(marked, rules.quiz, rules.kinds));
  }, state);
  if (game === state) return state;
  return withOnline(game, { ...(onlineOf(game) ?? online), undo, lastMark: { q, text: action.text ?? "", right } });
}

/** Undo of the last mark: those teams' sheets as they were, their points counted again from them. */
function undoMark(state: GameState, online: Online, rules: OnlineRules): GameState {
  const { undo } = online;
  if (undo === undefined) return state;
  return Object.entries(undo).reduce((current, [teamId, sheet]) => {
    if (!current.teams.some((team) => team.id === teamId)) return current;
    const restored = withSheet(current, onlineOf(current) ?? online, teamId, sheet);
    return fold(restored, teamId, withSoloPoints(asTeam(restored, teamId), rules.quiz, rules.kinds));
  }, withOnline(state, without(online, "undo")));
}

/**
 * The online part dropped (SPEC O8): teams, points and bonus stay and the game is today's from here. A game left with one
 * team is a game played alone, so that team's sheet becomes its `solo`: the same answers and marks give the same points.
 */
function offline(state: GameState, online: Online): GameState {
  const plain = withOnline(state, undefined);
  const team = plain.teams[0];
  return plain.teams.length === 1 && team !== undefined ? withSolo(plain, sheetOf(online, team.id)) : plain;
}

/**
 * Applies one of the online game's own events.
 * @param state - the game; never changed
 * @param action - the event
 * @param rules - the player's reducer, the quiz and the screen kinds
 * @returns the next game, or the same object when the event changes nothing (also every event but `opened` on a game
 * that is not online)
 */
export function onlineStep(state: GameState, action: OnlineAction, rules: OnlineRules): GameState {
  if (action.type === "opened") return opened(state, action);
  const online = onlineOf(state);
  if (online === undefined) return state;
  switch (action.type) {
    case "seat":
      if (online.phase !== "lobby") return lateSeat(state, online, action, rules);
      return lobbyOf(state, online, lobbySeat(online, action));
    case "answered":
      return answered(state, online, action);
    case "frozen":
      return frozen(state, online, action, rules);
    case "mark":
      return mark(state, online, action, rules);
    case "undoMark":
      return undoMark(state, online, rules);
    case "lobbyName":
      return online.phase === "lobby" ? lobbyOf(state, online, lobbyName(online, action)) : state;
    case "lobbyRemove":
      return online.phase === "lobby" ? lobbyOf(state, online, lobbyRemove(online, action)) : state;
    case "link":
      return online.link === action.link ? state : withOnline(state, { ...online, link: action.link });
    case "byHand":
    case "closed":
      return offline(state, online);
    default:
      return state;
  }
}
