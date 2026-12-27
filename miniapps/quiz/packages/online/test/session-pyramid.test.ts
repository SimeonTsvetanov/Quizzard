// A Golden pyramid's screen asks its four questions at once (ON-07b): the host's `show` carries the first as `q` and the
// others in `more`, the phones answer any of them, the lock freezes them all and the game takes every team's answers to
// each — through the session and a room run by online-core's `roomStep`. A question already final is not asked again.
import { type GameState, restore, step, toSaved } from "@simeonts/quizzard-quiz-player";
import { screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { describe, expect, it } from "vitest";
import { ASKS_MAX, MAX_SEATS, PHONE_FRAME_MAX_BYTES, utf8Length, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { HOST_DOWN_MAX_BYTES, onlineExtension, onlineOf, savedPart, showOf } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { MARK_FILE, list } from "./marking-quiz.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizOf } from "./quiz.ts";
import { LABELS, indexOf } from "./two-questions.ts";
import { started, tableOf } from "./walk.ts";

const QUIZ = quizOf(MARK_FILE);
const table = tableOf(MARK_FILE);

/** Owls (p1) and Cats (p2) in the room, the game on the Golden pyramid's screen. */
async function onPyramid() {
  const room = new FakeRoom();
  const extension = onlineExtension({ quiz: QUIZ, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS, createSocket: room.createSocket, fetch: room.fetch, random: () => 0 });
  const wrapped = extension.step(step);
  const game = gameOf(MARK_FILE, 2);
  const player = playerOf((state, action) => wrapped(state, action, screenKinds, QUIZ), step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, QUIZ));
  extension.attach(player);
  await extension.open();
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "wizard" });
  room.phone("p2", { t: "join", name: "Cats", hero: "duck" });
  room.settle();
  player.dispatch({ type: "next" });
  player.dispatch({ type: "jump", index: indexOf(player.getState(), "pyramid", "r2") });
  room.settle();
  return { room, player };
}

/** The questions a game's show asks of the phones, the first as `q`. */
function askedBy(state: GameState): readonly string[] {
  const show = showOf(state, QUIZ);
  return show?.at === "question" ? [show.q.id, ...(show.more ?? []).map((question) => question.id)] : [];
}

/** Owls and Cats on the Golden pyramid's screen, without a room: the game alone. */
function pyramidGame(): GameState {
  const game = started(table, MARK_FILE, ["Owls", "Cats"]);
  return table.move(game, { type: "jump", index: indexOf(game, "pyramid", "r2") });
}

/** The game once the screen's time has run out on the host's device. */
function timedOut(state: GameState): GameState {
  const running = state.timer.status === "running" ? state : table.move(state, { type: "timerToggle" });
  return table.move(running, { type: "tick", ms: running.timer.leftMs + 1 });
}

/** The game as the player stores it (`write`) and opens it again after a reload (its restore, then the extension's `read`). */
function reloaded(state: GameState, change: (online: Readonly<Record<string, unknown>>) => unknown = (online) => online): GameState {
  const written = savedPart({ quiz: QUIZ, key: () => "k3y" }).write(state);
  const saved = { ...toSaved(state), online: change(written["online"] as Readonly<Record<string, unknown>>) };
  return savedPart({ quiz: QUIZ, key: () => null }).read(restore(gameOf(MARK_FILE, 2), saved, QUIZ), saved);
}

