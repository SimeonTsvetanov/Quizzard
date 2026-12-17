// The played quiz as data (SPEC §6, AC9): where the game is in its list of screens, the teams and
// their scores, the timer and the reveal. Everything here is plain JSON — it is saved after every
// move (save.ts) and sent as it is to the audience window (channel.ts). No DOM, no clock: time comes
// in through the `tick` action.
import type { Given, Playback, PlaybackCommand } from "@simeonts/quizzard-quiz-core/play";
import type { HeroId } from "../hero-types.ts";

/** The player's own screens around the rounds; a round's screens come from its round kind (core). */
export const PLAYER_SCREENS = {
  /** The quiz's name, before anything starts. */
  title: "title",
  /** Team names. */
  teams: "teams",
  /** First place is shared: the host picks the winner or adds points. Left out when nobody is level. */
  tie: "tie",
  /** The podium. */
  final: "final",
} as const;

/** One step of the game: a round's screen (core `PlayerScreen`) or one of the player's own. */
export interface GameScreen {
  /** Names the screen kind (kinds.ts) and its view (views/); an open string like a question's `kind`. */
  readonly screen: string;
  readonly roundId?: string;
  readonly questionId?: string;
  /** The timer's length on this screen; 0 = no timer. */
  readonly seconds: number;
  /** How many reveals the screen has before the game moves on; 0 = none. */
  readonly steps: number;
  /**
   * The reveals are parts of the screen that only an upright screen shows one after the other (the
   * round's answers, then the points entry): a wide screen shows them at once, so a host on a wide
   * screen passes over them (`next` and `back` with `wide`). Left out = real reveals.
   */
  readonly upright?: true;
  /** The screen's media can fill the stage: a picture, a video (not a sound). Left out = it cannot. */
  readonly zoom?: true;
  /** What the screen's question carries: a picture (`still`) or audio or video (`clip`); left out for none. */
  readonly media?: "still" | "clip";
  /** A clip's length in milliseconds; left out when it is not known. */
  readonly clipMs?: number;
  /**
   * The clip is what the screen is for — a question's own clip, or the clip kept for an answer: the host's
   * "next" starts it first and moves on at the following press (Moni 2026-11-26). Left out on an answer
   * screen that only shows the question's clip again.
   */
  readonly clipFirst?: true;
  /** The screen's time brings the next screen without a word — no dial, no "Time is up" (an answer of a sequence, the Safe's digits). */
  readonly silent?: true;
  /** The screen's round is moved on by hand (`Round.manualAdvance`): its time running out brings nothing by itself. */
  readonly manual?: true;
  /** The id of the sound that plays while this screen's time runs (a question's music); left out for none. */
  readonly music?: string;
  /** A screen between two rounds (`ScreenKind.isInterval`): the quiz's songs play on it as in a break. Left out = not one. */
  readonly interval?: true;
  /** A screen of the shootout (the tiebreak questions, TIEBREAK-PLAN §5): played only while first place is shared. */
  readonly shootout?: true;
  /** On the answer screen of a closest-number tiebreak question: the right number. Left out = right/wrong marks. */
  readonly target?: number;
}

/** A team; its id never changes, its name is what the host typed. */
export interface Team {
  readonly id: string;
  readonly name: string;
  /** The hero that plays the team on stage (game/cast.ts gives one; the host may change it). */
  readonly hero: HeroId;
  /** The team's colour: an index 0–11 into the heroes' team colours, distinct within a game. */
  readonly colour: number;
}

/**
 * What the timer is doing: `idle` (full, waiting), `running`, `paused`, `done` (time is up and the
 * game waits for the host) or `cue` (time is up and the game moves on by itself in a moment).
 */
export type TimerStatus = "idle" | "running" | "paused" | "done" | "cue";

/** The timer of the screen on show, as data. Milliseconds, so ticks of any length add up. */
export interface Timer {
  readonly status: TimerStatus;
  readonly totalMs: number;
  readonly leftMs: number;
  /** While `cue`: how long until the game moves on. */
  readonly cueMs: number;
}

/**
 * What covers the stage: a black screen ("eyes on the host"), or a break with its countdown.
 * While one is up the question behind it rests: its timer and its clip are paused.
 */
export type Curtain = { readonly kind: "black" } | { readonly kind: "break"; readonly totalMs: number; readonly leftMs: number; /** The host paused the countdown; left out = it runs. */ readonly paused?: boolean };

/**
 * One team's mark on a tiebreak question: its number (closest-number questions), `true` (got it right) or
 * `false` (missed, or no answer).
 */
export type ShootMark = number | boolean;

