// Requests and fixtures shared by the room server's tests (run in workerd by @cloudflare/vitest-plugin).
import { PIN_SOURCE_BYTES } from "@simeonts/quizzard-quiz-online-core";
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { vi } from "vitest";
import { GATE_NAME } from "../src/gate.ts";

/** An origin in the test project's `ORIGINS`. */
export const SITE = "https://quizmage.com";
/** The second origin of the test project's `ORIGINS` (a list separated by a comma and a space). */
export const LOCAL_SITE = "http://localhost:4273";
/** An origin not in the list. */
export const STRANGER = "https://example.com";
/** The worker's address in tests; any host works. */
const BASE = "https://rooms.test";

let addresses = 0;

/** Returns a connecting address no other test has used, so rate-limit counts never mix between tests. */
export function freshAddress(): string {
  addresses += 1;
  const random = crypto.getRandomValues(new Uint8Array(2));
  return `198.${String(random[0])}.${String(random[1])}.${String(addresses % 256)}`;
}

/** How a test request is sent: its origin (`null` = none) and its connecting address. */
export interface Sender {
  readonly origin?: string | null;
  readonly address?: string;
}

function headersOf(sender: Sender, extra: Record<string, string> = {}): Headers {
  const headers = new Headers(extra);
  const origin = sender.origin === undefined ? SITE : sender.origin;
  if (origin !== null) headers.set("Origin", origin);
  headers.set("CF-Connecting-IP", sender.address ?? freshAddress());
  return headers;
}

/**
 * Sends any request to the Worker.
 * @param method - the HTTP method
 * @param path - the path from the root
 * @param sender - origin and address
 */
export function send(method: string, path: string, sender: Sender = {}): Promise<Response> {
  return exports.default.fetch(new Request(`${BASE}${path}`, { method, headers: headersOf(sender) }));
}

/**
 * Asks for a room with a JSON body (`{ v: 1, lang: "en" }` unless given).
 * @param sender - origin and address
 * @param body - the body as text
 */
export function postRoom(sender: Sender = {}, body = JSON.stringify({ v: 1, lang: "en" })): Promise<Response> {
  const headers = headersOf(sender, { "Content-Type": "application/json" });
  return exports.default.fetch(new Request(`${BASE}/rooms`, { method: "POST", headers, body }));
}

/**
 * Asks for a room's socket.
 * @param pin - the PIN as written in the path
 * @param sender - origin and address
 * @param upgrade - whether the request says `Upgrade: websocket`
 */
export function openSocket(pin: string, sender: Sender = {}, upgrade = true): Promise<Response> {
  const headers = headersOf(sender, upgrade ? { Upgrade: "websocket" } : {});
  return exports.default.fetch(new Request(`${BASE}/rooms/${pin}/socket`, { headers }));
}

/** Empties the gate's count, so a test starts with the whole day's cap. */
export async function resetGate(): Promise<void> {
  await runInDurableObject(env.GATE.getByName(GATE_NAME), (_instance, state) => {
    state.storage.sql.exec("CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, rooms INTEGER NOT NULL)");
    state.storage.sql.exec("DELETE FROM days");
    state.storage.sql.exec("DROP TABLE IF EXISTS openers");
    // Because a test with the real clock leaves today's salt behind, and a test with a set clock then finds two days.
    state.storage.sql.exec("DROP TABLE IF EXISTS salts");
  });
}

function pinBytes(pin: string): Uint8Array {
  const value = Number(pin);
  const bytes = new Uint8Array(PIN_SOURCE_BYTES);
  bytes.set([value >> 16, (value >> 8) & 255, value & 255]);
  return bytes;
}

/**
 * Makes the Worker's next PIN draws give these PINs, one draw each; other random bytes stay random.
 * @param pins - six-digit PINs in the order they are drawn
 */
export function forcePins(pins: readonly string[]): void {
  const real = crypto.getRandomValues.bind(crypto);
  const queue = pins.map(pinBytes);
  vi.spyOn(crypto, "getRandomValues").mockImplementation(<T extends Parameters<Crypto["getRandomValues"]>[0]>(array: T): T => {
    if (!(array instanceof Uint8Array) || array.length !== PIN_SOURCE_BYTES) return real(array);
    const next = queue.shift();
    if (next === undefined) return real(array);
    array.set(next);
    return array;
  });
}

/**
 * Runs requests inside one rate-limit window: the local limiter's windows follow the wall clock, so a run that crosses
 * a minute is run again (with fresh addresses, which the run takes itself). Check what it returns, not inside it.
 * @param run - the requests; returns what the test checks
 */
export async function withinOneMinute<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const minute = Math.floor(Date.now() / 60_000);
    const result = await run();
    if (Math.floor(Date.now() / 60_000) === minute) return result;
  }
  throw new Error("Three runs crossed a minute.");
}