describe("a Golden pyramid online", () => {
  it("the show asks all four questions: the first as q, the others in more, in order", async () => {
    const { room } = await onPyramid();
    const show = room.sent("show").at(-1)?.show;
    expect(show).toMatchObject({ at: "question", q: { id: "p1", type: "list", asks: 1 }, more: [{ id: "p2", asks: 2 }, { id: "p3", asks: 3 }, { id: "p4", asks: 4 }] });
  });

  it("phones answer any of them; Next locks once and the game takes every team's answer to each", async () => {
    const { room, player } = await onPyramid();
    room.phone("p1", { t: "answer", q: "p3", n: 2, given: list("Danube", "Rhine", "Elbe") }, { t: "answer", q: "p1", n: 3, given: list("Oder") });
    room.phone("p2", { t: "answer", q: "p4", n: 2, given: list("Vistula", "Elbe", "Oder", "Rhine") });
    player.dispatch({ type: "next" });
    room.settle();
    expect(room.sent("lock")).toEqual([expect.objectContaining({ q: "p1" })]);
    const online = onlineOf(player.getState());
    const [owls, cats] = player.getState().teams.map((team) => online?.sheets[team.id]);
    expect(owls?.answers).toMatchObject({ p1: list("Oder"), p3: list("Danube", "Rhine", "Elbe") });
    expect(cats?.answers).toMatchObject({ p4: list("Vistula", "Elbe", "Oder", "Rhine") });
    expect(owls?.locked).toEqual(expect.arrayContaining(["p1", "p2", "p3", "p4"]));
    expect(player.getState().screens[player.getState().index]?.screen).not.toBe("pyramid");
  });

  // Moni's game of 2026-12-25: every team wrote all ten answers, the time ran out, and the marking had the first only.
  // The time running out makes every team's answer final on the host's device before the room froze any; the show then
  // named the first question alone, and the room froze only that one.
  it("the time runs out: the show still asks all four, the lock freezes them all and every answer reaches the sheets", async () => {
    const { room, player } = await onPyramid();
    const given = { p1: list("Oder"), p2: list("Danube", "Rhine"), p3: list("Danube", "Rhine", "Elbe"), p4: list("Vistula", "Elbe", "Oder", "Rhine") };
    for (const conn of ["p1", "p2"]) room.phone(conn, ...Object.entries(given).map(([q, answer], index) => ({ t: "answer" as const, q, n: index + 2, given: answer })));
    room.settle();
    if (player.getState().timer.status !== "running") player.dispatch({ type: "timerToggle" });
    player.dispatch({ type: "tick", ms: player.getState().timer.leftMs + 1 });
    expect(["done", "cue"]).toContain(player.getState().timer.status);
    room.settle();
    const shows = room.sent("show").flatMap(({ show }) => (show.at === "question" ? [[show.q.id, ...(show.more ?? []).map((question) => question.id)]] : []));
    expect(shows.length).toBeGreaterThan(0);
    for (const ids of shows) expect(ids).toEqual(["p1", "p2", "p3", "p4"]);
    expect(room.sent("lock")).toEqual([expect.objectContaining({ q: "p1" })]);
    const online = onlineOf(player.getState());
    expect(online?.open).toBeUndefined();
    for (const team of player.getState().teams) {
      expect(online?.sheets[team.id]?.answers).toEqual(given);
      expect(online?.sheets[team.id]?.locked).toEqual(expect.arrayContaining(["p1", "p2", "p3", "p4"]));
    }
  });

  it("the questions of an opening are kept with the open question, also once a team has answered", async () => {
    const { player } = await onPyramid();
    expect(onlineOf(player.getState())?.open).toEqual({ q: "p1", answered: [], more: ["p2", "p3", "p4"] });
    const answered = table.apply(player.getState(), { type: "answered", q: "p1", seat: 1 });
    expect(onlineOf(answered)?.open?.more).toEqual(["p2", "p3", "p4"]);
  });

  it("the host's page reloaded after the time ran out, before the room's answers came: the show still asks all four, and they are taken", () => {
    const up = timedOut(pyramidGame());
    expect(onlineOf(up)).toMatchObject({ phase: "locking", open: { q: "p1", more: ["p2", "p3", "p4"] } });
    for (const team of up.teams) expect(onlineOf(up)?.sheets[team.id]?.locked).toEqual(expect.arrayContaining(["p1", "p2", "p3", "p4"]));
    const back = reloaded(up);
    expect(onlineOf(back)).toMatchObject({ phase: "locking", open: { q: "p1", more: ["p2", "p3", "p4"] } });
    expect(askedBy(back)).toEqual(["p1", "p2", "p3", "p4"]);
    const given = { p1: list("Oder"), p2: list("Danube", "Rhine"), p3: list("Danube", "Rhine", "Elbe"), p4: list("Vistula", "Elbe", "Oder", "Rhine") };
    const frozen = (["p2", "p3", "p4", "p1"] as const).reduce((game, q) => table.apply(game, { type: "frozen", q, by: { 1: given[q], 2: given[q] } }), back);
    expect(onlineOf(frozen)?.open).toBeUndefined();
    for (const team of frozen.teams) expect(onlineOf(frozen)?.sheets[team.id]?.answers).toEqual(given);
  });

  it("a game saved by 0.82 in the middle of a pyramid (its open question names no others): they are read off the sheets once, and kept when the time runs out", () => {
    const back = reloaded(pyramidGame(), (online) => ({ ...online, open: { q: "p1", answered: [] } }));
    expect(onlineOf(back)?.open).toEqual({ q: "p1", answered: [], more: ["p2", "p3", "p4"] });
    expect(askedBy(timedOut(back))).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("a question already final is not in `more`", async () => {
    const { player } = await onPyramid();
    const frozen = table.apply(player.getState(), { type: "frozen", q: "p3", by: {} });
    const show = showOf(frozen, QUIZ);
    expect(show?.at === "question" ? [show.q.id, ...(show.more ?? []).map((question) => question.id)] : []).toEqual(["p1", "p2", "p4"]);
  });

  it("the largest frozen set — every seat's answer to each of the four as large as a phone frame — is read by the host", () => {
    const by = Object.fromEntries(Array.from({ length: MAX_SEATS }, (_, index) => [index + 1, { type: "open" as const, text: "\\".repeat(Math.floor(PHONE_FRAME_MAX_BYTES / 2)) }]));
    const more = Array.from({ length: ASKS_MAX - 1 }, (_, index) => ({ q: `${"0".repeat(127)}${String(index)}`, by }));
    expect(utf8Length(wrapFrame({ t: "answers", q: "q".repeat(128), by, more }))).toBeLessThanOrEqual(HOST_DOWN_MAX_BYTES);
  });
});
