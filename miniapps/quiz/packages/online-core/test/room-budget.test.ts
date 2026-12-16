// The room's row budget (room-budget.ts; STACK contradiction 1): the room counts every row it writes into the rows it
// writes anyway, the count equals `rowsWritten` of everything written, and a room that would pass `ROOM_ROWS_MAX` ends —
// a host's `show` flood, a rename flood, `edit` spam and join-and-leave loops each stay under it — while the honest worst
// case (every phone drops inside every question) stays well inside.
import { describe, expect, it } from "vitest";
import {
  FRAME_WINDOW_MS,
  HOST_FRAMES_PER_WINDOW,
  type HostIntent,
  MAX_SEATS,
  type PhoneQuestion,
  ROOM_JOINS_MAX,
  ROOM_ROWS_MAX,
  SEAT_RENAMES_MAX,
  type StoreOp,
  rowsSpent,
  rowsWritten,
} from "../src/index.ts";
import { type Shell, connectHost, joinTeam, makeShell } from "./room-shell.ts";

const question = (no: number): PhoneQuestion => ({ id: `q${String(no)}`, no, of: 40, text: `Question ${String(no)}?`, type: "open" });

/**
 * A host that numbers its frames, keeps within its allowance (the room's clock moves on with every frame, so a window
 * holds half the allowance), and comes back on a new socket, numbering on from the room's picture, when it is closed.
 */
function hostOf(shell: Shell): (intent: HostIntent) => void {
  let conn = "host";
  let n = 0;
  connectHost(shell, conn);
  return (intent) => {
    if (shell.closed(conn)) {
      conn = `${conn}+`;
      connectHost(shell, conn);
      const picture = shell.last(conn);
      n = picture?.t === "room" ? picture.picture.hostN : n;
    }
    shell.now += (2 * FRAME_WINDOW_MS) / HOST_FRAMES_PER_WINDOW;
    n += 1;
    shell.frame(conn, { ...intent, n });
  };
}

/** The writes since the room was last created: what its own count must equal. */
function sinceCreated(store: readonly StoreOp[]): readonly StoreOp[] {
  return store.slice(store.findLastIndex((op) => op.op === "deleteAll") + 1);
}

/** Checks the room ended by its budget: everything deleted, every phone told `bye ended`, never more rows than allowed. */
function expectSpent(shell: Shell, phones: readonly string[]): void {
  const wipe = shell.store.at(-1);
  expect(wipe).toMatchObject({ op: "deleteAll", why: "spent" });
  expect(shell.room.stored).toEqual({ room: null, seats: {} });
  for (const phone of phones) expect(shell.sent(phone)).toContainEqual({ t: "bye", why: "ended" });
  expect(rowsWritten(shell.store)).toBeLessThanOrEqual(ROOM_ROWS_MAX);
  expect(rowsWritten(shell.store)).toBeGreaterThan(ROOM_ROWS_MAX - 50);
}

describe("the room's own count", () => {
  it("equals rowsWritten of every write since the room was created, through joins, edits, drops, removals and the end", () => {
    const shell = makeShell();
    const send = hostOf(shell);
    const lions = joinTeam(shell, "p1", "Lions", "hero-1");
    joinTeam(shell, "p2", "Tigers", "hero-2");
    shell.frame("p1", { t: "edit", name: "Bears", hero: "hero-1" });
    send({ t: "seat", seat: 2, name: "Wolves" });
    send({ t: "show", show: { at: "question", q: question(1), clock: { run: true, leftMs: 60_000 } } });
    shell.frame("p1", { t: "answer", q: "q1", n: 1, given: { type: "open", text: "Paris" } });
    shell.step({ type: "closed", conn: "p1" });
    send({ t: "lock", q: "q1" });
    shell.step({ type: "opened", conn: "p1b" });
    shell.frame("p1b", { t: "back", seat: lions.seat, token: lions.token, n: 1 });
    send({ t: "seat", seat: 2, remove: true });
    send({ t: "end" });
    shell.step({ type: "alarm" });
    expect(rowsSpent(shell.room.stored)).toBe(rowsWritten(sinceCreated(shell.store)));
  });
});

