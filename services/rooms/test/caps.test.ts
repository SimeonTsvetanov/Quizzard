// The Worker's limits read in one place (src/caps.ts): a number or "off", and what "off" does at the gate and at the
// rate limits — so a paid plan changes or removes a limit in wrangler.jsonc alone.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { isCapped, readCap, readCaps, readSwitch } from "../src/caps.ts";
import { createRoom } from "../src/create.ts";
import { GATE_NAME } from "../src/gate.ts";
import { resetGate } from "./support.ts";

const NOW = Date.UTC(2026, 11, 17, 12);

beforeEach(resetGate);

describe("reading a limit", () => {
  it("a whole number from 0 up is itself; off, empty or left out is no limit", () => {
    expect([readCap("90", "X"), readCap("0", "X"), readCap(" 10 ", "X")]).toEqual([90, 0, 10]);
    expect([readCap("off", "X"), readCap("OFF", "X"), readCap("", "X"), readCap(undefined, "X")].map(isCapped)).toEqual([false, false, false, false]);
    expect(isCapped(readCap("0", "X"))).toBe(true);
  });

  it("anything else stops the Worker with the variable's name", () => {
    for (const text of ["-1", "1.5", "ten", "none", "Infinity"]) expect(() => readCap(text, "ROOMS_PER_DAY")).toThrow(/ROOMS_PER_DAY/);
    expect(() => readSwitch("maybe", "RATE_LIMITS")).toThrow(/RATE_LIMITS/);
  });

  it("reads all of them from the variables; the rate limits are on unless switched off", () => {
    expect(readCaps({ ROOMS_PER_DAY: "90", ROOMS_PER_ADDRESS: "10", ROOMS_ALERT_AT: "70" })).toEqual({ perDay: 90, perAddress: 10, alertAt: 70, hasRateLimits: true });
    expect(readCaps({ ROOMS_PER_DAY: "off", RATE_LIMITS: "off" })).toEqual({ perDay: Infinity, perAddress: Infinity, alertAt: Infinity, hasRateLimits: false });
  });
});

describe("a limit that is off", () => {
  it("the gate lets every room through and still counts the day", async () => {
    const gate = env.GATE.getByName(GATE_NAME);
    const opener = { address: "203.0.113.40", limit: readCap("off", "ROOMS_PER_ADDRESS") };
    const answers = [];
    for (let room = 0; room < 6; room += 1) answers.push(await gate.take(readCap("off", "ROOMS_PER_DAY"), NOW, opener));
    expect(answers.map(({ ok }) => ok)).toEqual([true, true, true, true, true, true]);
    expect(answers.at(-1)).toEqual({ ok: true, rooms: 6 });
  });

  it("POST /rooms opens past the test project's 3 a day and 2 an address", async () => {
    const open = { ...env, ROOMS_PER_DAY: "off", ROOMS_PER_ADDRESS: "off", ROOMS_ALERT_AT: "off" };
    const statuses: number[] = [];
    for (let room = 0; room < 5; room += 1) {
      const request = new Request("https://rooms.example/rooms", { method: "POST", body: JSON.stringify({ v: 1, lang: "en" }) });
      statuses.push((await createRoom(request, open, NOW, { address: "203.0.113.41", after: () => undefined })).status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201]);
  });
});
