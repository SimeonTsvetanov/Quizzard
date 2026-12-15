// What a room keeps and says (docs/online/ARCHITECTURE.md §4 "In SQLite / never in the room", §5 "Logged"): after a
// short game with a wrong key, a flood and a wipe, no log line holds a PIN, key, token, name, answer or hash — only
// event names and counts — and no table holds a raw key or token.
import { runDurableObjectAlarm } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LOG_COUNTS, LOG_EVENTS } from "../src/log.ts";
import { hashSecret } from "../src/secret.ts";
import { hostIn, joinTeam, openRoom, question, roomStub, tablesOf, useClock } from "./room-flow.ts";
import { Client } from "./socket.ts";
import { resetGate } from "./support.ts";

const Q1 = question(1);
const NAMES = ["Secret Lions", "Hidden Tigers"];
const ANSWERS = ["a private answer", "another private answer"];

function spyOnConsole(): string[] {
  const lines: string[] = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...parts: unknown[]) => {
      lines.push(parts.map(String).join(" "));
    });
  }
  return lines;
}

/** A short game: two teams answer, a wrong key and a flood are closed, the host locks; returns every secret seen. */
async function shortGame(): Promise<{ pin: string; until: number; raw: string[]; hashes: string[]; secrets: string[] }> {
  const opened = await openRoom();
  const { send, host } = await hostIn(opened);
  const teams = [await joinTeam(opened.pin, NAMES[0] ?? "", "banana-nerd"), await joinTeam(opened.pin, NAMES[1] ?? "", "cactus-cool")];
  send({ t: "show", show: { at: "question", q: Q1, clock: null } });
  for (const [index, team] of teams.entries()) {
    await team.phone.nextOf("picture");
    team.phone.send({ t: "answer", q: Q1.id, n: 1, given: { type: "open", text: ANSWERS[index] ?? "" } });
    await team.phone.nextOf("saved");
  }
  teams[0]?.phone.close();
  await host.next((message) => message.t === "seat" && message.state === "away");
  const thief = await Client.open(opened.pin, "host");
  thief.send({ t: "host", key: "W".repeat(22) });
  await thief.whenClosed();
  const flood = await Client.open(opened.pin, "phone");
  for (let frame = 0; frame < 5; frame += 1) flood.sendRaw("not a frame");
  await flood.whenClosed();
  send({ t: "lock", q: Q1.id });
  await host.nextOf("answers");
  const tokens = teams.map((team) => team.token);
  const hashes = await Promise.all([opened.key, ...tokens].map(hashSecret));
  const raw = [opened.key, ...tokens];
  return { pin: opened.pin, until: opened.until, raw, hashes, secrets: [opened.pin, ...raw, ...hashes, ...NAMES, ...ANSWERS] };
}

beforeEach(resetGate);

describe("secrets", () => {
  it("SQLite never holds a raw key or token: only their SHA-256", async () => {
    useClock();
    const game = await shortGame();
    const stored = JSON.stringify(await tablesOf(game.pin));
    for (const secret of game.raw) expect(stored).not.toContain(secret);
    for (const hash of game.hashes) expect(stored).toContain(hash);
  });

  it("the logs of a whole room, its wipe included, hold event names and counts only", async () => {
    const clock = useClock();
    const lines = spyOnConsole();
    const game = await shortGame();
    clock.now = game.until;
    await runDurableObjectAlarm(roomStub(game.pin));
    const events = lines.map((line) => /"event":"([a-z-]+)"/.exec(line)?.[1]);
    expect(events).toEqual(expect.arrayContaining(["room-opened", "host-key-refused", "socket-bad-frames", "room-wiped"]));
    for (const line of lines) {
      for (const secret of game.secrets) expect(line).not.toContain(secret);
      const entry = JSON.parse(line) as Record<string, unknown>; // because each line is ours: JSON
      expect(LOG_EVENTS).toContain(entry["event"]);
      for (const [name, value] of Object.entries(entry)) {
        if (name === "event") continue;
        expect(LOG_COUNTS).toContain(name);
        expect(typeof value).toBe("number");
      }
    }
  });
});
