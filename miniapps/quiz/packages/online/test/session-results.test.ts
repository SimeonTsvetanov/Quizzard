// What each phone is told while the host marks (ON-07b; ARCHITECTURE §6 steps 7–9; SPEC O4, O6), through the session and a
// room run by online-core's `roomStep`: at the reveal "wait" for a written answer — but a perfect match is right with its
// points at once —, after each mark (and its Undo, and points typed by hand) only the seats it changed (none for a ✓ on
// a perfect match), in the frames `resultFrames` makes; a tapped
// question's result at once; and a phone that comes back after the reveal — its socket closed, or replaced by a newer one
// — is told its results again (the room keeps none).
import type { Result } from "@simeonts/quizzard-quiz-online-core";
import { resultFrames } from "@simeonts/quizzard-quiz-online-core";
import { step } from "@simeonts/quizzard-quiz-player";
import { screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type OnlineAction, onlineExtension } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizOf } from "./quiz.ts";
import { FILE, LABELS, indexOf } from "./two-questions.ts";
import { tableOf } from "./walk.ts";

const QUIZ = quizOf(FILE);
const table = tableOf(FILE);
const TOKEN = "T000000000000000000001";

/** Owls (seat 1, phone p1) wrote "Paris" and true, Cats (seat 2, p2) "Lyon" and nothing; the host is on q1's reveal. */
async function onReveal() {
  const room = new FakeRoom();
  const extension = onlineExtension({ quiz: QUIZ, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS, createSocket: room.createSocket, fetch: room.fetch, random: () => 0 });
  const wrapped = extension.step(step);
  const game = gameOf(FILE, 2);
  const player = playerOf((state, action) => wrapped(state, action, screenKinds, QUIZ), step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, QUIZ));
  extension.attach(player);
  await extension.open();
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "wizard" });
  room.phone("p2", { t: "join", name: "Cats", hero: "duck" });
  room.settle();
  player.dispatch({ type: "next" });
  player.dispatch({ type: "jump", index: indexOf(player.getState(), "question", "q1") });
  room.settle();
  room.phone("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
  room.phone("p2", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Lyon" } });
  player.dispatch({ type: "next" });
  room.settle();
  room.phone("p1", { t: "answer", q: "q2", n: 2, given: { type: "trueFalse", value: true } });
  player.dispatch({ type: "next" });
  room.settle();
  player.dispatch({ type: "jump", index: indexOf(player.getState(), "answer", "q1") });
  room.settle();
  const act = (action: OnlineAction): void => {
    player.adopt(table.apply(player.getState(), action));
    room.settle();
  };
  const [owls, cats] = player.getState().teams.map((team) => team.id);
  return { room, player, act, owls: owls ?? "", cats: cats ?? "" };
}

/** Each phone's `result` frames, in order. */
function resultsTo(room: FakeRoom, conn: string): readonly Result[] {
  return room.toPhones.flatMap((sent) => (sent.to === conn && sent.message.t === "result" ? [sent.message.result] : []));
}

const paris = (mark: Result["mark"], points: number | null): Result => ({ q: "q1", no: 1, text: "?", right: "Paris", own: { type: "open", text: "Paris" }, mark, points });
const lyon = (mark: Result["mark"], points: number | null): Result => ({ q: "q1", no: 1, text: "?", right: "Paris", own: { type: "open", text: "Lyon" }, mark, points });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the phones' results while the host marks", () => {
  it("at the reveal a perfect match is right, another answer waits; after each mark and Undo only the seats it changed, in resultFrames' frames", async () => {
    const { room, act, owls, cats } = await onReveal();
    expect(room.sent("result").map((frame) => frame.to)).toEqual([{ 1: paris("right", 1), 2: lyon("wait", null) }]);
    const steps: [OnlineAction, Readonly<Record<number, Result>>][] = [
      // The host's ✗ on the perfect match, and its Undo back to the app's right.
      [{ type: "mark", q: "q1", teams: [owls], right: false, text: "Paris" }, { 1: paris("wrong", 0) }],
      [{ type: "undoMark" }, { 1: paris("right", 1) }],
      // His ✓ on it changes nothing the phone was told: no frame.
      [{ type: "mark", q: "q1", teams: [owls], right: true, text: "Paris" }, {}],
      [{ type: "mark", q: "q1", teams: [cats], right: false, text: "Lyon" }, { 2: lyon("wrong", 0) }],
      [{ type: "undoMark" }, { 2: lyon("wait", null) }],
      [{ type: "mark", q: "q1", teams: [cats], right: true, text: "Lyon" }, { 2: lyon("right", 1) }],
    ];
    for (const [action, changed] of steps) {
      const before = room.sent("result").length;
      act(action);
      const frames = room.sent("result").slice(before);
      expect(frames).toEqual(resultFrames(changed, frames[0]?.n ?? 0));
      expect(frames.length > 0).toBe(Object.keys(changed).length > 0);
    }
    expect(resultsTo(room, "p1")).toEqual([paris("right", 1), paris("wrong", 0), paris("right", 1)]);
    expect(resultsTo(room, "p2")).toEqual([lyon("wait", null), lyon("wrong", 0), lyon("wait", null), lyon("right", 1)]);
  });

  it("points typed by hand: the seat hears its mark with no points of the question's own", async () => {
    const { room, act, player, owls, cats } = await onReveal();
    act({ type: "mark", q: "q1", teams: [owls, cats], right: true });
    player.dispatch({ type: "setScore", roundId: "r1", teamId: cats, value: 4 });
    room.settle();
    expect(resultsTo(room, "p2").at(-1)).toEqual(lyon("right", null));
    expect(resultsTo(room, "p1").at(-1)).toEqual(paris("right", 1));
  });

  it("a tapped question's result comes at its reveal, its mark and points at once", async () => {
    const { room, act, player, owls, cats } = await onReveal();
    act({ type: "mark", q: "q1", teams: [owls, cats], right: true });
    player.dispatch({ type: "next" });
    room.settle();
    expect(player.getState().screens[player.getState().index]?.questionId).toBe("q2");
    expect(resultsTo(room, "p1").at(-1)).toEqual({ q: "q2", no: 2, text: "?", right: "True", own: { type: "trueFalse", value: true }, mark: "right", points: 2 });
    expect(resultsTo(room, "p2").at(-1)).toEqual({ q: "q2", no: 2, text: "?", right: "True", own: null, mark: "wrong", points: 0 });
  });

  it("a phone that comes back after the reveal is told its results again; one that replaced its socket too", async () => {
    const { room, act, owls } = await onReveal();
    act({ type: "mark", q: "q1", teams: [owls], right: true });
    room.closePhone("p1");
    room.settle();
    room.phone("p1b", { t: "back", seat: 1, token: TOKEN, n: 2 });
    room.settle();
    expect(resultsTo(room, "p1b")).toEqual([paris("right", 1)]);
    // The newer socket takes the seat over from one the room still holds open.
    room.phone("p1c", { t: "back", seat: 1, token: TOKEN, n: 2 });
    room.settle();
    expect(resultsTo(room, "p1c")).toEqual([paris("right", 1)]);
  });
});
