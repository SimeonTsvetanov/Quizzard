// Shared by the tests of "earlier answers" (online EARLIER-ANSWERS.md): one scripted game over a standard round, a Golden
// pyramid and a Safe — answers, a cleared one, Back inside a round, a question's and the pyramid's time running out, a
// phone reloading, a team joining late, the host's link lost, the end — with every frame of every direction written down
// in order. fixtures/frames-0.82.1.txt is this game as 0.82.1 (94a9a94) played it, recorded before the feature was built.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { step } from "@simeonts/quizzard-quiz-player";
import { type ExtensionHost, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { type OnlineOptions, onlineExtension } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import type { FakeSocket } from "./fake-socket.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizFile, quizOf } from "./quiz.ts";
import { LABELS, indexOf } from "./two-questions.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
const list = (id: string, asks: number): Round["questions"][number] => ({ id, kind: "text", prompt: `${id}?`, answer: { type: "list", items: Array.from({ length: asks }, (_, index) => `Item ${String(index)}`) } });

const ROUNDS: readonly Round[] = [
  {
    id: "r1", kind: "standard", name: "First", defaults: DEFAULTS, questions: [
      { id: "a1", kind: "text", prompt: "Capital of France?", answer: { type: "open", text: "Paris" } },
      { id: "a2", kind: "text", prompt: "Which planet?", answer: { type: "choice", options: [{ id: "x", text: "Mars" }, { id: "y", text: "Venus" }], correct: ["x"] } },
      { id: "a3", kind: "text", prompt: "How many?", answer: { type: "number", value: 7 } },
      { id: "a4", kind: "text", prompt: "Is it so?", answer: { type: "trueFalse", correct: true } },
    ],
  },
  { id: "r2", kind: "pyramid", name: "Pyramid", defaults: DEFAULTS, questions: [list("b1", 1), list("b2", 2), list("b3", 3), list("b4", 4)] },
  { id: "r3", kind: "safe", name: "Safe", defaults: DEFAULTS, questions: [4, 2].map((digit, index) => ({ id: `c${String(index + 1)}`, kind: "text", prompt: "Digit?", answer: { type: "digit", digit } })), data: { bonus: 3 } },
];

/** The quiz of the scripted game. */
export const RECORDED_FILE: QuizFile = quizFile(ROUNDS);

const text = (value: string): { readonly type: "open"; readonly text: string } => ({ type: "open", text: value });
const items = (...values: readonly string[]): { readonly type: "list"; readonly items: readonly string[] } => ({ type: "list", items: values });

/** A room whose host socket's incoming texts are written down with the rest. */
class RecordingRoom extends FakeRoom {
  readonly lines: string[] = [];
  private heardPhones = 0;

  /** `isOld`: a room of before the earlier answers — its picture does not say that it can keep a round's sheet. */
  constructor(private readonly isOld: boolean) {
    super();
  }

  readonly record = (url: string): FakeSocket => {
    const socket = this.createSocket(url);
    const hear = socket.hear.bind(socket);
    const send = socket.send.bind(socket);
    socket.hear = (data) => {
      const text = this.isOld ? String(data).replace(',"sheet":true', "") : String(data);
      this.lines.push(`room>host ${text}`);
      hear(text);
    };
    socket.send = (data) => { this.lines.push(`host>room ${data}`); send(data); };
    return socket;
  };

  /** Lets the queue through, then writes down what the phones were sent meanwhile. */
  override settle(): void {
    super.settle();
    for (const { to, message } of this.toPhones.slice(this.heardPhones)) this.lines.push(`room>${to} ${wrapFrame(message)}`);
    this.heardPhones = this.toPhones.length;
  }
}

/** The token the room gave the first seated phone. */
function tokenOf(room: FakeRoom, conn: string): string {
  const joined = room.toPhones.map((sent) => (sent.to === conn ? sent.message : null)).find((message) => message?.t === "joined");
  return joined?.t === "joined" ? joined.token : "";
}

/** What the script does with: the room, the running player and the two moves it repeats. */
interface Script {
  readonly room: RecordingRoom;
  readonly player: ExtensionHost;
  readonly next: () => void;
  readonly timeUp: () => void;
}

/** The standard round: answers, one cleared, Back to an earlier question, its time up, a reload, a team that joins late. */
function playFirst({ room, player, next, timeUp }: Script): void {
  next();
  next();
  room.phone("p1", { t: "answer", q: "a1", n: 1, given: text("Paris") }, { t: "answer", q: "a1", n: 2, given: text("Lima") });
  room.phone("p2", { t: "answer", q: "a1", n: 1, given: text("Rome") });
  next();
  room.phone("p1", { t: "answer", q: "a2", n: 3, given: { type: "choice", picked: ["x"] } }, { t: "answer", q: "a1", n: 4, given: text("too late") });
  player.dispatch({ type: "back" });
  room.settle();
  next();
  room.phone("p2", { t: "answer", q: "a2", n: 2, given: { type: "choice", picked: ["y"] } });
  next();
  room.closePhone("p1");
  room.phone("p1b", { t: "back", seat: 1, token: tokenOf(room, "p1"), n: 4 });
  room.phone("p1b", { t: "answer", q: "a3", n: 5, given: { type: "number", text: "7" } }, { t: "answer", q: "a3", n: 6, given: null });
  timeUp();
  room.phone("p2", { t: "answer", q: "a3", n: 3, given: { type: "number", text: "8" } });
  next();
  room.phone("p3", { t: "join", name: "Late", hero: "duck" });
  room.settle();
  room.phone("p3", { t: "answer", q: "a4", n: 1, given: { type: "trueFalse", value: true } });
  room.cutHost();
  room.settle();
}

/** Next until a screen of a kind is on show; where an answer waits for its mark, a jump goes on without it. */
function walkTo({ player, next }: Script, screen: string): void {
  for (let moves = 0; moves < 40 && player.getState().screens[player.getState().index]?.screen !== screen; moves += 1) {
    const at = player.getState().index;
    next();
    if (player.getState().index === at) player.dispatch({ type: "jump", index: at + 1 });
  }
}

/**
 * Plays the scripted game from the lobby to the end.
 * @param options - what the host's extension gets besides (the switch of the earlier answers)
 * @param wait - lets the host's reconnect timer run (fake timers)
 * @param isOldRoom - the room does not say that it can keep a round's sheet
 * @returns every frame, one per line: who sent it to whom, then its text
 */
export async function recordedGame(options: Partial<OnlineOptions>, wait: () => void, isOldRoom = false): Promise<readonly string[]> {
  const room = new RecordingRoom(isOldRoom);
  const quiz = quizOf(RECORDED_FILE);
  const extension = onlineExtension({ quiz, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS, createSocket: room.record, fetch: room.fetch, random: () => 0, ...options });
  const wrapped = extension.step(step);
  const game = gameOf(RECORDED_FILE, 2);
  const player = playerOf((state, action) => wrapped(state, action, screenKinds, quiz), step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, quiz));
  extension.attach(player);
  await extension.open();
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "banana-nerd" });
  room.phone("p2", { t: "join", name: "Cats", hero: "cactus-cool" });
  room.settle();
  const script: Script = {
    room,
    player,
    next: () => { player.dispatch({ type: "next" }); room.settle(); },
    timeUp: () => {
      if (player.getState().timer.status !== "running") player.dispatch({ type: "timerToggle" });
      player.dispatch({ type: "tick", ms: player.getState().timer.leftMs + 1 });
      room.settle();
    },
  };
  playFirst(script);
  wait();
  room.settle();
  walkTo(script, "pyramid");
  room.phone("p1b", { t: "answer", q: "b1", n: 7, given: items("Item 0") }, { t: "answer", q: "b3", n: 8, given: items("Item 0", "x", "") });
  room.phone("p2", { t: "answer", q: "b4", n: 4, given: items("a", "b", "c", "d") });
  script.timeUp();
  walkTo(script, "question");
  room.phone("p2", { t: "answer", q: "c1", n: 5, given: { type: "digit", digit: 4 } });
  walkTo(script, "final");
  return room.lines;
}
