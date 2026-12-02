// Which song follows which (ui/music-order.ts, Moni 2026-12-02): under a question and in a break the music never
// plays the same song twice in a row when the quiz has two or more, goes through all of them before one comes
// again, and a break goes on where the last one stopped — also through the saved game. Fades stay in 0–1.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createGame } from "../src/game/create.ts";
import { createMusic } from "../src/ui/music.ts";
import { breakStart, fadeShare, nextSong, readBreakPlace } from "../src/ui/music-order.ts";
import { quizFile } from "./helpers.ts";

/** The songs of a quiz: 1–8 distinct ids. */
const songList = fc.uniqueArray(fc.stringMatching(/^[a-z0-9]{1,6}$/), { minLength: 1, maxLength: 8 });

describe("the next song", () => {
  it("is never the song that ended when the quiz has two or more, and every song comes once before any comes again", () => {
    fc.assert(fc.property(songList, fc.nat(), fc.integer({ min: 1, max: 40 }), (songs, first, steps) => {
      let current = songs[first % songs.length] ?? "";
      const heard = [current];
      for (let index = 0; index < steps; index += 1) {
        const following = nextSong(songs, current);
        if (songs.length > 1) expect(following).not.toBe(current);
        else expect(following).toBe(current);
        current = following;
        heard.push(current);
      }
      // Any run of n songs (n = the quiz's songs) holds each of them once.
      for (let index = 0; index + songs.length <= heard.length; index += 1) expect(new Set(heard.slice(index, index + songs.length)).size).toBe(songs.length);
    }));
  });

  it("goes on after the question's song in play order, the first after the last; an unknown song leads to the first", () => {
    expect(nextSong(["a", "b", "c"], "b")).toBe("c");
    expect(nextSong(["a", "b", "c"], "c")).toBe("a");
    expect(nextSong(["a", "b", "c"], "x")).toBe("a");
    expect(nextSong(["a"], "a")).toBe("a");
    expect(nextSong([], "a")).toBe("a");
  });

  it("is played by the music: any run of ended songs, under a question or in a break, never repeats one twice in a row", () => {
    fc.assert(fc.property(fc.integer({ min: 2, max: 6 }), fc.integer({ min: 1, max: 30 }), fc.boolean(), (count, ends, isBreak) => {
      const songs = Array.from({ length: count }, (_, index) => `s${String(index)}`);
      const file = quizFile([count]);
      const made: string[] = [];
      let ended = (): void => undefined;
      const create = (url: string): HTMLAudioElement => {
        made.push(url);
        const element = { paused: true, currentTime: 0, volume: 1, play: () => { element.paused = false; return Promise.resolve(); }, pause: () => { element.paused = true; }, removeAttribute: () => undefined, addEventListener: (_name: string, then: () => void) => { ended = then; } };
        return element as unknown as HTMLAudioElement;
      };
      const music = createMusic((id) => id, songs, { create });
      const withSongs = { ...file, media: songs.map((id) => ({ id, type: "audio" as const, mime: "audio/mpeg", name: `${id}.mp3`, bytes: 1, seconds: 2 })), quiz: { ...file.quiz, rounds: file.quiz.rounds.map((round) => ({ ...round, questions: round.questions.map((question, index) => ({ ...question, music: { id: songs[index] ?? "" } })) })) } };
      const game = createGame(withSongs, { teamName: (n) => `Team ${String(n)}` });
      const questionAt = game.screens.findIndex((screen) => screen.music !== undefined);
      music.update(isBreak ? { ...game, curtain: { kind: "break", totalMs: 60_000, leftMs: 60_000 } } : { ...game, index: questionAt, timer: { ...game.timer, status: "running" } });
      for (let index = 0; index < ends; index += 1) ended();
      for (let index = 1; index < made.length; index += 1) expect(made[index]).not.toBe(made[index - 1]);
      expect(made).toHaveLength(ends + 1);
      music.destroy();
    }));
  });
});

describe("a break's place", () => {
  it("a break goes on where the last one stopped while that song is still in the quiz; else from the first song", () => {
    fc.assert(fc.property(songList, fc.nat(), fc.nat({ max: 600_000 }), (songs, pick, ms) => {
      const song = songs[pick % songs.length] ?? "";
      expect(breakStart(songs, { song, ms })).toEqual({ song, ms });
      expect(breakStart(songs, null)).toEqual({ song: songs[0], ms: 0 });
      expect(breakStart(songs, { song: "-gone-", ms })).toEqual({ song: songs[0], ms: 0 });
    }));
    expect(breakStart([], { song: "a", ms: 5 })).toBeNull();
  });

  it("comes back from the saved game only whole; anything else reads as none and never throws", () => {
    expect(readBreakPlace({ v: 1, music: { song: "a", ms: 1500 } })).toEqual({ song: "a", ms: 1500 });
    for (const bad of [null, 1, "x", {}, { music: null }, { music: { song: "", ms: 1 } }, { music: { song: "a", ms: -1 } }, { music: { song: "a", ms: Number.NaN } }, { music: { song: 3, ms: 1 } }, { music: { song: "a" } }]) expect(readBreakPlace(bad)).toBeNull();
    fc.assert(fc.property(fc.anything(), (value) => {
      const place = readBreakPlace(value);
      if (place !== null) expect(place.ms).toBeGreaterThanOrEqual(0);
    }));
  });
});

describe("the fade", () => {
  it("rises over the first second, falls over the last one, and stays between 0 and 1", () => {
    expect(fadeShare(0, 0, 30)).toBe(0);
    expect(fadeShare(0.5, 0, 30)).toBe(0.5);
    expect(fadeShare(10, 0, 30)).toBe(1);
    expect(fadeShare(29.5, 0, 30)).toBe(0.5);
    expect(fadeShare(30, 0, 30)).toBe(0);
    expect(fadeShare(42, 42, 90)).toBe(0); // a break that goes on fades in from where it is
    expect(fadeShare(5, 0, Number.NaN)).toBe(1); // length not known yet: no fade out
    fc.assert(fc.property(fc.double({ min: 0, max: 600, noNaN: true }), fc.double({ min: 0, max: 600, noNaN: true }), fc.double({ min: 0, max: 600 }), (seconds, from, length) => {
      const share = fadeShare(seconds, from, length);
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
    }));
  });
});
