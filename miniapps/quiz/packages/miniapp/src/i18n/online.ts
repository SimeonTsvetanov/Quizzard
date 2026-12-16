// The words of "Play online" on the teams screen (online SPEC B1, O9; screens H1, H1b, H1c), in each language a game is
// played in. Not part of the creator's dictionaries: they show in the player, in the game's language beside the
// player's own "Play alone", and travel in the Play chunk with play/online-offer.ts, so the creator's first open does
// not carry them. Bulgarian from the screens on paper (docs/online/screens/src/parts/note-*.html).
import type { Lang } from "../contract.ts";

/** What the button and its notes say. */
export interface OnlineWords {
  /** The button, beside "Play alone". */
  readonly play: string;
  /** The mark beside the button's label while "Play online" is in beta: the app's one spelling, as on a beta language. */
  readonly beta: string;
  /** The button while the room opens. */
  readonly opening: string;
  /** The day's rooms are used up (SPEC O9). */
  readonly full: string;
  /** The room server refused more tries from here for a minute. */
  readonly busy: string;
  /** No connection: the device says it is offline. */
  readonly offline: string;
  /** The device says it is connected, yet the room server could not be reached (Moni 2026-12-16: "No internet" was not true). */
  readonly unreachable: string;
  /** Anything else went wrong. */
  readonly failed: string;
}

/** The words in every language a game is played in; the same keys in each (test/online-words.test.ts). */
export const ONLINE_WORDS: Readonly<Record<Lang, OnlineWords>> = {
  en: {
    play: "Play online",
    beta: "(Beta)",
    opening: "Opening the room…",
    full: "Online play is full for today — play with points by hand. There is room again tomorrow.",
    busy: "Too many tries. Wait a minute, then try again.",
    offline: "No internet, and Play online needs a connection. Connect, or play with points by hand.",
    unreachable: "The room could not be reached. Check the internet connection and try again, or play with points by hand.",
    failed: "The room could not be opened. Try again, or play with points by hand.",
  },
  bg: {
    play: "Играй онлайн",
    beta: "(Beta)",
    opening: "Отваряне на стаята…",
    full: "Онлайн играта е пълна за днес — играйте с точки на ръка. Утре пак има места.",
    busy: "Твърде много опити. Изчакайте минута и опитайте пак.",
    offline: "Няма интернет, а „Играй онлайн“ иска връзка. Свържете се или играйте с точки на ръка.",
    unreachable: "Няма връзка със стаята. Проверете интернета и опитайте пак или играйте с точки на ръка.",
    failed: "Стаята не можа да се отвори. Опитайте пак или играйте с точки на ръка.",
  },
  de: {
    play: "Online spielen",
    beta: "(Beta)",
    opening: "Raum wird geöffnet …",
    full: "Online spielen ist für heute ausgebucht – spielt mit Punkten von Hand. Morgen gibt es wieder Plätze.",
    busy: "Zu viele Versuche. Warte eine Minute und versuch es dann noch einmal.",
    offline: "Kein Internet, und „Online spielen“ braucht eine Verbindung. Verbinde dich oder spielt mit Punkten von Hand.",
    unreachable: "Der Raum ist nicht erreichbar. Prüf die Internetverbindung und versuch es noch einmal oder spielt mit Punkten von Hand.",
    failed: "Der Raum konnte nicht geöffnet werden. Versuch es noch einmal oder spielt mit Punkten von Hand.",
  },
};
