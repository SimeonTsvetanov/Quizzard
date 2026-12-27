// The words of "Play online" (docs/online/ARCHITECTURE.md §4): what the host's device, the room and each phone say to
// each other, and the envelope every frame travels in. Types and two constants only, plus writing a frame; reading one
// back (with every field checked) is guards.ts. Pure: the room (services/rooms), the host and the phone page share it.
import type { Given } from "@simeonts/quizzard-quiz-core/play";

/** An answer as the protocol carries it: the quiz core's, re-exported so a phone needs no import of the core. */
export type { Given };

/** The protocol's version, carried as `v` in every frame; every end also accepts `PROTOCOL - 1` (SPEC B5). */
export const PROTOCOL = 1;
/** Marks every frame as one of ours: `{ mark, v, ...message }`. */
export const ONLINE_MARK = "quizzard-online";
/** The versions every end reads: this one and the one before it, so a release during an evening breaks no game. */
export const SPOKEN_VERSIONS: readonly number[] = [PROTOCOL, PROTOCOL - 1];

/**
 * The languages a phone can be shown in, English first. Its own list, as every package has one: the quiz core's sits
 * behind its Zod entry and the player's is not ours to import; test/limits.test.ts keeps the three equal.
 */
export const ONLINE_LANGUAGES = ["en", "bg", "de"] as const;
/** A language a phone can be shown in. */
export type Lang = (typeof ONLINE_LANGUAGES)[number];

/** A team's place in a room: 1, 2, …, never used twice in one room. */
export type Seat = number;
/** Where a room is: `lobby → idle → open → locked → idle … → ended`. */
export type RoomState = "lobby" | "idle" | "open" | "locked" | "ended";

/** A question as a phone sees it (SPEC O3, O4): what to answer and how, never the right answer or any media. */
export interface PhoneQuestion {
  readonly id: string;
  /** Its number in the quiz, from 1, and how many there are. */
  readonly no: number;
  readonly of: number;
  readonly text: string;
  readonly type: Given["type"];
  /** The options to tap, for `choice`. */
  readonly options?: readonly { readonly id: string; readonly text: string }[];
  /**
   * A `choice` with more than one right option: a tap switches an option instead of replacing the pick. The one bit of
   * the right answer a phone gets — playing alone gives it away the same way (the player's `tapped`); left out = one.
   */
  readonly several?: true;
  /** How many answers a `list` asks for. */
  readonly asks?: number;
  /** A number's unit, shown beside the field. */
  readonly unit?: string;
}

/** The host's timer as the host sends it: running or paused, with what is left; the room stamps `ends` (SPEC O5). */
export type Clock = { readonly run: boolean; readonly leftMs: number } | null;

/**
 * A question's head as a phone shows it on the screens around the questions (Moni 2026-12-16: a team may play away from
 * the big screen): its number and words, never how it is answered.
 */
export interface PhoneHead {
  readonly id: string;
  readonly no: number;
  readonly of: number;
  readonly text: string;
}

/** A round as a phone shows it: its place among the rounds that give points, its name, its kind and its own rules text. */
export interface PhoneRound {
  readonly no: number;
  readonly of: number;
  readonly name: string;
  /** The round kind's id (`standard`, `pyramid`, `safe`, `laugh`, `task`, …): the phone says what kind of round it is. */
  readonly kind: string;
  /** The round's own text shown before it; left out for none. */
  readonly rules?: string;
  /** The numbers of its first and last question in the quiz: the results the round's points screen lists. */
  readonly from?: number;
  readonly to?: number;
}

/**
 * One team on a phone's leaderboard. Every team of the game is listed, also one without a phone (`seat` left out): the
 * standings are on the big screen for everyone anyway.
 */
export interface PhoneStanding {
  readonly seat?: Seat;
  readonly name: string;
  readonly hero: string;
  /** Points so far (up to the round the board follows). */
  readonly total: number;
  /** Place from 1; teams level on points share a place. */
  readonly place: number;
  /** The points of the round on show alone; left out where the screen has no round. */
  readonly round?: number;
}

