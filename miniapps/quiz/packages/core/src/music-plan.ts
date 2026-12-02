// Which pack song goes to which question (DECISIONS 2026-12-02): pure and repeatable, so the same quiz always
// gets the same songs. The rule:
// 1. The styles (families of PACK_MOODS) are put in an order shuffled by the quiz's id; the k-th round that has
//    questions to fill takes the k-th style (round again after the last), so a round sounds of one piece and the
//    next one differs.
// 2. Each question takes an unused song of its round's style: a question of 60 s or more the calmest one left
//    (lowest energy, then lowest tempo band of 20 BPM), a shorter one the liveliest; songs alike in both are
//    ordered by a hash of the quiz id and the song's id, so another quiz gets other songs. When the style has
//    no unused song left, all unused songs are the choice, the same way.
// 3. Only with more questions than songs does a song come again: question i + n (n = the pack's size) gets the
//    song of question i, so a song repeats as far apart as it can.
import { PACK_MOODS, type PackMood, type PackPick, type PackSlot, LONG_QUESTION_SECONDS } from "./music-pack.ts";

/** What the plan needs of a song. */
export interface PlanTrack {
  readonly id: string;
  readonly mood: PackMood;
  readonly bpm: number;
}

/** Tempo bands this wide count as alike: the measured BPM is rough (it may be off by twice). */
const TEMPO_BAND = 20;

/** FNV-1a: a small, stable hash of a text. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) value = Math.imul(value ^ text.charCodeAt(index), 0x01000193) >>> 0;
  return value;
}

/** The styles in an order shuffled by the seed (sorted first, so the input order does not matter). */
function familyOrder(tracks: readonly PlanTrack[], seed: string): readonly string[] {
  const families = [...new Set(tracks.map((track) => PACK_MOODS[track.mood].family))].sort();
  return families.map((family) => ({ family, key: hash(`${seed}|${family}`) })).sort((a, b) => a.key - b.key || (a.family < b.family ? -1 : 1)).map((one) => one.family);
}

/** How calm a song is, as a sortable tuple: energy, tempo band, then the seeded tiebreak. */
function calmness(track: PlanTrack, seed: string): readonly [number, number, number, string] {
  return [PACK_MOODS[track.mood].energy, Math.floor(track.bpm / TEMPO_BAND), hash(`${seed}|${track.id}`), track.id];
}

/** Orders two songs from calmest to liveliest. */
function byCalmness(seed: string): (a: PlanTrack, b: PlanTrack) => number {
  return (a, b) => {
    const [x, y] = [calmness(a, seed), calmness(b, seed)];
    for (let index = 0; index < 3; index += 1) {
      const difference = (x[index] as number) - (y[index] as number);
      if (difference !== 0) return difference;
    }
    return x[3] < y[3] ? -1 : 1;
  };
}

/** The style each round with slots takes, by the round's index. */
function roundFamilies(slots: readonly PackSlot[], families: readonly string[]): ReadonlyMap<number, string> {
  const rounds = [...new Set(slots.map((slot) => slot.roundIndex))];
  return new Map(rounds.map((roundIndex, order) => [roundIndex, families[order % families.length] ?? ""]));
}

/**
 * Plans the pack's songs for the questions without music.
 * @param slots - the questions to fill, in play order (core `packSlots`)
 * @param tracks - the pack's songs
 * @param seed - the quiz's id: the same quiz gets the same songs
 * @returns one pick per slot, in the slots' order; none when the pack is empty
 */
export function planPackMusic(slots: readonly PackSlot[], tracks: readonly PlanTrack[], seed: string): readonly PackPick[] {
  if (tracks.length === 0) return [];
  const ordered = [...tracks].sort(byCalmness(seed));
  const families = roundFamilies(slots, familyOrder(tracks, seed));
  const unused = new Set(ordered);
  const picks: PackPick[] = [];
  for (const [index, slot] of slots.entries()) {
    const earlier = picks[index - ordered.length];
    if (earlier !== undefined) {
      picks.push({ ...slot, trackId: earlier.trackId });
      continue;
    }
    const family = families.get(slot.roundIndex);
    const left = [...unused];
    const own = left.filter((track) => PACK_MOODS[track.mood].family === family);
    const choice = own.length > 0 ? own : left;
    const track = slot.seconds >= LONG_QUESTION_SECONDS ? choice[0] : choice.at(-1);
    if (track === undefined) continue;
    unused.delete(track);
    picks.push({ ...slot, trackId: track.id });
  }
  return picks;
}
