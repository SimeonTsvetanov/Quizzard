// The online game's part of the saved game (`PlayerExtension.saved`, online ARCHITECTURE §3 "Saved games", §6 "The host
// reloads"): written beside the player's fields with the host key, which lives only here — never in `GameState`, which
// goes whole to the audience window. Read back with hand checks (the stored value may be anything, as P/src/channel.ts
// reads a message): anything that is not an online part of this version leaves the plain team game with its points.
import { type Lang, MAX_SEATS, NAME_MAX, ONLINE_LANGUAGES } from "@simeonts/quizzard-quiz-online-core";
import { type GameAction, type GameState, type SavedPart, type SoloQuiz, withSolo } from "@simeonts/quizzard-quiz-player/kit";
import { type LobbySeat, type Online, type OpenQuestion, type Phase, onlineOf, withOnline } from "./model.ts";
import { opening } from "./settle.ts";
import { readSheetParts, writeSheetParts } from "./saved-round.ts";
import { readSheet } from "./saved-sheet.ts";

/** What the saved part needs from the session: the quiz (a sheet is fitted to it) and the host key, if the room gave one. */
export interface SavedOptions {
  readonly quiz: SoloQuiz;
  /** The room's host key now; `null` before the room answered. */
  readonly key: () => string | null;
}

const PHASES: readonly Phase[] = ["lobby", "play", "open", "locking", "revealed"];

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isSeat = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

/** The saved online part of a stored game, if it has one. */
function storedOnline(saved: unknown): Readonly<Record<string, unknown>> | null {
  return isRecord(saved) && isRecord(saved["online"]) ? saved["online"] : null;
}

/**
 * Returns the host key a saved game holds, for the session to take the room back after a reload.
 * @param saved - what storage gave (anything)
 * @returns `null` when there is none
 */
export function readHostKey(saved: unknown): string | null {
  const key = storedOnline(saved)?.["key"];
  return typeof key === "string" && key !== "" ? key : null;
}

/** The lobby's phones: each with a seat, a name and a hero, a seat once, at most the room's seats. */
function readLobby(value: unknown): readonly LobbySeat[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<number>();
  return value.flatMap((entry: unknown) => {
    if (!isRecord(entry) || !isSeat(entry["seat"]) || seen.has(entry["seat"]) || typeof entry["name"] !== "string" || entry["name"].length > NAME_MAX || typeof entry["hero"] !== "string") return [];
    seen.add(entry["seat"]);
    return [{ seat: entry["seat"], name: entry["name"], hero: entry["hero"] }];
  }).slice(0, MAX_SEATS);
}

/**
 * How many removed seats a saved game may hold: a seat is numbered per join and joins are rate-limited, so an evening
 * removes far fewer; a longer list did not come from this app.
 */
const REMOVED_MAX = 500;

/** The seats whose team the host removed: each a seat, once. */
function readRemoved(value: unknown): { readonly removed?: readonly number[] } {
  if (!Array.isArray(value)) return {};
  const removed = [...new Set(value.filter(isSeat))].slice(0, REMOVED_MAX);
  return removed.length === 0 ? {} : { removed };
}

/** Team id → seat for the game's teams, a seat once. */
function readSeats(value: unknown, teamIds: ReadonlySet<string>): Readonly<Record<string, number>> {
  if (!isRecord(value)) return {};
  const seen = new Set<number>();
  return Object.fromEntries(Object.entries(value).flatMap(([teamId, seat]) => {
    if (!teamIds.has(teamId) || !isSeat(seat) || seen.has(seat)) return [];
    seen.add(seat);
    return [[teamId, seat] as const];
  }));
}

/**
 * The open question: one of the quiz, the teams that answered among the game's, and the other questions of its opening
 * (`OpenQuestion.more`: questions of the open one's round, each once, never the open one).
 */
function readOpen(value: unknown, quiz: SoloQuiz, teamIds: ReadonlySet<string>): { readonly open?: OpenQuestion } {
  const q = isRecord(value) ? value["q"] : undefined;
  const placed = typeof q === "string" ? quiz.questions.get(q) : undefined;
  if (!isRecord(value) || typeof q !== "string" || placed === undefined) return {};
  const answered = Array.isArray(value["answered"]) ? [...new Set(value["answered"].filter((id): id is string => typeof id === "string" && teamIds.has(id)))] : [];
  const inRound = new Set(placed.round.questions.map((question) => question.id));
  const more = Array.isArray(value["more"]) ? [...new Set(value["more"].filter((id): id is string => typeof id === "string" && id !== q && inRound.has(id)))] : [];
  return { open: { q, answered, ...(more.length === 0 ? {} : { more }) } };
}