/**
 * What a phone shows. A screen that asks several questions at once (the Golden pyramid's) shows the first as `q` and the
 * others in `more`, in their order (at most `ASKS_MAX − 1`, never `q` again): a phone answers each by its id, and the
 * room is open, locked and frozen on them together. Left out = only `q`.
 *
 * A host that keeps a round's answers open until its questions are left (docs/online/EARLIER-ANSWERS.md) says so with
 * `round`, and only to a room whose picture carries `sheet`: every show of the same `round` belongs to one answer sheet,
 * which takes answers to the questions on the screen and to the round's other questions shown so far (`earlier`, by
 * their number, at most `EARLIER_MAX`) until a `lock` with `last`. Without `round` nothing of this applies.
 */
export type Show =
  | { readonly at: "lobby" }
  | { readonly at: "wait" }
  /** `paused`: the host paused the question's time (the phone says so; answers are still taken). */
  | {
      readonly at: "question"; readonly q: PhoneQuestion; readonly more?: readonly PhoneQuestion[]; readonly clock: Clock; readonly paused?: true;
      readonly earlier?: readonly PhoneQuestion[];
      readonly round?: string;
      /** The clock is only shown: answers are taken after it too, until the sheet is shut (a question asked one at a time). */
      readonly soft?: true;
    }
  /** A round begins: its name, kind and rules. */
  | { readonly at: "round"; readonly round: PhoneRound }
  /** The round is over and its answers come next; `next`: the round after it (left out = it was the last, or not said). */
  | { readonly at: "answers"; readonly round: PhoneRound; readonly next?: PhoneRound }
  /** One question's answer on the big screen, with the right answer as text (the stage shows it to everyone). */
  | { readonly at: "answer"; readonly q: PhoneHead; readonly right: string }
  /** A question no phone answers (a task, a tiebreak question): its words and time, done in the room. */
  | { readonly at: "task"; readonly q: PhoneHead; readonly clock: Clock; readonly paused?: true; readonly tiebreak?: true }
  /** The round's points: each team's, with what comes next. */
  | { readonly at: "score"; readonly round: PhoneRound; readonly teams: readonly PhoneStanding[]; readonly next?: PhoneRound }
  /** The leaderboard after a round, with what comes next. */
  | { readonly at: "board"; readonly round?: PhoneRound; readonly teams: readonly PhoneStanding[]; readonly next?: PhoneRound }
  /** A break, with its countdown. */
  | { readonly at: "break"; readonly clock: Clock }
  /** The big screen is black: eyes on the quizmaster. */
  | { readonly at: "black" }
  /** First place is shared and is being settled: the teams level on it. */
  | { readonly at: "tiebreak"; readonly teams: readonly PhoneStanding[] }
  /** The quiz is over; `teams`: the final standings, once the podium is on show. */
  | { readonly at: "end"; readonly teams?: readonly PhoneStanding[] };

/** A seat's own answer to a question on show, as its phone's picture carries it: held while open, frozen once locked. */
export interface OwnAnswer {
  readonly q: string;
  readonly given: Given | null;
  readonly final: boolean;
  /** The answer's running number, in a round's sheet only: the phone compares it with the quizmaster's receipt. */
  readonly n?: number;
}

/** Which version of a question's answer somebody holds: the running number its phone gave it. */
export interface HeldNumber {
  readonly q: string;
  readonly n: number;
}

/**
 * What the quizmaster's device holds of one team's answers to a round, sent once the round's sheet is shut and relayed,
 * never stored: the running number of each answer, so a missing one and an older version of one both show.
 */
export interface Receipt {
  readonly round: string;
  readonly have: readonly HeldNumber[];
}

