// Which song plays next under a question or in a break (Moni 2026-12-02, DECISIONS): a song that ends while
// the time still runs is followed at once by the next different song of the quiz — its songs in play order,
// going on after the one that ended, round again after the last — so the same song never plays twice in a
// row unless the quiz has only one. A break goes on where the previous break's music stopped: the same song,
// at the same moment; that place is kept with the saved game, so it survives a reload. Pure: no sound here.

/** Where a break's music stopped: the song and how far into it. */
export interface BreakPlace {
  readonly song: string;
  readonly ms: number;
}

/** How long a song fades in when it starts and out before it ends, in seconds. */
export const FADE_SECONDS = 1;

/**
 * The song after `current`: the next one of the quiz's songs in play order, the first after the last;
 * the same one only when it is the quiz's only song. A song that is not in the list leads to the first.
 * @param songs - the quiz's songs in play order, each once ({@link ../ui/music.ts songsOf})
 * @param current - the song that ended
 */
export function nextSong(songs: readonly string[], current: string): string {
  const at = songs.indexOf(current);
  return songs[(at + 1) % songs.length] ?? current;
}

/**
 * Where a break starts its music: where the previous break stopped, or the first song from its start.
 * @param songs - the quiz's songs in play order, each once
 * @param place - where the previous break stopped; `null` = no break played yet
 */
export function breakStart(songs: readonly string[], place: BreakPlace | null): BreakPlace | null {
  const first = songs[0];
  if (first === undefined) return null;
  return place !== null && songs.includes(place.song) ? place : { song: first, ms: 0 };
}

/**
 * The break's place as the saved game keeps it (`music`); anything else from storage reads as none.
 * @param saved - the saved game, as storage gave it back
 */
export function readBreakPlace(saved: unknown): BreakPlace | null {
  if (typeof saved !== "object" || saved === null || !("music" in saved)) return null;
  const { music } = saved;
  if (typeof music !== "object" || music === null || !("song" in music) || !("ms" in music)) return null;
  const { song, ms } = music;
  return typeof song === "string" && song !== "" && typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? { song, ms } : null;
}

/**
 * How loud a song plays at a moment, as a share of its full volume: rising over the first second after
 * `from` (where it started or went on) and falling over its last second, so a cut song never stops short.
 * @param seconds - where the song is
 * @param from - where it started playing this time
 * @param length - the song's length; not finite = not known yet (no fade out)
 */
export function fadeShare(seconds: number, from: number, length: number): number {
  const rising = (seconds - from) / FADE_SECONDS;
  const falling = Number.isFinite(length) ? (length - seconds) / FADE_SECONDS : 1;
  return Math.min(1, Math.max(0, Math.min(rising, falling)));
}
