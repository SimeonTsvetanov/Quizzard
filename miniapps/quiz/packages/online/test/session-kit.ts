// Shared by the session's tests of the host-side review: the two-question quiz's game opened as a room on the fake room,
// the session made directly (its lock wait and "Try again" are not the player extension's), two phones seated (Owls =
// seat 1 on p1, Cats = seat 2 on p2) and Start pressed, and a reload that reads the saved game back.
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { step } from "@simeonts/quizzard-quiz-player";
import { type ExtensionHost, screenKinds } from "@simeonts/quizzard-quiz-player/kit";
import { type Session, createSession, gameExtension, onlineOf, readHostKey } from "../src/host/index.ts";
import { FakeRoom } from "./fake-room.ts";
import { playerOf } from "./player-host.ts";
import { gameOf, quizOf } from "./quiz.ts";
import { FILE, LABELS, indexOf } from "./two-questions.ts";

/** The two-question quiz as the solo moves read it. */
export const QUIZ = quizOf(FILE);

/** A session, its player and the update hold's count. */
export interface Hosted {
  readonly room: FakeRoom;
  readonly session: Session;
  readonly player: ExtensionHost;
  readonly detach: () => void;
  /** Writes the game as the player saves it (through JSON, as storage does). */
  save(): unknown;
}

/** A session on the room for a game; a saved game, when given, is read back into it first (a reload). */
export function hosted(room: FakeRoom, initial: GameState, saved?: unknown): Hosted {
  let key: string | null = null;
  const game = gameExtension({ quiz: QUIZ, key: () => key });
  const wrapped = game.step(step);
  const session = createSession(
    { quiz: QUIZ, rooms: "https://rooms.test", site: "https://quizmage.test", lang: "en", labels: LABELS, createSocket: room.createSocket, fetch: room.fetch, random: () => 0 },
    { apply: (state, action) => game.apply(state, action, screenKinds), key: () => key, setKey: (given) => { key = given; } },
  );
  if (saved !== undefined) key = readHostKey(saved);
  const restored = saved === undefined ? initial : game.saved.read(initial, saved);
  const player = playerOf((state, action) => wrapped(state, action, screenKinds, QUIZ), restored);
  const detach = session.attach(player);
  return { room, session, player, detach, save: () => JSON.parse(JSON.stringify(game.saved.write(player.getState()))) as unknown };
}

/** A new game of two default teams on its teams screen. */
export function onTeams(): GameState {
  const game = gameOf(FILE, 2);
  return step(game, { type: "jump", index: indexOf(game, "teams") }, screenKinds, QUIZ);
}

/** A room opened from the teams screen, Owls and Cats seated, Start pressed: the game plays exactly them. */
export async function startedRoom(room = new FakeRoom()): Promise<Hosted & { readonly owls: string; readonly cats: string }> {
  const made = hosted(room, onTeams());
  await made.session.open();
  room.settle();
  room.phone("p1", { t: "join", name: "Owls", hero: "banana-nerd" });
  room.phone("p2", { t: "join", name: "Cats", hero: "cactus-cool" });
  room.settle();
  made.player.dispatch({ type: "next" });
  room.settle();
  const seats = onlineOf(made.player.getState())?.seats ?? {};
  const teamOf = (seat: number): string => Object.entries(seats).find(([, taken]) => taken === seat)?.[0] ?? "";
  return { ...made, owls: teamOf(1), cats: teamOf(2) };
}

/**
 * Moves the game to a screen by a jump and lets the room hear it.
 * @param made - the session and its room
 * @param screen - the screen's kind
 * @param id - its question or round (`""` = the first of its kind)
 */
export function jumpTo(made: Pick<Hosted, "room" | "player">, screen: string, id = ""): void {
  made.player.dispatch({ type: "jump", index: indexOf(made.player.getState(), screen, id) });
  made.room.settle();
}

/** The question on show, if any. */
export function questionOnShow(state: GameState): string | undefined {
  return state.screens[state.index]?.questionId;
}