/** A round's answer sheet as one seat's picture carries it. */
export interface SheetPicture {
  readonly round: string;
  /** The host left the round's questions: nothing is taken any more. */
  readonly shut?: true;
  /** The seat's own answers to the round's questions that are not on the screen (those are in `own` and `ownMore`). */
  readonly own: readonly OwnAnswer[];
  /**
   * Once the sheet is shut, to a phone that came `back` (its page may know nothing of the round any more): the round's
   * questions the show does not carry, for the list of the team's answers — the words cut, of a choice only the options
   * the seat picked. Left out = none.
   */
  readonly questions?: readonly PhoneQuestion[];
}

/** The answers a lock froze for one question: the seats that answered (a cleared answer is none). */
export interface FrozenQuestion {
  readonly q: string;
  readonly by: Readonly<Record<Seat, Given>>;
  /** In a round's sheet only: each seat's running number of its answer, a cleared one (absent from `by`) too. */
  readonly at?: Readonly<Record<Seat, number>>;
}

/**
 * What a lock froze: the open question's answers, and in `more` those of the other questions on show, in their order.
 * With `round` it is that round's whole sheet: `more` holds every other question of the round answered or shown so far,
 * and `last` says the sheet is shut.
 */
export interface FrozenSet extends FrozenQuestion {
  readonly more?: readonly FrozenQuestion[];
  readonly round?: string;
  readonly last?: true;
}

/** One team's result for one question, sent after the reveal and relayed, never stored (SPEC O4). */
export interface Result {
  readonly q: string;
  /** The right answer, as text. */
  readonly right: string;
  readonly own: Given | null;
  readonly mark: "right" | "wrong" | "wait";
  readonly points: number | null;
  /** The question's number in the quiz and its words (cut), so the round's points screen can list it; left out = not sent. */
  readonly no?: number;
  readonly text?: string;
}

/** A seat as the host's picture lists it. */
export interface HostSeat {
  readonly seat: Seat;
  readonly name: string;
  readonly hero: string;
  readonly state: "in" | "away";
}

/** Everything the room holds, as the host gets it at every (re)connection — never a patch (SPEC B4). */
export interface HostPicture {
  readonly v: number;
  readonly state: RoomState;
  readonly hostN: number;
  /** The room's clock, in ms. */
  readonly now: number;
  readonly seats: readonly HostSeat[];
  /** `answered`: the seats that answered any question on show (never what); `round`: the show's, when it declared one. */
  readonly open?: { readonly q: string; readonly ends: number | null; readonly answered: readonly Seat[]; readonly round?: string };
  readonly frozen?: FrozenSet;
  /** This room keeps a round's sheet (`Show` `round`, `lock` `last`, `receipt`); a room without it is never sent any. */
  readonly sheet?: true;
}

/** Everything a phone needs, at every (re)connection (SPEC B4). */
export interface PhonePicture {
  readonly v: number;
  readonly state: RoomState;
  /** The room's clock, in ms: a phone counts down with `ends − now`, never with its own wall clock. */
  readonly now: number;
  readonly lang: Lang;
  readonly name: string;
  readonly hero: string;
  /** The seat's last running number the room applied. */
  readonly n: number;
  readonly show: Show;
  readonly ends: number | null;
  /** The seat's own answer to the show's `q`. */
  readonly own?: OwnAnswer;
  /** Its own answers to the show's `more` questions, in their order: those it gave while open, every one once locked. */
  readonly ownMore?: readonly OwnAnswer[];
  /** The round's sheet: while its questions are asked, and after it is shut until the next round opens. */
  readonly sheet?: SheetPicture;
}