/** The shootout as the host marked it; who wins and who is out is derived from it (game/shootout.ts). */
export interface Shootout {
  /** Marks per tiebreak question and team: `marks[questionId][teamId]`. */
  readonly marks: Readonly<Record<string, Readonly<Record<string, ShootMark>>>>;
  /** The host skipped to the tie screen; left out = not skipped. */
  readonly skipped?: true;
}

/**
 * What one person gave and marked in a solo game (SOLO-SPEC S2–S5), by question id. Never empty: a game with nothing
 * in it leaves it out. Only a solo game has it (game/solo-step.ts drops it when a team is added).
 */
export interface Solo {
  readonly answers: Readonly<Record<string, Given>>;
  /** The person's own marks of typed answers: `true` = right. */
  readonly marks: Readonly<Record<string, boolean>>;
  /**
   * The person's own marks of the answers of a list (a Golden pyramid's question, SOLO-SPEC §8 P4): one per answer
   * asked for, in its place — `true` right, `false` wrong, `null` not marked. Left out = none.
   */
  readonly itemMarks?: Readonly<Record<string, readonly (boolean | null)[]>>;
  /**
   * The questions whose answer is final (S2): their screen was left for a later one, or their time ran out. No
   * timer and no way back opens them again (game/solo-step.ts `withLocks`). Left out = none.
   */
  readonly locked?: readonly string[];
  /**
   * The rounds with points by hand: they had points when the game became solo, or the solo game took points typed
   * for them. They keep those points and the stepper, and take no answer on the slide. Left out = none.
   */
  readonly byHand?: readonly string[];
  /**
   * The rounds scored from marks whose score screen was left for a later screen: their marks are final (SOLO-SPEC §7),
   * Back to that screen shows them fixed. Left out = none.
   */
  readonly closed?: readonly string[];
}

/** The whole game. */
export interface GameState {
  readonly screens: readonly GameScreen[];
  /** The screen on show: an index into `screens`. */
  readonly index: number;
  /** Reveals done on this screen: 0 … its `steps`. */
  readonly step: number;
  readonly teams: readonly Team[];
  /** The number the next added team's id gets. */
  readonly nextTeam: number;
  /** Points per round and team: `scores[roundId][teamId]`; missing = 0. */
  readonly scores: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** Extra points given at the tiebreak, per team. */
  readonly bonus: Readonly<Record<string, number>>;
  /** The team the host named the winner of a tie; `null` = not picked. */
  readonly winner: string | null;
  /** Questions run by themselves: the timer starts with the question and the game moves on when it ends. */
  readonly auto: boolean;
  /** A soft sound is played when a question's time is up; left out = off (it is off unless the host switches it on). */
  readonly sound?: boolean;
  /** Every sound of the stage is off — the music, the clips, the time-up sound (C-14); left out = sound on. */
  readonly mute?: true;
  /** The language the host picked for this game (a code of `PLAYER_LANGUAGES`); left out = the quiz's own. */
  readonly lang?: string;
  /**
   * The heroes are on; left out = off (H-15, 0.44.0: a new game starts with them off unless the host switched them on for
   * the last one on this device — the Teams screen's switch or the menu's). Before 0.44.0 the key meant the opposite
   * (`false` = off, left out = on), so a game saved then reads as off: game/save.ts.
   */
  readonly heroes?: true;
  readonly timer: Timer;
  /** The picture or clip of the screen on show; at rest on every new screen. */
  readonly media: Playback;
  /** What covers the stage, or `null`. */
  readonly curtain: Curtain | null;
  /** The tiebreak questions' marks; left out until the host marks one (or skips them). */
  readonly shootout?: Shootout;
  /** The answers and marks of a solo game; left out until the person gives one. */
  readonly solo?: Solo;
  /**
   * Counts the presses of "next" refused on a solo score screen with an unmarked answer (S6), so the view can say
   * why and focus that answer; left out until one is refused, dropped on another screen. Never saved.
   */
  readonly soloNudge?: number;
  /**
   * A game played online (online ARCHITECTURE §3): only an extension writes and reads it (`PlayerExtension.saved`), the
   * online package narrows it. Left out = a game on this device only; save.ts neither writes nor reads it.
   */
  readonly online?: { readonly v: 1 };
}

/** How long the "next" cue shows between a finished timer and the next screen. */
export const CUE_MS = 2500;
/** The longest team name. */
export const TEAM_NAME_MAX = 40;
/** The lengths of a break the menu offers, in minutes. */
export const BREAK_MINUTES: readonly number[] = [5, 10, 15];
/** The longest break, in minutes. */
export const MAX_BREAK_MINUTES = 60;
/** A clip that never reported its end is taken as ended this long after its length has passed. */
export const CLIP_END_GRACE_MS = 1500;
/** The most points a team can get in one round (and at the tiebreak). */
export const MAX_SCORE = 999;

