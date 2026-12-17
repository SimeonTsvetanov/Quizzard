// The music under a question (ui/music.ts): it follows the question's timer — playing while it runs,
// resting while it is paused, back at the question's own song when the time is up — and only on the
// question's own screen. A song that ends while the time runs is followed by the next different song of
// the quiz, and a break goes on where the last one stopped (Moni 2026-12-02; the order: music-order.test.ts).
import type { MediaEntry, QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { createGame } from "../src/game/create.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { createMusic, musicCue, songsOf } from "../src/ui/music.ts";
import { at, quizFile } from "./helpers.ts";

const SONG2: MediaEntry = { id: "song2", type: "audio", mime: "audio/mpeg", name: "t.mp3", bytes: 10, seconds: 4 };
const MEDIA: readonly MediaEntry[] = [
  { id: "song", type: "audio", mime: "audio/mpeg", name: "s.mp3", bytes: 10, seconds: 4 },
  { id: "film", type: "video", mime: "video/mp4", name: "f.mp4", bytes: 10, seconds: 3 },
];

/** One round of three 10 s questions: q1.1 with music, q1.2 without, q1.3 a video that also points at the song. */
function musicFile(): QuizFile {
  const file = quizFile([3]);
  const [round] = file.quiz.rounds;
  if (!round) throw new Error("round");
  const questions = round.questions.map((question, index) => {
    if (index === 0) return { ...question, music: { id: "song" } };
    return index === 2 ? { ...question, media: { id: "film" }, music: { id: "song" } } : question;
  });
  return { ...file, media: MEDIA, quiz: { ...file.quiz, rounds: [{ ...round, questions }] } };
}

/** {@link musicFile} with a second song on q1.2. */
function twoSongs(): QuizFile {
  const file = musicFile();
  return { ...file, media: [...MEDIA, SONG2], quiz: { ...file.quiz, rounds: file.quiz.rounds.map((round) => ({ ...round, questions: round.questions.map((question, index) => (index === 1 ? { ...question, music: { id: "song2" } } : question)) })) } };
}

const run = (state: GameState, ...actions: GameAction[]): GameState => actions.reduce((now, action) => step(now, action), state);
const next: GameAction = { type: "next" };
const gameOf = (file: QuizFile): GameState => createGame(file, { teamName: (n) => `Team ${String(n)}` });
const fresh = (): GameState => gameOf(musicFile());
const urlOf = (id: string): string => `blob:${id}`;

/** What a stand-in audio element shows of itself. */
interface FakeElement { paused: boolean; currentTime: number; loop: boolean; volume: number; muted?: boolean }

/** A stand-in for the audio element that records what was asked of it; `end()` ends the newest song. */
function fakeAudio(): { readonly made: string[]; readonly create: (url: string) => HTMLAudioElement; readonly last: () => FakeElement; readonly end: () => void } {
  const made: string[] = [];
  const listeners: (() => void)[] = [];
  let element = { paused: true, currentTime: 0, loop: false, volume: 1, addEventListener(_name: string, then: () => void) { listeners.push(then); }, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, removeAttribute() { /* nothing to drop */ } };
  return {
    made,
    create: (url) => {
      made.push(url);
      element = { ...element, paused: true, currentTime: 0 };
      return element as unknown as HTMLAudioElement;
    },
    last: () => element,
    end: () => { listeners.at(-1)?.(); },
  };
}

describe("music under a question", () => {
  it("only the question's own screen carries the music, and never a screen with a clip", () => {
    const screens = fresh().screens.filter((screen) => screen.music !== undefined);
    expect(screens.map((screen) => `${screen.screen} ${screen.questionId ?? ""}`)).toEqual(["question q1.1"]);
  });

  it("plays while the timer runs, holds while it is paused or the stage is covered, rewinds when the time is up", () => {
    const question = run(fresh(), next, next, next);
    expect(at(question)).toBe("question q1.1");
    expect(musicCue(question)).toBe("play"); // the timer started by itself
    expect(musicCue(run(question, { type: "timerToggle" }))).toBe("hold");
    expect(musicCue(run(question, { type: "black" }))).toBe("hold");
    expect(musicCue(run(question, { type: "setAuto", value: false }, { type: "tick", ms: 10_000 }))).toBe("rewind");
    expect(musicCue(run(question, next))).toBe("none"); // the next question has none
    expect(musicCue(fresh())).toBe("none");
  });

  it("the player's music plays one sound per question, never looped, fading in, and lets it go on the next screen", () => {
    const audio = fakeAudio();
    const music = createMusic(urlOf, [], { create: audio.create });
    const question = run(fresh(), next, next, next);
    music.update(question);
    expect(audio.made).toEqual(["blob:song"]);
    expect(audio.last()).toMatchObject({ paused: false, loop: false, volume: 0 }); // the fade in starts silent
    music.update(run(question, { type: "tick", ms: 500 }));
    expect(audio.made).toHaveLength(1); // the same sound goes on
    music.update(run(question, { type: "timerToggle" }));
    expect(audio.last().paused).toBe(true);
    music.update(run(question, next));
    expect(audio.last().paused).toBe(true);
    music.destroy();
  });

  it("C-14: muted, the music goes on without a sound — and sounds again where the time is", () => {
    const audio = fakeAudio();
    const music = createMusic(urlOf, [], { create: audio.create });
    const question = run(fresh(), next, next, next);
    music.update(run(question, { type: "setMute", value: true }));
    expect(audio.last()).toMatchObject({ paused: false, muted: true });
    music.update(run(question, { type: "setMute", value: true }, { type: "setMute", value: false }));
    expect(audio.last()).toMatchObject({ paused: false, muted: false });
    expect(audio.made).toHaveLength(1);
    music.destroy();
  });

  it("a song that ends while the time runs is followed at once by the next different song, round again; time up brings back the question's own", () => {
    const audio = fakeAudio();
    const music = createMusic(urlOf, songsOf(twoSongs()), { create: audio.create });
    const question = run(gameOf(twoSongs()), next, next, next);
    music.update(question);
    audio.end();
    expect(audio.made).toEqual(["blob:song", "blob:song2"]);
    expect(audio.last().paused).toBe(false);
    audio.end();
    expect(audio.made).toEqual(["blob:song", "blob:song2", "blob:song"]);
    audio.end();
    music.update(run(question, { type: "timerToggle" })); // paused: the song that follows rests
    expect(audio.made.at(-1)).toBe("blob:song2");
    expect(audio.last().paused).toBe(true);
    music.update(run(question, { type: "setAuto", value: false }, { type: "tick", ms: 10_000 }));
    expect(audio.made.at(-1)).toBe("blob:song"); // time up: the question's own song waits at its start
    expect(audio.last()).toMatchObject({ paused: true, currentTime: 0 });
    music.destroy();
  });

  it("C-14: muted, a song that follows one that ended starts muted too, before the game's next move (code review 2026-12-12)", () => {
    const audio = fakeAudio();
    // A new audio element is never muted by itself: the fake's next element would copy the one before.
    const create = (url: string): HTMLAudioElement => {
      const made = audio.create(url);
      Reflect.deleteProperty(made, "muted");
      return made;
    };
    const music = createMusic(urlOf, songsOf(twoSongs()), { create });
    music.update(run(gameOf(twoSongs()), next, next, next, { type: "setMute", value: true }));
    expect(audio.last()).toMatchObject({ muted: true });
    audio.end();
    expect(audio.made).toEqual(["blob:song", "blob:song2"]);
    expect(audio.last()).toMatchObject({ paused: false, muted: true });
    music.destroy();
  });

  it("a quiz with one song plays it again after it ends: there is no other", () => {
    const audio = fakeAudio();
    const music = createMusic(urlOf, songsOf(musicFile()), { create: audio.create });
    music.update(run(fresh(), next, next, next));
    audio.end();
    audio.end();
    expect(audio.made).toEqual(["blob:song", "blob:song", "blob:song"]);
    music.destroy();
  });

  it("without a way to the quiz's files there is no music, and nothing fails", () => {
    const audio = fakeAudio();
    const music = createMusic(undefined, [], { create: audio.create });
    music.update(run(fresh(), next, next, next));
    expect(audio.made).toEqual([]);
  });
});

describe("music in a break", () => {
  it("plays the quiz's songs one after the other, rests while it is paused and stops when it ends", () => {
    expect(songsOf(twoSongs())).toEqual(["song", "song2"]);
    const audio = fakeAudio();
    const music = createMusic(urlOf, songsOf(twoSongs()), { create: audio.create });
    const onBreak = run(gameOf(twoSongs()), { type: "break", minutes: 5 });
    music.update(onBreak);
    expect(audio.made).toEqual(["blob:song"]);
    expect(audio.last()).toMatchObject({ paused: false, loop: false });
    audio.end();
    audio.end();
    expect(audio.made).toEqual(["blob:song", "blob:song2", "blob:song"]); // round again, never the same twice in a row
    music.update(run(onBreak, { type: "breakToggle" }));
    expect(audio.last().paused).toBe(true);
    music.update(run(onBreak, { type: "uncover" }));
    expect(audio.last().paused).toBe(true); // the break is over: the song is let go
    // A quiz without songs has a silent break.
    const silent = fakeAudio();
    createMusic(urlOf, [], { create: silent.create }).update(onBreak);
    expect(silent.made).toEqual([]);
  });

  it("the next break goes on where the last one stopped — also in a player started again from the saved place", () => {
    const audio = fakeAudio();
    const music = createMusic(urlOf, songsOf(twoSongs()), { create: audio.create });
    const game = gameOf(twoSongs());
    const onBreak = run(game, { type: "break", minutes: 5 });
    music.update(onBreak);
    audio.end();
    audio.last().currentTime = 42.5;
    expect(music.breakPlace()).toEqual({ song: "song2", ms: 42_500 });
    music.update(run(onBreak, { type: "uncover" }));
    expect(music.breakPlace()).toEqual({ song: "song2", ms: 42_500 }); // kept after the break
    music.update(run(game, { type: "break", minutes: 5 }));
    expect(audio.made.at(-1)).toBe("blob:song2");
    expect(audio.last()).toMatchObject({ paused: false, currentTime: 42.5 });
    music.destroy();
    const again = fakeAudio();
    const reloaded = createMusic(urlOf, songsOf(twoSongs()), { create: again.create, place: { song: "song2", ms: 42_500 } });
    expect(reloaded.breakPlace()).toEqual({ song: "song2", ms: 42_500 });
    reloaded.update(onBreak);
    expect(again.made).toEqual(["blob:song2"]);
    expect(again.last().currentTime).toBe(42.5);
    reloaded.destroy();
  });

  it("plays between two rounds too — the answers ahead, the points, the standings — as one stretch with the breaks", () => {
    const game = gameOf(twoSongs());
    const names = game.screens.map((screen, index) => (screen.interval ? at({ ...game, index }) : null)).filter((name) => name !== null);
    expect(names).toEqual(["answers r1", "score r1", "board r1"]);
    const indexOf = (name: string): number => game.screens.findIndex((_screen, index) => at({ ...game, index }) === name);
    const audio = fakeAudio();
    const music = createMusic(urlOf, songsOf(twoSongs()), { create: audio.create });
    music.update({ ...game, index: indexOf("answers r1") });
    expect(audio.made).toEqual(["blob:song"]);
    expect(audio.last().paused).toBe(false);
    audio.last().currentTime = 12;
    // The answer slides are the host's to read: no music under them, and the points go on where it stopped.
    music.update({ ...game, index: indexOf("answers r1") + 1 });
    expect(audio.last().paused).toBe(true);
    expect(music.breakPlace()).toEqual({ song: "song", ms: 12_000 });
    music.update({ ...game, index: indexOf("score r1") });
    expect(audio.last()).toMatchObject({ paused: false, currentTime: 12 });
    // From the points to the standings and into a break started there it is one song, never started again.
    const made = audio.made.length;
    music.update({ ...game, index: indexOf("board r1") });
    music.update(run({ ...game, index: indexOf("board r1") }, { type: "break", minutes: 5 }));
    expect(audio.made.length).toBe(made);
    expect(audio.last().paused).toBe(false);
    // A quiz without songs stays silent there.
    const silent = fakeAudio();
    createMusic(urlOf, [], { create: silent.create }).update({ ...game, index: indexOf("score r1") });
    expect(silent.made).toEqual([]);
    music.destroy();
  });
});
