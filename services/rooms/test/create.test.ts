// `POST /rooms` (docs/online/ARCHITECTURE.md §5, §4 "PIN", "Host key"): the answer's shape, the body it accepts, the key
// stored as SHA-256 only, a PIN never handed out twice while its room lives, and logs without a secret in them.
import { ROOM_LIFETIME_MS, isPin, isSecret } from "@simeonts/quizzard-quiz-online-core";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CREATE_BODY_MAX } from "../src/create-body.ts";
import { PIN_TRIES } from "../src/create.ts";
import { LOG_COUNTS, LOG_EVENTS } from "../src/log.ts";
import { hashSecret } from "../src/secret.ts";
import { forcePins, freshAddress, openSocket, postRoom, resetGate, send } from "./support.ts";

interface Opened {
  pin: string;
  key: string;
  until: number;
}

beforeEach(resetGate);

describe("POST /rooms", () => {
  it("→ 201 { pin, key, until }: six digits, a 22-character base64url key, ten hours on", async () => {
    const before = Date.now();
    const response = await postRoom();
    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const opened = await response.json<Opened>();
    expect(Object.keys(opened).sort()).toEqual(["key", "pin", "until"]);
    expect(opened.pin).toMatch(/^\d{6}$/);
    expect(isPin(opened.pin)).toBe(true);
    expect(isSecret(opened.key)).toBe(true);
    expect(opened.until).toBeGreaterThanOrEqual(before + ROOM_LIFETIME_MS);
    expect(opened.until).toBeLessThanOrEqual(Date.now() + ROOM_LIFETIME_MS);
  });

  it("the room keeps the key's SHA-256, never the key, with the version, language and end", async () => {
    const opened = await (await postRoom({}, JSON.stringify({ v: 1, lang: "bg" }))).json<Opened>();
    const row = await runInDurableObject(env.ROOMS.getByName(opened.pin), (_room, state) => state.storage.sql.exec("SELECT * FROM room").one());
    expect(row["key_hash"]).toBe(await hashSecret(opened.key));
    expect(Object.values(row)).not.toContain(opened.key);
    expect(row).toMatchObject({ v: 1, lang: "bg", until: opened.until });
    expect(await runInDurableObject(env.ROOMS.getByName(opened.pin), (_room, state) => state.storage.getAlarm())).toBe(opened.until);
  });

  it.each([
    ["not JSON", "v=1&lang=en"],
    ["no body", ""],
    ["an array", "[1]"],
    ["a language we do not have", JSON.stringify({ v: 1, lang: "fr" })],
    ["no version", JSON.stringify({ lang: "en" })],
    ["a version as text", JSON.stringify({ v: "1", lang: "en" })],
    ["too long", JSON.stringify({ v: 1, lang: "en", pad: "x".repeat(CREATE_BODY_MAX) })],
  ])("a body that is %s → 400 { error: body }", async (_case, body) => {
    const response = await postRoom({}, body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "body" });
  });

  it.each([0, 2, 1.5, -1])("protocol version %d → 400 { error: version }", async (v) => {
    const response = await postRoom({}, JSON.stringify({ v, lang: "en" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "version" });
  });

  it("a PIN held by a live room is drawn again: the next free one is handed out", async () => {
    forcePins(["123456", "123456", "654321"]);
    const first = await (await postRoom()).json<Opened>();
    const second = await (await postRoom()).json<Opened>();
    expect(first.pin).toBe("123456");
    expect(second.pin).toBe("654321");
  });

  it(`after ${String(PIN_TRIES)} held PINs → 503 { error: busy }, and the live room is untouched`, async () => {
    forcePins(["222222", ...Array.from({ length: PIN_TRIES }, () => "222222")]);
    const first = await (await postRoom()).json<Opened>();
    const response = await postRoom();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "busy" });
    const row = await runInDurableObject(env.ROOMS.getByName(first.pin), (_room, state) => state.storage.sql.exec("SELECT key_hash FROM room").one());
    expect(row["key_hash"]).toBe(await hashSecret(first.key));
  });
});

describe("logs", () => {
  it("say what happened in counts only: no PIN, key, hash, address, origin or body", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...parts: unknown[]) => {
        lines.push(parts.map(String).join(" "));
      });
    }
    const address = freshAddress();
    const opened = await (await postRoom({ address })).json<Opened>();
    await postRoom({ address, origin: "https://example.com" });
    await postRoom({ address }, JSON.stringify({ v: 1, lang: "en", secret: "a-body-secret" }));
    await postRoom({ address });
    await postRoom({ address });
    await postRoom({ address });
    await postRoom({ address });
    // This address has had its two rooms; another one takes the day's last, and the next is told the day is full.
    await postRoom();
    await postRoom();
    await openSocket(opened.pin, { address });
    await send("GET", "/rooms", { address });
    const secrets = [opened.pin, opened.key, await hashSecret(opened.key), address, "example.com", "a-body-secret"];
    const events = lines.map((line) => /"event":"([a-z-]+)"/.exec(line)?.[1]);
    expect(events).toEqual(expect.arrayContaining(["room-opened", "origin-refused", "address-full", "rooms-full"]));
    for (const line of lines) {
      for (const secret of secrets) expect(line).not.toContain(secret);
      const entry: Record<string, unknown> = JSON.parse(line) as Record<string, unknown>; // because each line is ours: JSON
      expect(LOG_EVENTS).toContain(entry["event"]);
      for (const [name, value] of Object.entries(entry)) {
        if (name === "event") continue;
        expect(LOG_COUNTS).toContain(name);
        expect(typeof value).toBe("number");
      }
    }
  });
});
