// The music under a question (core music.ts): a sound that plays while the question's time runs, so
// the teams can talk. It follows the timer — playing while it runs, resting while it is paused, back
// at the question's own song when the time is up or was never started. It plays in the host's own window,
// also while an audience window shows the stage: a sound has no picture to show there, and the host's
// window is the one the browser lets play without a tap. A break has music too when the quiz has any,
// resting while the break is paused and gone when it ends; so have the screens between two rounds (`interval`:
// the round's answers ahead, its points, the standings — Moni 2026-12-17), so the room is never silent while the
// host marks and counts: one stretch of music with the breaks, going on where the last one stopped. Which song follows which (music-order.ts,
// Moni 2026-12-02): a song that ends is followed at once by the next different song of the quiz, under a
// question and in a break alike, never the same one twice in a row; a break goes on where the last one
// stopped. Every song fades in and out over a second (music-deck.ts); reduced motion has no say over sound.
import type { QuizFile } from "@simeonts/quizzard-quiz-core/play";
import type { GameState } from "../game/state.ts";
import { createDeck } from "./music-deck.ts";
import { type BreakPlace, breakStart } from "./music-order.ts";

/** What the music is doing while a break plays its songs (a question's music has its own key). */
const BREAK_KEY = "break";

/** The player's music. */
export interface Music {
  /** Brings the music in step with the game. */
  update(state: GameState): void;
  /** Where the breaks' music is (playing now, or where the last break stopped): kept with the saved game. */
  breakPlace(): BreakPlace | null;
  /** Stops it and lets the sound go. */
  destroy(): void;
}

/** What {@link createMusic} may be given besides the songs. */
export interface MusicOptions {
  /** Makes the audio element (tests pass their own). */
  readonly create?: (url: string) => HTMLAudioElement;
  /** Where the last break stopped, from the saved game: the next break goes on from there. */
  readonly place?: BreakPlace | null;
}

/**
 * What the music should do for a game: nothing (no music on this screen), play, rest where it is, or
 * rest at its start.
 * @param state - the game
 */
export function musicCue(state: GameState): "none" | "play" | "hold" | "rewind" {
  if (state.screens[state.index]?.music === undefined) return "none";
  if (state.timer.status === "running") return state.curtain === null ? "play" : "hold";
  return state.timer.status === "paused" ? "hold" : "rewind";
}

/**
 * The songs of a quiz in play order, each once: what a break plays, and what follows a question's song.
 * @param file - the quiz
 */
export function songsOf(file: QuizFile): readonly string[] {
  const audio = new Set(file.media.filter((entry) => entry.type === "audio").map((entry) => entry.id));
  const ids = file.quiz.rounds.flatMap((round) => round.questions.flatMap((question) => (question.music && audio.has(question.music.id) ? [question.music.id] : [])));
  return [...new Set(ids)];
}

/**
 * Whether the breaks' music has its time: a break is counting down, or the screen is one between two rounds
 * (resting there under any other curtain, as a question's music does).
 */
function breakOf(state: GameState): { readonly isPaused: boolean } | null {
  const { curtain } = state;
  if (curtain?.kind === "break" && curtain.leftMs > 0) return { isPaused: curtain.paused === true };
  return state.screens[state.index]?.interval === true ? { isPaused: curtain !== null } : null;
}

/**
 * Creates the player's music.
 * @param urlOf - gives the address of a media file of the quiz; without it there is no music
 * @param songs - the quiz's songs in play order (from {@link songsOf}); none = a silent break
 * @param options - the audio element's maker and where the last break stopped
 */
export function createMusic(urlOf: ((id: string) => string | null) | undefined, songs: readonly string[] = [], options: MusicOptions = {}): Music {
  let key = "";
  let place = options.place ?? null;
  const deck = createDeck({ urlOf, songs, create: options.create ?? ((url) => new Audio(url)), onStop: () => { if (key === BREAK_KEY) place = deck.here() ?? place; } });
  /** The break's music: from where the last break stopped, resting while the break is paused. */
  const playBreak = (isPaused: boolean): void => {
    if (key !== BREAK_KEY) {
      deck.stop();
      key = BREAK_KEY;
      const at = breakStart(songs, place);
      if (at) deck.start(at.song, at.ms / 1000);
    }
    if (isPaused) deck.playing()?.audio.pause(); else deck.resume();
  };
  /** Time up or not started: the question's own song waits at its start (a song that followed it is let go). */
  const rewind = (id: string): void => {
    const now = deck.playing();
    if (now?.id !== id) deck.start(id, 0);
    else if (now.audio.currentTime !== 0) {
      now.audio.currentTime = 0;
      now.from = 0;
    }
  };
  /** Follows the game's screen, its timer and its break. */
  const follow = (state: GameState): void => {
    const pause = songs.length > 0 ? breakOf(state) : null;
    if (pause) {
      playBreak(pause.isPaused);
      return;
    }
    const id = state.screens[state.index]?.music;
    const screenKey = id === undefined ? "" : `${String(state.index)}:${id}`;
    if (screenKey !== key) {
      deck.stop();
      key = screenKey;
      if (id !== undefined) deck.start(id, 0);
    }
    const now = deck.playing();
    if (now === null || id === undefined) return;
    const cue = musicCue(state);
    if (cue === "play") deck.resume();
    else {
      if (!now.audio.paused) now.audio.pause();
      if (cue === "rewind") rewind(id);
    }
  };
  return {
    update(state) {
      // Muted, the music goes on without a sound (C-14): sound on again, it is where the time is.
      deck.setMuted(state.mute === true);
      follow(state);
    },
    breakPlace: () => (key === BREAK_KEY ? (deck.here() ?? place) : place),
    destroy() {
      deck.stop();
      key = "";
    },
  };
}