/** Every move of the game. */
export type GameAction =
  /** `wide` = the window that asks shows a wide stage: the parts an upright screen shows one by one are passed over. */
  | { readonly type: "next"; readonly wide?: boolean }
  | { readonly type: "back"; readonly wide?: boolean }
  | { readonly type: "jump"; readonly index: number }
  | { readonly type: "reveal" }
  | { readonly type: "timerStart" }
  | { readonly type: "timerPause" }
  | { readonly type: "timerToggle" }
  | { readonly type: "timerReset" }
  | { readonly type: "tick"; readonly ms: number }
  | { readonly type: "setTeamName"; readonly teamId: string; readonly name: string }
  /** A team more; `hero` = the one the host's window drew for it (game/cast.ts drawHero), left out or unknown = the first by that rule. */
  | { readonly type: "addTeam"; readonly name: string; readonly hero?: string }
  | { readonly type: "removeTeam"; readonly teamId: string }
  | { readonly type: "setScore"; readonly roundId: string; readonly teamId: string; readonly value: number }
  | { readonly type: "addBonus"; readonly teamId: string; readonly by: number }
  | { readonly type: "pickWinner"; readonly teamId: string | null }
  | { readonly type: "setAuto"; readonly value: boolean }
  | { readonly type: "setSound"; readonly value: boolean }
  | { readonly type: "setMute"; readonly value: boolean }
  /** The host picks a team's hero; an id that is not a hero changes nothing. */
  | { readonly type: "setHero"; readonly teamId: string; readonly hero: string }
  /**
   * The heroes on or off. Before the game starts (the title and Teams screens) the teams' default names follow:
   * `teamName` is the words of a default name with `{{n}}` for its number ("Team {{n}}"), in the stage's language;
   * left out = English (game/heroes-step.ts).
   */
  | { readonly type: "setHeroes"; readonly value: boolean; readonly teamName?: string }
  /** The host picks the language of the stage; the player starts again in it, where the game is (play.ts). */
  | { readonly type: "setLang"; readonly lang: string }
  /** The question's picture or clip: play, pause, restart, zoom (a picture, a video) — and what the playing window reports. */
  | { readonly type: "media"; readonly command: PlaybackCommand }
  /** The black screen on or off. */
  | { readonly type: "black" }
  /** Starts a break of that many minutes. */
  | { readonly type: "break"; readonly minutes: number }
  /** Pauses the countdown of a break, or lets it run again. */
  | { readonly type: "breakToggle" }
  /** Takes away whatever covers the stage. */
  | { readonly type: "uncover" }
  /** A team's mark on a tiebreak question: its number, right (`true`) or missed (`false`); `null` clears it. */
  | { readonly type: "shootMark"; readonly questionId: string; readonly teamId: string; readonly value: ShootMark | null }
  /** Skips the tiebreak questions to the tie screen (`true`, moving on), or opens them again (`false`). */
  | { readonly type: "shootSkip"; readonly value: boolean }
  /** Teams screen: one team plays alone — the first is kept, the others go as `removeTeam` takes them (S1). */
  | { readonly type: "playAlone" }
  /** Solo: the answer given on the question's own screen; `null` or an empty one clears it (S2). */
  | { readonly type: "soloAnswer"; readonly questionId: string; readonly given: Given | null }
  /**
   * Solo: the person's mark of a typed answer, on its round's score screen (S4). `item` = which answer of a list (a
   * Golden pyramid's question, §8 P4), from 0; left out for a question answered alone.
   */
  | { readonly type: "soloMark"; readonly questionId: string; readonly right: boolean; readonly item?: number }
  /** "Start the game again"; `fresh` in a game played online: a new game without its room (the online step drops it). */
  | { readonly type: "restart"; readonly fresh?: boolean };

/**
 * Whether the game is played alone: exactly one team (S1), on this device — a one-team game played online is not
 * (online ARCHITECTURE §3). Never a stored flag.
 * @param state - the game
 */
export function isSolo(state: Pick<GameState, "teams" | "online">): boolean {
  // The test of game/extensible.ts written out: the game's modules import nothing new (test/imports.test.ts lists them).
  if (typeof __QP_STANDALONE__ === "undefined" && state.online !== undefined) return false;
  return state.teams.length === 1;
}

/**
 * A timer at its start.
 * @param seconds - its length; 0 for a screen without a timer
 * @param isRunning - whether it starts at once
 */
export function freshTimer(seconds: number, isRunning = false): Timer {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  return { status: isRunning && totalMs > 0 ? "running" : "idle", totalMs, leftMs: totalMs, cueMs: 0 };
}
