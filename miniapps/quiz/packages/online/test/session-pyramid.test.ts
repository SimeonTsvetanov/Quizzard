// A Golden pyramid's screen asks its four questions at once (ON-07b): the host's `show` carries the first as `q` and the
// others in `more`, the phones answer any of them, the lock freezes them all and the game takes every team's answers to
// each — through the session and a room run by online-core's `roomStep`. A question already final is not asked again.
import { step } from "@simeonts/quizzard-quiz-player";
import { screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { describe, expect, it } from "vitest";
import { ASKS_MAX, MAX_SEATS, PHONE_FRAME_MAX_BYTES, utf8Length, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { HOST_DOWN_MAX_BYTES, onlineExtension, onlineOf, showOf } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { MARK_FILE, list } from "./marking-quiz.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizOf } from "./quiz.ts";
import { LABELS, indexOf } from "./two-questions.ts";
import { tableOf } from "./walk.ts";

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
