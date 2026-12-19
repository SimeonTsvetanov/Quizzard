// The lobby as data (online SPEC O1, O2; screens H2a, H2b): the teams in the order they joined, the count, the hint
// under them, the PIN in two groups and the address the room reads. Pure; drawn by lobby.ts.
import { MAX_SEATS } from "@simeonts/quizzard-quiz-online-core";
import type { GameState } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill } from "../i18n/index.ts";
import { type Online, TEAM_COLOURS } from "../game/model.ts";

/** One team in the lobby. */
export interface LobbyRow {
  readonly seat: number;
  readonly name: string;
  readonly hero: string;
  /** Its colour among the heroes' thirteen: by its place, kept at Start (game/move.ts). */
  readonly colour: number;
  /** Its place, from 1. */
  readonly n: number;
}

/** What the lobby shows. */
export interface LobbyModel {
  readonly rows: readonly LobbyRow[];
  /** "5 of 13 teams". */
  readonly count: string;
  /** The line under the teams: why Start waits, or what the host can do. */
  readonly hint: string;
  /** Whether Start can be pressed. */
  readonly canStart: boolean;
  /** The join address as the room types it: no scheme, no PIN. */
  readonly address: string;
  /** The PIN in two groups of three: "482 913". */
  readonly pin: string;
  /** The PIN as a screen reader says it, digit by digit. */
  readonly pinSpoken: string;
}

/**
 * Returns a PIN in two groups of three digits ("482913" → "482 913"); any other text as it is.
 * @param pin - the room's PIN
 */
export function pinGroups(pin: string): string {
  return /^\d{6}$/.test(pin) ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}

/**
 * Returns the join address as people type it: without its scheme and its `#PIN` ("https://quizmage.com/join#482913" →
 * "quizmage.com/join").
 * @param joinUrl - the address the QR code opens
 */
export function typedAddress(joinUrl: string): string {
  return joinUrl.replace(/^[a-z]+:\/\//i, "").replace(/[#?].*$/, "");
}

/** The line under the teams: why Start waits; once a move off the lobby was held, that Start is the way on. */
function hintOf(rows: readonly LobbyRow[], words: HostWords, isNudged: boolean): string {
  if (rows.length === 0) return words.startHint;
  return isNudged ? words.startFirst : words.teamsHint;
}

/**
 * Returns what the lobby shows for an online game.
 * @param online - the online part, in the lobby
 * @param words - the host's words in the game's language
 * @param game - the game's refused presses (`soloNudge`, game/move.ts); left out = none
 */
export function lobbyModel(online: Online, words: HostWords, game?: Pick<GameState, "soloNudge">): LobbyModel {
  const rows = online.lobby.map((entry, index): LobbyRow => ({ ...entry, colour: index % TEAM_COLOURS, n: index + 1 }));
  return {
    rows,
    count: fill(words.count, { n: rows.length, max: MAX_SEATS }),
    hint: hintOf(rows, words, (game?.soloNudge ?? 0) > 0),
    canStart: rows.length > 0,
    address: typedAddress(online.joinUrl),
    pin: pinGroups(online.pin),
    pinSpoken: fill(words.pinSpoken, { digits: online.pin.split("").join(" ") }),
  };
}

/**
 * Returns what closing the room says about the teams inside it.
 * @param count - the teams in the lobby
 * @param words - the host's words
 */
export function closeText(count: number, words: HostWords): string {
  if (count === 0) return words.closeNone;
  return count === 1 ? words.closeOne : fill(words.closeMany, { n: count });
}