/** The host's device → the room. `host` is the first frame after the upgrade; every other one is numbered (`n`). */
export type HostUp =
  | { readonly t: "host"; readonly key: string }
  /** `over`: the round's sheet the room keeps is of a game started again, so the phones are not shown it any more. */
  | { readonly t: "show"; readonly n: number; readonly show: Show; readonly over?: true }
  /** `last`: the host leaves the round's questions, so its sheet is shut (only with a show's `round`). */
  | { readonly t: "lock"; readonly n: number; readonly q: string; readonly last?: true }
  | { readonly t: "result"; readonly n: number; readonly to: Readonly<Record<Seat, Result>> }
  | { readonly t: "receipt"; readonly n: number; readonly to: Readonly<Record<Seat, Receipt>> }
  | { readonly t: "seat"; readonly n: number; readonly seat: Seat; readonly name?: string; readonly remove?: true }
  | { readonly t: "end"; readonly n: number }
  | { readonly t: "close"; readonly n: number };

/** The room → the host's device. */
export type HostDown =
  | { readonly t: "room"; readonly picture: HostPicture }
  | { readonly t: "ack"; readonly n: number }
  | { readonly t: "seat"; readonly seat: Seat; readonly name: string; readonly hero: string; readonly state: "in" | "away" | "gone" }
  /** The first time a seat answered any question on show; `q` is the show's own. */
  | { readonly t: "answered"; readonly q: string; readonly seat: Seat }
  | ({ readonly t: "answers" } & FrozenSet)
  | { readonly t: "bye"; readonly why: "expired" | "replaced" | "version" };

/** A phone → the room. `look` asks, before joining, whether there is a room and which heroes are taken. */
export type PhoneUp =
  | { readonly t: "look" }
  | { readonly t: "join"; readonly name: string; readonly hero: string }
  | { readonly t: "back"; readonly seat: Seat; readonly token: string; readonly n: number }
  | { readonly t: "edit"; readonly name: string; readonly hero: string }
  /** An answer to any question on show (`q`, one of `more` or of `earlier`); `null` clears it. */
  | { readonly t: "answer"; readonly q: string; readonly n: number; readonly given: Given | null }
  | { readonly t: "leave" };

/** The room → a phone. */
export type PhoneDown =
  | { readonly t: "lobby"; readonly lang: Lang; readonly taken: readonly string[]; readonly state: RoomState }
  | { readonly t: "joined"; readonly seat: Seat; readonly token: string; readonly picture: PhonePicture }
  | { readonly t: "picture"; readonly picture: PhonePicture }
  | { readonly t: "saved"; readonly q: string; readonly n: number }
  | { readonly t: "refused"; readonly q: string; readonly n: number; readonly why: "late" | "shape" | "size" }
  | { readonly t: "result"; readonly result: Result }
  | { readonly t: "receipt"; readonly receipt: Receipt }
  | { readonly t: "bye"; readonly why: "none" | "removed" | "ended" | "expired" | "replaced" | "version" | "busy" };

/** Who sends a frame to whom: each has its own union, and a reader accepts only that one. */
export interface Messages {
  readonly hostUp: HostUp;
  readonly hostDown: HostDown;
  readonly phoneUp: PhoneUp;
  readonly phoneDown: PhoneDown;
}
/** One of the four ways a frame travels. */
export type Direction = keyof Messages;
/** Any message of the protocol. */
export type Message = Messages[Direction];

/** A message in its envelope, as it goes over the socket. */
export type Frame<M extends Message> = M & { readonly mark: typeof ONLINE_MARK; readonly v: number };

/** A frame read back: the version it was written in and its message, checked field by field. */
export interface Received<M extends Message> {
  readonly v: number;
  readonly message: M;
}

/**
 * Writes a message as the text of one frame.
 * @param message - any message of the protocol
 * @param v - the version to speak: {@link PROTOCOL}, or the room's when that is older (SPEC B5)
 * @returns the JSON text of `{ mark, v, ...message }`
 */
export function wrapFrame(message: Message, v: number = PROTOCOL): string {
  // The envelope's keys come last, so they always win; no message has a top-level `mark` or `v` anyway.
  const frame: Frame<Message> = { ...message, mark: ONLINE_MARK, v };
  return JSON.stringify(frame);
}
