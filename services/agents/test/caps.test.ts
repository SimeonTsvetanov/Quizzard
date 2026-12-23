// The limits read from the Worker's variables (src/caps.ts): a whole number from 0 up, or "off".
import { CALL_TIMEOUT_MS, CODE_TRIES } from "@simeonts/quizzard-quiz-agent-link";
import { describe, expect, it } from "vitest";
import { OFF, isCapped, readCallTimeout, readCap, readCaps, readSwitch } from "../src/caps.ts";

describe("readCap", () => {
  it("reads a whole number from 0 up", () => {
    expect(readCap("0", "X")).toBe(0);
    expect(readCap(" 300 ", "X")).toBe(300);
  });

  it('reads "off", in any case, and a variable left out, as no limit', () => {
    for (const text of [OFF, "OFF", " Off ", "", undefined]) {
      expect(readCap(text, "X")).toBe(Number.POSITIVE_INFINITY);
      expect(isCapped(readCap(text, "X"))).toBe(false);
    }
    expect(isCapped(readCap("5", "X"))).toBe(true);
  });

  it("refuses anything else, naming the variable", () => {
    for (const text of ["-1", "1.5", "many", "1e400", "NaN"]) expect(() => readCap(text, "LINKS_PER_DAY")).toThrow(/LINKS_PER_DAY/);
  });
});

describe("readCaps", () => {
  it("reads every limit of wrangler.jsonc", () => {
    const vars = { ROWS_PER_DAY: "9000", LINKS_PER_DAY: "300", CALLS_PER_DAY: "10000", CALLS_PER_LINK: "2000", LINKS_PER_ADDRESS: "30", LINKS_PER_DEVICE: "30", WAIT_SECONDS_PER_DAY: "20000", REGISTRATIONS_PER_DAY: "200", CODE_TRIES: "5", WRONG_CODES_PER_DAY: "500", INBOX_PER_DAY: "100", INBOX_PER_DEVICE: "10", RATE_LIMITS: "on" };
    expect(readCaps(vars)).toEqual({ rowsPerDay: 9000, linksPerDay: 300, callsPerDay: 10_000, callsPerLink: 2000, linksPerAddress: 30, linksPerDevice: 30, waitMsPerDay: 20_000_000, registrationsPerDay: 200, codeTries: 5, wrongCodesPerDay: 500, inboxPerDay: 100, inboxPerDevice: 10, hasRateLimits: true });
  });

  it('"off" removes each limit; left out is "off" too — but the code tries, which keep the link\'s number', () => {
    const none = { rowsPerDay: Infinity, linksPerDay: Infinity, callsPerDay: Infinity, callsPerLink: Infinity, linksPerAddress: Infinity, linksPerDevice: Infinity, waitMsPerDay: Infinity, registrationsPerDay: Infinity, wrongCodesPerDay: Infinity, inboxPerDay: Infinity, inboxPerDevice: Infinity };
    const off = readCaps({ ROWS_PER_DAY: OFF, LINKS_PER_DAY: OFF, CALLS_PER_DAY: OFF, CALLS_PER_LINK: OFF, LINKS_PER_ADDRESS: OFF, LINKS_PER_DEVICE: OFF, WAIT_SECONDS_PER_DAY: OFF, REGISTRATIONS_PER_DAY: OFF, CODE_TRIES: OFF, WRONG_CODES_PER_DAY: OFF, INBOX_PER_DAY: OFF, INBOX_PER_DEVICE: OFF, RATE_LIMITS: OFF });
    expect(off).toEqual({ ...none, codeTries: Infinity, hasRateLimits: false });
    expect(readCaps({})).toEqual({ ...none, codeTries: CODE_TRIES, hasRateLimits: true });
  });

  it("a switch is on or off", () => {
    expect(readSwitch("on", "RATE_LIMITS")).toBe(true);
    expect(readSwitch("off", "RATE_LIMITS")).toBe(false);
    expect(() => readSwitch("maybe", "RATE_LIMITS")).toThrow(/RATE_LIMITS/);
  });
});

describe("readCallTimeout", () => {
  it("takes a shorter wait, never a longer one or none", () => {
    expect(readCallTimeout("300")).toBe(300);
    for (const text of [undefined, "", "off", "0", "-5", "1.5", "999999"]) expect(readCallTimeout(text)).toBe(CALL_TIMEOUT_MS);
  });
});
