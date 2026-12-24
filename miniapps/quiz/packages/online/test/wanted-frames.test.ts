// What a room is told of a question a file is still wanted for (agents media PLAN fence 2): nothing of the wanted file.
// The creator strips it before a game starts (miniapp test/wanted-travel.test.ts); here the host is given a quiz that
// still has it, and plays it from the lobby to the end.
import type { Question, QuizFile } from "@simeonts/quizzard-quiz-core/play";
import { step } from "@simeonts/quizzard-quiz-player";
import { screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onlineExtension } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { LABELS, ROUNDS, indexOf } from "./two-questions.ts";

const asking = (question: Question): Question => ({
  ...question,
  wanted: { type: "audio", what: "The secret anthem", name: "Secret", free: { file: "File:Secret.ogg" } },
  answerWanted: { type: "video", what: "A secret scene" },
});
const FILE: QuizFile = quizFile(ROUNDS.map((round) => ({ ...round, questions: round.questions.map(asking) })));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("no frame of a whole game, to the room or to a phone, says that a file is wanted", async () => {
  const room = new FakeRoom();
  const quiz = quizOf(FILE);
  const extension = onlineExtension({ quiz, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS, holdUpdates: () => () => undefined, createSocket: room.createSocket, fetch: room.fetch, random: () => 0 });
  const wrapped = extension.step(step);
  const game = gameOf(FILE, 2);
  const player = playerOf((state, action) => wrapped(state, action, screenKinds, quiz), step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, quiz));
  extension.attach(player);
  await extension.open();
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "banana-nerd" });
  room.settle();
  for (let moves = 0; moves < 60 && player.getState().index < player.getState().screens.length - 1; moves += 1) {
    player.dispatch({ type: "next" });
    room.settle();
  }
  expect(player.getState().index).toBe(player.getState().screens.length - 1);
  const frames = [...room.sockets.flatMap((socket) => socket.sent), ...room.toPhones.map((sent) => JSON.stringify(sent.message))];
  expect(frames.filter((frame) => frame.includes("q1")).length).toBeGreaterThan(0);
  expect(frames.filter((frame) => /wanted|secret/i.test(frame))).toEqual([]);
});
