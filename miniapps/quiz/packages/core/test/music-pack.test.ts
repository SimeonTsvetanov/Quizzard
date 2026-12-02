// Quizzard's own music (DECISIONS 2026-12-02): the manifest check, the credit line, the questions a pack fills and
// the plan of which song goes where — a different song per question while they last, then repeats as far apart
// as possible; one style per round, rounds in different styles; calm songs for long questions; the same quiz
// always gets the same songs.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { PACK_MOODS, type PackMood, type PackSlot, packCredit, packSlots, parsePackManifest, planPackMusic, type PlanTrack } from "../src/pack.ts";
import { NOW, testEnv } from "./helpers.ts";

const MOODS = Object.keys(PACK_MOODS) as PackMood[];
const familyOf = (tracks: readonly PlanTrack[], id: string): string => {
  const track = tracks.find((one) => one.id === id);
  return track ? PACK_MOODS[track.mood].family : "";
};

/** A pack of `count` songs spread over every mood. */
function pack(count: number): PlanTrack[] {
  return Array.from({ length: count }, (_, index) => ({ id: `fma-${String(index + 1)}`, mood: MOODS[index % MOODS.length] ?? "lofi-calm", bpm: 60 + ((index * 37) % 120) }));
}

const trackArb = fc.record({ mood: fc.constantFrom(...MOODS), bpm: fc.integer({ min: 40, max: 200 }) });
const tracksArb = fc.array(trackArb, { minLength: 1, maxLength: 40 }).map((list) => list.map((track, index) => ({ ...track, id: `fma-${String(index + 1)}` })));
const slotsArb = fc.array(fc.record({ roundIndex: fc.integer({ min: 0, max: 6 }), seconds: fc.constantFrom(10, 30, 45, 60, 90, 120) }), { maxLength: 90 })
  .map((list) => list.sort((a, b) => a.roundIndex - b.roundIndex).map((slot, index): PackSlot => ({ ...slot, questionId: `q${String(index)}` })));
const seedArb = fc.string({ minLength: 1, maxLength: 12 });

describe("the plan of Quizzard's music", () => {
  it("gives every slot one song, in the slots' order; different songs while they last, then each repeat as far apart as the pack allows", () => {
    fc.assert(fc.property(slotsArb, tracksArb, seedArb, (slots, tracks, seed) => {
      const picks = planPackMusic(slots, tracks, seed);
      expect(picks.map((pick) => pick.questionId)).toEqual(slots.map((slot) => slot.questionId));
      expect(picks.map((pick) => pick.seconds)).toEqual(slots.map((slot) => slot.seconds));
      const ids = picks.map((pick) => pick.trackId);
      const first = ids.slice(0, tracks.length);
      expect(new Set(first).size).toBe(first.length);
      ids.forEach((id, index) => { if (index >= tracks.length) expect(id).toBe(ids[index - tracks.length]); });
      expect(ids.every((id) => tracks.some((track) => track.id === id))).toBe(true);
    }));
  });

  it("is the same for the same quiz, whatever order the pack lists its songs in", () => {
    fc.assert(fc.property(slotsArb, tracksArb, seedArb, (slots, tracks, seed) => {
      expect(planPackMusic(slots, [...tracks].reverse(), seed)).toEqual(planPackMusic(slots, tracks, seed));
    }));
  });

  it("keeps a round in one style and gives the next rounds other styles while the styles' songs last", () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 6 }), { minLength: 1, maxLength: 4 }), seedArb, (perRound, seed) => {
      const tracks = pack(60);
      const slots = perRound.flatMap((count, roundIndex) => Array.from({ length: count }, (_, index): PackSlot => ({ questionId: `r${String(roundIndex)}q${String(index)}`, roundIndex, seconds: 30 })));
      const picks = planPackMusic(slots, tracks, seed);
      const styles = perRound.map((_, roundIndex) => new Set(picks.filter((pick) => pick.roundIndex === roundIndex).map((pick) => familyOf(tracks, pick.trackId))));
      expect(styles.every((set) => set.size === 1)).toBe(true);
      expect(new Set(styles.map((set) => [...set][0])).size).toBe(perRound.length);
    }));
  });

  it("gives a long question the calmest song of its round's style and a short one the liveliest", () => {
    const tracks: PlanTrack[] = [
      { id: "fma-1", mood: "jazz-light", bpm: 80 }, { id: "fma-2", mood: "jazz-swing", bpm: 130 },
      { id: "fma-3", mood: "jazz-light", bpm: 120 }, { id: "fma-4", mood: "jazz-swing", bpm: 100 },
    ];
    const picks = planPackMusic([{ questionId: "long", roundIndex: 0, seconds: 90 }, { questionId: "short", roundIndex: 0, seconds: 20 }], tracks, "quiz");
    expect(picks.map((pick) => pick.trackId)).toEqual(["fma-1", "fma-2"]);
  });

  it("borrows from the other styles when a round's style has no song left, and gives nothing from an empty pack", () => {
    const tracks: PlanTrack[] = [{ id: "fma-1", mood: "lofi-calm", bpm: 80 }, { id: "fma-2", mood: "retro-chiptune", bpm: 120 }];
    const slots: PackSlot[] = [0, 1].map((index) => ({ questionId: `q${String(index)}`, roundIndex: 0, seconds: 30 }));
    expect(new Set(planPackMusic(slots, tracks, "x").map((pick) => pick.trackId))).toEqual(new Set(["fma-1", "fma-2"]));
    expect(planPackMusic(slots, [], "x")).toEqual([]);
  });

  it("another quiz gets other songs", () => {
    const tracks = pack(60);
    const slots: PackSlot[] = Array.from({ length: 10 }, (_, index) => ({ questionId: `q${String(index)}`, roundIndex: Math.floor(index / 5), seconds: 30 }));
    const seeds = ["quiz-a", "quiz-b", "quiz-c", "quiz-d"].map((seed) => planPackMusic(slots, tracks, seed).map((pick) => pick.trackId).join());
    expect(new Set(seeds).size).toBeGreaterThan(1);
  });
});

