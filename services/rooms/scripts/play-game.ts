// The measuring game (docs/online/ARCHITECTURE.md §4 "Rows written", §8 ON-03): 13 teams (the most) × 40 questions against the real
// `Room` in workerd — answers, locks, results, drops and late joins, the stage's screens around the questions (PLAN
// ON-08d: each answer, and per round of 10 its opening, "Pens down", its points and the leaderboard), the end and the
// wipe — three times: no socket dropped, one a question, every phone every question; and once more, every phone dropping,
// with the rounds' answers open until the round is left (EARLIER-ANSWERS.md): each team also changes an earlier answer. A Vitest file run by `pnpm rooms:measure` (vitest.measure.config.ts),
// because the rows are counted inside the object; it prints one `game-measured` line per game through src/log.ts.
import { type PhoneQuestion, ROOM_ROWS_MAX, type Seat } from "@simeonts/quizzard-quiz-online-core";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { log } from "../src/log.ts";
import type { RoomRows } from "../src/room-object.ts";
import { type Host, type Seated, type TestClock, comeBack, hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "../test/room-flow.ts";
import { traffic } from "../test/socket.ts";
import { resetGate } from "../test/support.ts";

const TEAMS = 13;
const QUESTIONS = 40;
/** Questions a round: each round adds its opening, "Pens down", its points and its leaderboard. */
const ROUND_QUESTIONS = 10;
/** Incoming WebSocket messages are billed 20 to one request (STACK §2). */
const MESSAGES_PER_REQUEST = 20;
/**
 * Rows SQLite reports for creating the room's two tables: 2 each in workerd (measured), which online-core's
 * `rowsWritten` does not count — the one difference between the two counts. A PIN drawn again creates them again.
 */
const TABLE_ROWS = 4;
/** Which sockets drop inside each question, after answering and before the lock. */
type Drops = "none" | "one" | "every";

/** A game in progress: the room, its host, the teams in play and each seat's running number. */
interface Game {
  readonly pin: string;
  readonly host: Host;
  readonly clock: TestClock;
  readonly teams: Seated[];
  readonly n: Map<Seat, number>;
  /** The rounds are declared: their answers stay open until the round is left. */
  readonly isSheet: boolean;
  heroes: number;
  drops: number;
}

/** Sends a host move and waits until the room acknowledged it. */
async function hostMove(game: Game, intent: Parameters<Host["send"]>[0]): Promise<void> {
  const n = game.host.send(intent);
  await game.host.host.next((message) => message.t === "ack" && message.n === n);
}

async function join(game: Game, name: string): Promise<void> {
  game.heroes += 1;
  const team = await joinTeam(game.pin, name, `hero-${String(game.heroes)}`);
  game.teams.push(team);
  game.n.set(team.seat, 0);
}

/** The lobby: every team joins, six of them change their name. */
async function lobby(clock: TestClock, isSheet: boolean): Promise<Game> {
  const opened = await openRoom();
  const game: Game = { pin: opened.pin, host: await hostIn(opened), clock, teams: [], n: new Map(), isSheet, heroes: 0, drops: 0 };
  for (let team = 1; team <= TEAMS; team += 1) await join(game, `Team ${String(team)}`);
  for (const team of game.teams.slice(0, 6)) {
    team.phone.send({ t: "edit", name: `Renamed ${String(team.seat)}`, hero: `hero-${String(team.seat)}` });
    await team.phone.nextOf("picture");
  }
  await hostMove(game, { t: "show", show: { at: "wait" } });
  return game;
}

/** The declared round a question is in: its key and the round's questions shown before. */
function roundOfQuestion(no: number): { readonly round: string; readonly soft: true; readonly earlier?: readonly PhoneQuestion[] } {
  const first = no - ((no - 1) % ROUND_QUESTIONS);
  const earlier = Array.from({ length: no - first }, (_, index) => question(first + index));
  return { round: `s${String(Math.ceil(no / ROUND_QUESTIONS))}`, soft: true, ...(earlier.length === 0 ? {} : { earlier }) };
}

/** Every team that is not on the round's first question changes its answer to the question before. */
async function changeEarlier(game: Game, no: number): Promise<void> {
  if (no % ROUND_QUESTIONS === 1) return;
  const q = question(no - 1).id;
  for (const team of game.teams) {
    const n = (game.n.get(team.seat) ?? 0) + 1;
    game.n.set(team.seat, n);
    team.phone.send({ t: "answer", q, n, given: { type: "open", text: `changed ${String(no)}` } });
    await team.phone.next((message) => message.t === "saved" && message.n === n);
  }
}

/** The question locked with the round's sheet, the receipts after its last one, and the answers it reveals then. */
async function leaveQuestion(game: Game, no: number): Promise<void> {
  const isLast = no % ROUND_QUESTIONS === 0;
  await hostMove(game, { t: "lock", q: question(no).id, ...(isLast ? { last: true as const } : {}) });
  if (!isLast) return;
  const first = no - ROUND_QUESTIONS + 1;
  const ids = Array.from({ length: ROUND_QUESTIONS }, (_, index) => question(first + index));
  await hostMove(game, { t: "receipt", to: Object.fromEntries(game.teams.map((team) => [team.seat, { round: roundOfQuestion(no).round, have: ids.map(({ id }) => ({ q: id, n: 1 })) }])) });
  for (const { id, no: number, of, text } of ids) {
    await hostMove(game, { t: "show", show: { at: "answer", q: { id, no: number, of, text }, right: "Paris" } });
    await hostMove(game, { t: "result", to: Object.fromEntries(game.teams.map((team) => [team.seat, { q: id, right: "Paris", own: null, mark: "right" as const, points: 1 }])) });
  }
}

/** Every team answers; the chosen ones drop before the lock and come back after it. */
async function playQuestion(game: Game, no: number, drops: Drops): Promise<void> {
  const q = question(no);
  await hostMove(game, { t: "show", show: { at: "question", q, clock: { run: true, leftMs: 60_000 }, ...(game.isSheet ? roundOfQuestion(no) : {}) } });
  if (game.isSheet) await changeEarlier(game, no);
  for (const team of game.teams) {
    const n = (game.n.get(team.seat) ?? 0) + 1;
    game.n.set(team.seat, n);
    team.phone.send({ t: "answer", q: q.id, n, given: { type: "open", text: `answer ${String(no)}` } });
  }
  for (const team of game.teams) await team.phone.next((message) => message.t === "saved" && message.q === q.id);
  const dropped = droppedTeams(game, no, drops);
  for (const team of dropped) {
    team.phone.close();
    await game.host.host.next((message) => message.t === "seat" && message.seat === team.seat && message.state === "away");
  }
  if (game.isSheet) {
    await leaveQuestion(game, no);
    await returnDropped(game, dropped);
    return;
  }
  await hostMove(game, { t: "lock", q: q.id });
  const to = Object.fromEntries(game.teams.map((team) => [team.seat, { q: q.id, right: "Paris", own: null, mark: "right" as const, points: 1 }]));
  await hostMove(game, { t: "result", to });
  await returnDropped(game, dropped);
  await hostMove(game, { t: "show", show: { at: "wait" } });
  // The question's answer on the big screen, as the phones mirror it.
  await hostMove(game, { t: "show", show: { at: "answer", q: { id: q.id, no: q.no, of: q.of, text: q.text }, right: "Paris" } });
  game.clock.now += 30_000;
}

/** The teams that dropped come back on new sockets. */
async function returnDropped(game: Game, dropped: readonly Seated[]): Promise<void> {
  for (const team of dropped) game.teams[game.teams.indexOf(team)] = await comeBack(game.pin, team, game.n.get(team.seat) ?? 0);
  game.drops += dropped.length;
  if (game.isSheet) game.clock.now += 30_000;
}

/** The stage's screens of a round around its questions: its opening before the first, the rest after the last. */
async function roundScreens(game: Game, no: number): Promise<void> {
  const round = { no: Math.ceil(no / ROUND_QUESTIONS), of: QUESTIONS / ROUND_QUESTIONS, name: "Round", kind: "standard" };
  if (no % ROUND_QUESTIONS === 1) await hostMove(game, { t: "show", show: { at: "round", round } });
  if (no % ROUND_QUESTIONS !== 0) return;
  const teams = game.teams.map((team, place) => ({ seat: team.seat, name: `Team ${String(team.seat)}`, hero: "duck", total: no, place: place + 1, round: ROUND_QUESTIONS }));
  await hostMove(game, { t: "show", show: { at: "answers", round } });
  await hostMove(game, { t: "show", show: { at: "score", round, teams } });
  await hostMove(game, { t: "show", show: { at: "board", round, teams } });
}

function droppedTeams(game: Game, no: number, drops: Drops): readonly Seated[] {
  if (drops === "every") return [...game.teams];
  const one = game.teams[no % game.teams.length];
  return drops === "one" && one !== undefined ? [one] : [];
}

/** After question 20 the host removes a team and a new one joins; after question 30 a team leaves and another joins. */
async function changes(game: Game, no: number): Promise<void> {
  const last = game.teams.at(-1);
  if (no === 20 && last !== undefined) {
    await hostMove(game, { t: "seat", seat: last.seat, remove: true });
    game.teams.pop();
    await join(game, "Late one");
  }
  const first = game.teams[0];
  if (no === 30 && first !== undefined) {
    first.phone.send({ t: "leave" });
    await first.phone.whenClosed();
    game.teams.shift();
    await join(game, "Late two");
  }
}

/** The rows the room counted in its own tables (online-core's room-budget.ts): the room row's and every seat row's. */
async function ownCount(pin: string): Promise<number> {
  const tables = await tablesOf(pin);
  return [...(tables["room"] ?? []), ...(tables["seats"] ?? [])].reduce((sum, row) => sum + Number(row["written"]), 0);
}

/**
 * The end, then the alarm thirty minutes later wipes the room; returns the rows the object counted. Before the wipe, the
 * room's own count must be what online-core's `rowsWritten` counted for every step: the budget reads that count.
 */
async function finish(game: Game): Promise<RoomRows> {
  await hostMove(game, { t: "end" });
  const counted = await runInDurableObject(roomStub(game.pin), (room) => room.rows.machine);
  expect(await ownCount(game.pin)).toBe(counted);
  const stub = roomStub(game.pin);
  game.clock.now = (await runInDurableObject(stub, (_room, state) => state.storage.getAlarm())) ?? game.clock.now;
  await runDurableObjectAlarm(stub);
  return runInDurableObject(stub, (room) => room.rows);
}

/** Plays one whole game and prints what it cost. */
async function measure(drops: Drops, isSheet = false): Promise<RoomRows> {
  const before = { ...traffic };
  const game = await lobby(useClock(), isSheet);
  for (let no = 1; no <= QUESTIONS; no += 1) {
    if (no % ROUND_QUESTIONS === 1) await roundScreens(game, no);
    await playQuestion(game, no, drops);
    if (no % ROUND_QUESTIONS === 0) await roundScreens(game, no);
    await changes(game, no);
  }
  const rows = await finish(game);
  const frames = traffic.frames - before.frames;
  const requests = 1 + traffic.upgrades - before.upgrades;
  const total = rows.sql + rows.alarms + rows.deleted;
  log("game-measured", { drops: game.drops, rows: total, machineRows: rows.machine, requests, frames, billed: Math.ceil(frames / MESSAGES_PER_REQUEST) });
  return rows;
}

beforeEach(resetGate);

describe(`a game of ${String(TEAMS)} teams × ${String(QUESTIONS)} questions`, () => {
  it.each(["none", "one", "every"] as const)("drops: %s — the rows SQLite reports are online-core's count and the two tables", async (drops) => {
    const rows = await measure(drops);
    expect(rows.sql + rows.alarms + rows.deleted).toBe(rows.machine + TABLE_ROWS);
  });

  it("drops: every, the rounds' answers open until the round is left — the same count, inside the room's budget", async () => {
    const rows = await measure("every", true);
    expect(rows.sql + rows.alarms + rows.deleted).toBe(rows.machine + TABLE_ROWS);
    expect(rows.machine).toBeLessThan(ROOM_ROWS_MAX);
  });
});
