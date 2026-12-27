// The invitation the host sends to the teams (Moni 2026-12-27): its words in the game's language with the address that
// opens the room, and whether the room still takes a team. Pure; the buttons that send it are invite.ts.
import { MAX_SEATS } from "@simeonts/quizzard-quiz-online-core";
import type { GameState } from "@simeonts/quizzard-quiz-player/kit";
import { onlineOf } from "../game/model.ts";
import { type HostWords, fill } from "../i18n/index.ts";
import { pinGroups } from "./lobby-model.ts";

/** The longest quiz name an invitation says whole, in letters: longer, its first line would wrap over three on a phone. */
export const INVITED_NAME_MAX = 60;
/** A name is cut after a word, unless that would leave less than this of it (one very long word). */
const NAME_LEAST = 40;
/** The screen on which the room is told the game has ended (the player's `final`): it takes no team there. */
const FINAL_SCREEN = "final";

/** What an invitation is made of. */
export interface Invitation {
  /** The quiz's name as typed; blank = the text speaks of "the quiz". */
  readonly quiz: string;
  /** The address that opens the room, with the PIN after `#`. */
  readonly joinUrl: string;
  readonly pin: string;
  /** Whether the game has its heroes on: only then the text speaks of them. */
  readonly hasHeroes: boolean;
}

/** The name on one line, cut after a word (with "…") when it is longer than {@link INVITED_NAME_MAX}. */
function invitedName(name: string): string {
  const line = name.replace(/\s+/g, " ").trim();
  // By whole letters as people see them: a cut inside an emoji would leave a broken mark.
  const letters = Array.from(new Intl.Segmenter().segment(line), ({ segment }) => segment);
  if (letters.length <= INVITED_NAME_MAX) return line;
  // One letter more than fits, so a word that ends exactly at the limit stays.
  const word = letters.slice(0, INVITED_NAME_MAX + 1).lastIndexOf(" ");
  const kept = letters.slice(0, word >= NAME_LEAST ? word : INVITED_NAME_MAX).join("");
  return `${kept.replace(/[\s\p{P}]+$/u, "")}…`;
}

/**
 * Returns the invitation as it is sent. The address is alone at the end of its line, so that every chat app makes all of
 * it a link, the PIN after `#` included; the PIN stands under it for a team that types it.
 * @param words - the host's words in the game's language
 * @param invitation - the quiz and the room
 */
export function inviteText(words: HostWords, { quiz, joinUrl, pin, hasHeroes }: Invitation): string {
  const name = invitedName(quiz);
  return [
    name === "" ? words.inviteNameless : fill(words.inviteTo, { quiz: name }),
    hasHeroes ? words.inviteTeam : words.inviteTeamPlain,
    `👉 ${joinUrl}`,
    fill(words.inviteCode, { pin: pinGroups(pin) }),
  ].join("\n");
}

/**
 * Tells whether a game under way still takes a team: it is online, a place is free and the podium is not on show (there
 * the room has ended). The lobby has its own way in and is no such game.
 * @param state - the game
 */
export function takesLateTeam(state: GameState): boolean {
  const online = onlineOf(state);
  if (online === undefined || online.phase === "lobby") return false;
  return Object.keys(online.seats).length < MAX_SEATS && state.screens[state.index]?.screen !== FINAL_SCREEN;
}
