// The one audio element of the player's music (ui/music.ts decides what it plays): a song at a time, faded in
// over its first second and out over its last (music-order.ts `fadeShare`, so a cut song never stops short),
// and — when a song ends, which it only does while the time runs — the next different song of the quiz at once.
import { type BreakPlace, fadeShare, nextSong } from "./music-order.ts";

/** How loud the music plays (0–1): under the room's talk, not over the host. */
const VOLUME = 0.7;

/** How often the volume follows a fade, in ms: twenty steps a second sound smooth. */
const FADE_STEP_MS = 50;

/** One song in its audio element: which one, and where it started playing this time (its fade in counts from there). */
export interface Playing {
  readonly id: string;
  readonly audio: HTMLAudioElement;
  from: number;
}

/** The music's audio element and what it can do. */
export interface Deck {
  /** The song in place; `null` = silence. */
  playing(): Playing | null;
  /** Where the song in place is, as a break would go on from it. */
  here(): BreakPlace | null;
  /** Puts a song in place, resting at `seconds` (the song before is let go). */
  start(id: string, seconds: number): void;
  /** Plays the song in place, if it rests. */
  resume(): void;
  /** Lets the song go. */
  stop(): void;
  /** Mutes or unmutes the song in place and every song after it (C-14): a song that follows on starts muted too. */
  setMuted(isMuted: boolean): void;
}

/** How a {@link Deck} reaches the quiz's songs. */
export interface DeckOptions {
  /** Gives the address of a media file of the quiz; without it there is no music. */
  readonly urlOf: ((id: string) => string | null) | undefined;
  /** The quiz's songs in play order, each once: what follows a song that ends. */
  readonly songs: readonly string[];
  /** Makes the audio element. */
  readonly create: (url: string) => HTMLAudioElement;
  /** Hears of every song about to be let go, while the deck can still say where it was. */
  readonly onStop: () => void;
}

/**
 * Makes the music's {@link Deck}.
 * @param options - the songs, how to reach and play them, and who hears of a song let go
 */
export function createDeck({ urlOf, songs, create, onStop }: DeckOptions): Deck {
  let now: Playing | null = null;
  let isMuted = false;
  let fader: ReturnType<typeof setInterval> | undefined;
  const fade = (): void => {
    if (now) now.audio.volume = VOLUME * fadeShare(now.audio.currentTime, now.from, now.audio.duration);
  };
  const deck: Deck = {
    playing: () => now,
    here: () => (now ? { song: now.id, ms: Math.round(now.audio.currentTime * 1000) } : null),
    resume() {
      // A browser that refuses to start a sound leaves the screen silent: nothing else depends on it.
      if (now?.audio.paused === true) void now.audio.play().catch(() => undefined);
    },
    setMuted(muted) {
      isMuted = muted;
      if (now) now.audio.muted = muted;
    },
    stop() {
      onStop();
      clearInterval(fader);
      now?.audio.pause();
      now?.audio.removeAttribute("src");
      now = null;
    },
    start(id, seconds) {
      deck.stop();
      const url = urlOf?.(id) ?? null;
      if (url === null) return;
      const audio = create(url);
      audio.muted = isMuted; // also the song that follows one that ended, before the next move of the game
      if (seconds > 0) audio.currentTime = seconds;
      const song: Playing = { id, audio, from: seconds };
      now = song;
      fade();
      fader = setInterval(fade, FADE_STEP_MS);
      audio.addEventListener("ended", () => {
        if (now !== song) return;
        deck.start(nextSong(songs, id), 0);
        deck.resume();
      });
    },
  };
  return deck;
}
