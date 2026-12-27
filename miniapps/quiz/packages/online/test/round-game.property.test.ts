// The promise of "the quizmaster has your answers", with the real host game (docs/online/EARLIER-ANSWERS.md A2, §3):
// seeded random evenings of two rounds — teams typing on any question shown, clearing, joining late, dropping, reloading;
// the host pressing Next and Back, his time running out, his link lost, his page reloaded with frames in flight. After
// each round every phone reads "held", and what the host's game counts is what that phone was told is saved.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { phoneHandedIn } from "@simeonts/quizzard-quiz-online-core";
import { RoundGame, type TeamPhone, written } from "./round-game.ts";

const GAMES = 250;
const SEED = 20_261_227;

/** A small seeded random source (mulberry32). */
function rngOf(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** One phone does something: comes back, drops, reloads, or changes an answer. */
function phoneTurn(phone: TeamPhone, rng: () => number): void {
  if (!phone.isOn) { phone.connect(); return; }
  const dice = rng();
  if (dice < 0.12) { phone.drop(dice < 0.05); return; }
  const open = [...phone.model.answers, ...phone.model.earlier];
  const picked = open[Math.floor(rng() * open.length)];
  if (picked !== undefined) phone.type(picked.q, rng() < 0.15 ? null : `v${String(Math.floor(rng() * 1e6))}`);
}

/** The host does something, or some of what is on its way arrives. */
function hostTurn(game: RoundGame, rng: () => number): void {
  const dice = rng();
  if (dice < 0.5) game.room.letThrough(1 + Math.floor(rng() * 3));
  else if (dice < 0.75) game.press({ type: "next" });
  else if (dice < 0.85 && game.screen.startsWith("question") && !game.screen.endsWith("q1")) game.press({ type: "back" });
  else if (dice < 0.9 && game.screen.startsWith("question")) game.press({ type: "tick", ms: game.state.timer.leftMs + 1 });
  else if (dice < 0.94) game.room.cutHost();
  else if (dice < 0.97) game.reload();
  else vi.advanceTimersByTime(40_000);
}

/** Every link is back and everything has arrived. */
function calm(game: RoundGame): void {
  game.room.now += 20_000;
  for (const phone of game.phones) if (!phone.isOn) phone.connect();
  game.settle();
  vi.advanceTimersByTime(40_000);
  game.settle();
}

/** Plays the round `id` at random, then leaves its questions. */
function playRound(game: RoundGame, id: string, rng: () => number): void {
  game.goTo("question", `${id}q1`);
  for (let left = 10 + Math.floor(rng() * 40); left > 0 && game.screen.startsWith("question"); left -= 1) {
    game.room.now += 700;
    const phone = game.phones[Math.floor(rng() * game.phones.length)];
    if (rng() < 0.03 && game.phones.length < 4) game.join();
    else if (rng() < 0.5 && phone !== undefined) phoneTurn(phone, rng);
    else hostTurn(game, rng);
  }
  calm(game);
  for (let left = 12; left > 0 && game.screen.startsWith("question"); left -= 1) { game.next(); calm(game); }
}

/** What a phone was told is saved of its round, by question: the text of each answer. */
function confirmedOn(phone: TeamPhone): Readonly<Record<string, string>> {
  return Object.fromEntries((phone.model.sheet?.confirmed ?? []).flatMap(({ q, given }) => (given?.type === "open" ? [[q, given.text]] : [])));
}

describe("a round's sheet with the real host game", () => {
  it(`what the host counts is what each phone was told is saved, and the phone says so, in ${String(GAMES)} games`, { timeout: 120_000 }, async () => {
    let answers = 0;
    for (let index = 0; index < GAMES; index += 1) {
      const seed = SEED + index;
      const rng = rngOf(seed);
      const game = await RoundGame.open([written("a", 1 + Math.floor(rng() * 4)), written("b", 2)], 1 + Math.floor(rng() * 2));
      for (const id of ["a", "b"]) {
        playRound(game, id, rng);
        expect(game.screen, `game ${String(seed)}: round ${id} was left`).toBe("answers");
        game.phones.forEach((phone, place) => {
          const saved = confirmedOn(phone);
          const counted = Object.fromEntries(Object.entries(game.counted(place)).filter(([q]) => q.startsWith(id)));
          expect(counted, `game ${String(seed)} round ${id} team ${String(place)}`).toEqual(saved);
          expect(phoneHandedIn(phone.model), `game ${String(seed)} round ${id} team ${String(place)}`).toMatchObject({ state: "held", sent: Object.keys(saved).length, missing: [] });
          answers += Object.keys(saved).length;
        });
      }
      game.close();
    }
    expect(answers).toBeGreaterThan(GAMES);
  });
});