describe("the questions a pack fills and how a song goes on them", () => {
  const env = testEnv();
  const build = (): core.Quiz => {
    let quiz = core.addRound(core.createQuiz({ name: "Q", language: "en", now: NOW }, env), "R", env);
    const roundId = quiz.rounds[0]?.id ?? "";
    for (const kind of ["text", "audio", "text", "video"]) quiz = core.addQuestion(quiz, roundId, { kind }, env);
    return quiz;
  };

  it("lists the questions without music with their time, like the songs picker", () => {
    const quiz = build();
    const slots = packSlots(quiz, env.registries);
    expect(slots.map((slot) => slot.questionId)).toEqual(core.questionsWithoutMusic(quiz, env.registries).map((item) => item.question.id));
    expect(slots.every((slot) => slot.seconds === quiz.rounds[0]?.defaults.seconds)).toBe(true);
  });

  it("gives only the named questions that still have no music a song", () => {
    const quiz = build();
    const [first, audio, third] = quiz.rounds[0]?.questions ?? [];
    const own = core.editQuestion(quiz, third?.id ?? "", { music: { id: "mine" } });
    const given = core.giveMusic(own, new Map([[first?.id ?? "", "s1"], [audio?.id ?? "", "s2"], [third?.id ?? "", "s3"]]), env.registries);
    expect(given.rounds[0]?.questions.map((question) => question.music?.id)).toEqual(["s1", undefined, "mine", undefined]);
    expect(core.giveMusic(quiz, new Map(), env.registries)).toBe(quiz);
  });
});

describe("the pack's manifest and credit line", () => {
  const track = {
    id: "fma-1", title: "Song", artist: "Someone", source: "Free Music Archive", sourcePage: "https://freemusicarchive.org/music/someone/song/",
    licence: "CC0-1.0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", licenceEvidence: "Song by Someone is licensed under a CC0 1.0 Universal License.",
    seconds: 90, bytes: 1000, sha256: "a".repeat(64), mood: "lofi-calm", bpm: 80,
  };
  const manifest = { version: 1, format: { kbps: 48 }, totalBytes: 1000, tracks: [track] };

  it("takes a sound manifest and refuses one with a missing licence, a wrong total or a twice-listed song", () => {
    expect(parsePackManifest(manifest).ok).toBe(true);
    expect(parsePackManifest({ ...manifest, tracks: [{ ...track, licence: undefined }] })).toMatchObject({ ok: false, code: "PACK_INVALID" });
    expect(parsePackManifest({ ...manifest, tracks: [{ ...track, licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/" }] }).ok).toBe(false);
    expect(parsePackManifest({ ...manifest, totalBytes: 999 }).ok).toBe(false);
    expect(parsePackManifest({ ...manifest, totalBytes: 2000, tracks: [track, track] }).ok).toBe(false);
  });

  it("never throws on any input", () => {
    fc.assert(fc.property(fc.jsonValue(), (value) => { expect(typeof parsePackManifest(value).ok).toBe("boolean"); }));
  });

  it("says the title, the artist, the licence and the source", () => {
    expect(packCredit({ title: "Song", artist: "Someone", licence: "CC0-1.0" })).toBe("Song · Someone · CC0 · Free Music Archive");
    expect(packCredit({ title: "Main Stem", artist: "U.S. Army Blues", licence: "PDM-1.0" })).toBe("Main Stem · U.S. Army Blues · Public domain · Free Music Archive");
  });
});