describe("floods end the room within its rows", () => {
  it(`a host over ${String(HOST_FRAMES_PER_WINDOW)} frames in ${String(FRAME_WINDOW_MS)} ms is closed, as a phone over its own`, () => {
    const shell = makeShell();
    connectHost(shell);
    for (let n = 1; n <= HOST_FRAMES_PER_WINDOW - 1; n += 1) shell.frame("host", { t: "show", n, show: { at: "wait" } });
    expect(shell.closed("host")).toBe(false);
    shell.frame("host", { t: "show", n: HOST_FRAMES_PER_WINDOW, show: { at: "wait" } });
    expect(shell.out).toContainEqual({ kind: "close", to: "host", why: "rate" });
  });

  it("a host's `show` flood inside its allowance ends the room before ROOM_ROWS_MAX: phones hear `bye ended`, the host `bye expired`", () => {
    const shell = makeShell();
    const send = hostOf(shell);
    joinTeam(shell, "p1", "Lions", "hero-1");
    for (let index = 0; shell.room.stored.room !== null; index += 1) send({ t: "show", show: { at: "question", q: question(1 + (index % 2)), clock: null } });
    expectSpent(shell, ["p1"]);
    expect(shell.out.filter((item) => item.kind === "host").at(-1)).toMatchObject({ message: { t: "bye", why: "expired" } });
  });

  it(`a host's rename flood writes at most ${String(SEAT_RENAMES_MAX)} rows a seat, and the host hears the name that stands`, () => {
    const shell = makeShell();
    const send = hostOf(shell);
    joinTeam(shell, "p1", "Lions", "hero-1");
    const before = rowsWritten(shell.store);
    for (let index = 0; index < 500; index += 1) send({ t: "seat", seat: 1, name: index % 2 === 0 ? "Even" : "Odd" });
    expect(shell.store.filter((op) => op.op === "putSeat").length - 1).toBe(SEAT_RENAMES_MAX);
    expect(rowsWritten(shell.store) - before).toBe(SEAT_RENAMES_MAX);
    const told = shell.sent("host").filter((message) => message.t === "seat");
    expect(told.at(-1)).toMatchObject({ t: "seat", seat: 1, name: shell.room.stored.seats[1]?.name });
  });

  it("`edit` spam writes nothing when nothing changes, and at most SEAT_RENAMES_MAX rows alternating", () => {
    const shell = makeShell();
    joinTeam(shell, "p1", "Lions", "hero-1");
    const joined = rowsWritten(shell.store);
    for (let index = 0; index < 15; index += 1) {
      shell.now += 1_000;
      shell.frame("p1", { t: "edit", name: "Lions", hero: "hero-1" });
    }
    expect(rowsWritten(shell.store)).toBe(joined);
    for (let index = 0; index < 200; index += 1) {
      shell.now += 1_000;
      shell.frame("p1", { t: "edit", name: index % 2 === 0 ? "Bears" : "Lions", hero: "hero-1" });
    }
    expect(rowsWritten(shell.store) - joined).toBe(SEAT_RENAMES_MAX);
    expect(shell.last("p1")).toMatchObject({ t: "picture" });
  });

  it(`a join-and-leave loop in the lobby reuses one row and stops at ${String(ROOM_JOINS_MAX)} joins (\`bye busy\`)`, () => {
    const shell = makeShell();
    connectHost(shell);
    let joins = 0;
    for (let loop = 0; loop < 100; loop += 1) {
      shell.step({ type: "opened", conn: `p${String(loop)}` });
      shell.frame(`p${String(loop)}`, { t: "join", name: "Loop", hero: "hero-1" });
      const said = shell.last(`p${String(loop)}`);
      if (said?.t !== "joined") {
        expect(said).toEqual({ t: "bye", why: "busy" });
        break;
      }
      expect(said.seat).toBe(1);
      joins += 1;
      shell.frame(`p${String(loop)}`, { t: "leave" });
    }
    expect(joins).toBe(ROOM_JOINS_MAX);
    expect(Object.keys(shell.room.stored.seats)).toEqual(["1"]);
    expect(rowsWritten(shell.store)).toBeLessThanOrEqual(2 + 2 * ROOM_JOINS_MAX + 1);
  });

  it("a seat that leaves after the start stays dead and its number is never given again (the host keeps the team)", () => {
    const shell = makeShell();
    const send = hostOf(shell);
    joinTeam(shell, "p1", "Lions", "hero-1");
    send({ t: "show", show: { at: "wait" } });
    shell.frame("p1", { t: "leave" });
    expect(shell.room.stored.seats[1]).toMatchObject({ gone: true, free: false });
    expect(joinTeam(shell, "p2", "Late", "hero-2").seat).toBe(2);
  });
});

describe("the honest worst case", () => {
  it(`${String(MAX_SEATS)} teams × 40 questions, every phone dropping inside every question, stay well inside ROOM_ROWS_MAX`, () => {
    const shell = makeShell();
    const send = hostOf(shell);
    const teams = Array.from({ length: MAX_SEATS }, (_, index) => ({ ...joinTeam(shell, `p${String(index)}-0`, `T${String(index)}`, `h${String(index)}`), conn: `p${String(index)}-0` }));
    send({ t: "show", show: { at: "wait" } });
    for (let no = 1; no <= 40; no += 1) {
      send({ t: "show", show: { at: "question", q: question(no), clock: { run: true, leftMs: 60_000 } } });
      for (const team of teams) {
        shell.frame(team.conn, { t: "answer", q: `q${String(no)}`, n: no, given: { type: "open", text: "x" } });
        shell.step({ type: "closed", conn: team.conn });
      }
      send({ t: "lock", q: `q${String(no)}` });
      for (const team of teams) {
        team.conn = `${team.conn}+`;
        shell.step({ type: "opened", conn: team.conn });
        shell.frame(team.conn, { t: "back", seat: team.seat, token: team.token, n: no });
      }
      send({ t: "show", show: { at: "wait" } });
      shell.now += 30_000;
    }
    send({ t: "end" });
    const spent = rowsSpent(shell.room.stored);
    expect(spent).toBe(rowsWritten(shell.store));
    expect(spent + MAX_SEATS + 1).toBeLessThan(0.7 * ROOM_ROWS_MAX);
    expect(shell.room.stored.room?.state).toBe("ended");
  });
});
