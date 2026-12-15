// Steps of a game against the real `Room` in workerd, shared by the room's tests and the measuring game: open a room,
// bring in the host and the phones, number the host's frames, move the room's clock, read its tables.
import type { HostIntent, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import type { Room } from "../src/room-object.ts";
import { Client } from "./socket.ts";
import { postRoom } from "./support.ts";

/** What `POST /rooms` hands the host. */
export interface Opened {
  readonly pin: string;
  readonly key: string;
  readonly until: number;
}

/** A seated phone: its socket, seat and token. */
export interface Seated {
  readonly phone: Client<"phone">;
  readonly seat: number;
  readonly token: string;
}

/** The host's socket and a sender that numbers its frames. */
export interface Host {
  readonly host: Client<"host">;
  /** Sends a move with the next running number; returns the number. */
  readonly send: (intent: HostIntent) => number;
}

/**
 * Returns an open question as a phone sees it.
 * @param no - its number, from 1
 * @param type - `open` (typed) or `list` (four answers, as the Golden pyramid's last)
 */
export function question(no: number, type: "open" | "list" = "open"): PhoneQuestion {
  const base = { id: `q-${String(no)}`, no, of: 40, text: `Question ${String(no)}?` };
  return type === "open" ? { ...base, type } : { ...base, type, asks: 4 };
}

/** Opens a room through the Worker. */
export async function openRoom(): Promise<Opened> {
  const response = await postRoom();
  if (response.status !== 201) throw new Error(`no room: ${String(response.status)}`);
  return response.json<Opened>();
}

/**
 * Connects the host with its key and waits for the room's picture.
 * @param opened - the room
 * @param hostN - the last number the host sent before (a host coming back)
 */
export async function hostIn(opened: Opened, hostN = 0): Promise<Host> {
  const host = await Client.open(opened.pin, "host");
  host.send({ t: "host", key: opened.key });
  await host.nextOf("room");
  let n = hostN;
  return {
    host,
    send: (intent) => {
      n += 1;
      host.send({ ...intent, n });
      return n;
    },
  };
}

/**
 * Joins a team from a new phone and waits for its seat.
 * @param pin - the room's PIN
 * @param name - the team's name
 * @param hero - its hero
 */
export async function joinTeam(pin: string, name: string, hero: string): Promise<Seated> {
  const phone = await Client.open(pin, "phone");
  phone.send({ t: "join", name, hero });
  const joined = await phone.nextOf("joined");
  return { phone, seat: joined.seat, token: joined.token };
}

/**
 * Comes back on a new socket with a seat's token and waits for the whole picture.
 * @param pin - the room's PIN
 * @param seated - the seat and token
 * @param n - the phone's last running number
 */
export async function comeBack(pin: string, seated: Seated, n = 0): Promise<Seated> {
  const phone = await Client.open(pin, "phone");
  phone.send({ t: "back", seat: seated.seat, token: seated.token, n });
  await phone.nextOf("picture");
  return { ...seated, phone };
}

/** The room's clock as a test moves it: `Date.now` in the test's isolate, which the room shares. */
export interface TestClock {
  now: number;
}

/**
 * Freezes `Date.now` at a moment a test then moves by hand (restored after each test by `restoreMocks`).
 * @param start - the first moment, in ms
 */
export function useClock(start = Date.now()): TestClock {
  const clock: TestClock = { now: start };
  vi.spyOn(Date, "now").mockImplementation(() => clock.now);
  return clock;
}

/**
 * Returns the stub of a room by PIN.
 * @param pin - the PIN
 */
export function roomStub(pin: string): DurableObjectStub<Room> {
  return env.ROOMS.getByName(pin);
}

/**
 * Reads every row of every table of the room (SQLite's own tables left out).
 * @param pin - the PIN
 */
export async function tablesOf(pin: string): Promise<Record<string, Record<string, unknown>[]>> {
  return runInDurableObject(roomStub(pin), (_room, state) => {
    const sql = state.storage.sql;
    const names = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").toArray();
    return Object.fromEntries(names.map(({ name }) => [name, sql.exec(`SELECT * FROM ${name}`).toArray()]));
  });
}

/**
 * Lets the room work through what it was sent: a round trip on a socket that is not part of the test.
 * @param pin - the PIN
 */
export async function settle(pin: string): Promise<void> {
  const look = await Client.open(pin, "phone");
  look.send({ t: "look" });
  await look.next(() => true);
  look.close();
}