/**
 * The move that waited for the room (move.ts `held`): Next or Back, with its `wide` when it had one, or a jump to one of
 * the game's screens; anything else is no held move.
 */
function readPending(value: unknown, screens: number): { readonly pending?: GameAction } {
  if (!isRecord(value)) return {};
  const { type, wide, index } = value;
  if (type === "next" || type === "back") return { pending: typeof wide === "boolean" ? { type, wide } : { type } };
  const isScreen = typeof index === "number" && Number.isSafeInteger(index) && index >= 0 && index < screens;
  return type === "jump" && isScreen ? { pending: { type, index } } : {};
}

/** The saved online part checked and fitted to the restored game; `null` when it is not one of this version. */
function readOnline(value: Readonly<Record<string, unknown>>, state: GameState, quiz: SoloQuiz): Online | null {
  const { pin, joinUrl, lang, phase } = value;
  if (value["v"] !== 1 || typeof pin !== "string" || typeof joinUrl !== "string" || !ONLINE_LANGUAGES.some((code) => code === lang) || !PHASES.some((name) => name === phase)) return null;
  if (!isRecord(value["sheets"]) || !isRecord(value["seats"])) return null;
  const sheets = value["sheets"];
  const teamIds = new Set(state.teams.map((team) => team.id));
  const open = readOpen(value["open"], quiz, teamIds);
  const read: Online = {
    v: 1,
    pin,
    joinUrl,
    // Because both were just found in their lists.
    lang: lang as Lang,
    phase: phase as Phase,
    // No socket is open yet after a reload: the room's answer sets it.
    link: "away",
    lobby: phase === "lobby" ? readLobby(value["lobby"]) : [],
    seats: readSeats(value["seats"], teamIds),
    sheets: Object.fromEntries(state.teams.map((team) => [team.id, readSheet(Object.hasOwn(sheets, team.id) ? sheets[team.id] : undefined, quiz)])),
    ...open,
    ...readRemoved(value["removed"]),
    ...readSheetParts(value, quiz),
    // A held move waits for the open question's answers: without that question it would wait for good.
    ...(open.open === undefined ? {} : readPending(value["pending"], state.screens.length)),
  };
  // A game saved before an opening kept its questions (0.82 and older): they are read off the sheets once, here, as that
  // version read them at every show — right as long as the time had not run out on its screen.
  const isKept = isRecord(value["open"]) && Object.hasOwn(value["open"], "more");
  return read.open === undefined || isKept ? read : { ...read, open: { ...opening(state, read, read.open.q, { quiz }), answered: read.open.answered } };
}

/** The online part as it is stored: without the link (a reload starts away) and Undo, with the host key. */
function writeOnline(online: Online, key: string | null): Record<string, unknown> {
  const { v, pin, joinUrl, lang, phase, lobby, seats, sheets, open, pending, removed } = online;
  const optional = { ...(open === undefined ? {} : { open }), ...(pending === undefined ? {} : { pending }), ...(removed === undefined ? {} : { removed }) };
  return { v, pin, joinUrl, lang, phase, lobby, seats, sheets, ...optional, ...writeSheetParts(online), ...(key === null ? {} : { key }) };
}

/**
 * Returns the online game's part of the saved game (`PlayerExtension.saved`).
 * @param options - the quiz and the host key
 */
export function savedPart(options: SavedOptions): SavedPart {
  return {
    write: (state) => {
      const online = onlineOf(state);
      return online === undefined ? {} : { online: writeOnline(online, options.key()) };
    },
    read: (state, saved) => {
      const stored = storedOnline(saved);
      const online = stored === null ? null : readOnline(stored, state, options.quiz);
      // The player's restore may have read a one-team save as a game alone and written `solo`: online it is the sheet's.
      return online === null ? state : withOnline(withSolo(state, undefined), online);
    },
  };
}
