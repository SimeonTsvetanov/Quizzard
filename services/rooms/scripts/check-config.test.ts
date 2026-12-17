// The deploy guard on wrangler.jsonc (scripts/check-config.ts), in Node (vitest.node.config.ts, `pnpm rooms:test`): route
// keys at any depth, the daily rows, and the repository's own wrangler.jsonc as it is.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOM_ROWS_MAX } from "@simeonts/quizzard-quiz-online-core";
import { describe, expect, it } from "vitest";
import { APPROVED_ROUTES, DAILY_ROWS, ROWS_OUTSIDE_ROOM, checkConfigFile, configProblems, dailyRowsOf, planRowsOf, routeKeysIn } from "./check-config.ts";

const SAFE = { name: "quizmage-rooms", vars: { ROOMS_PER_DAY: "90" } };

/** Writes a config text to a new temporary folder, runs the file check on it and removes the folder. */
function checkText(text: string): readonly string[] {
  const folder = mkdtempSync(join(tmpdir(), "rooms-config-"));
  try {
    const file = join(folder, "wrangler.jsonc");
    writeFileSync(file, text);
    return checkConfigFile(file);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("route keys", () => {
  it("finds route, routes and custom_domain at any depth, in objects and arrays", () => {
    expect(routeKeysIn({ routes: [] })).toEqual(["$.routes"]);
    expect(routeKeysIn({ route: "rooms.quizmage.com/*" })).toEqual(["$.route"]);
    expect(routeKeysIn({ env: { production: { routes: [{ pattern: "x", custom_domain: true }] } } })).toEqual([
      "$.env.production.routes",
      "$.env.production.routes[0].custom_domain",
    ]);
    expect(routeKeysIn([{ deep: [{ custom_domain: false }] }])).toEqual(["$[0].deep[0].custom_domain"]);
  });

  it("finds none in a config without them, or in values that only name them", () => {
    expect(routeKeysIn(SAFE)).toEqual([]);
    expect(routeKeysIn({ vars: { NOTE: "routes" }, list: ["custom_domain"] })).toEqual([]);
    expect(routeKeysIn(null)).toEqual([]);
  });
});

describe("the one approved address (Moni's yes, 2026-12-16)", () => {
  it("is rooms.quizmage.com as a custom domain, and nothing else", () => {
    expect(APPROVED_ROUTES).toEqual([{ pattern: "rooms.quizmage.com", custom_domain: true }]);
  });

  it("passes at the top level, exactly as approved", () => {
    expect(configProblems({ ...SAFE, routes: [{ pattern: "rooms.quizmage.com", custom_domain: true }] })).toEqual([]);
    expect(configProblems({ ...SAFE, routes: [{ custom_domain: true, pattern: "rooms.quizmage.com" }] })).toEqual([]);
  });

  it("fails any other host, a zone route, a second entry, an extra field or a domain that is not custom", () => {
    const refused = [
      [{ pattern: "quizmage.com", custom_domain: true }],
      [{ pattern: "www.quizmage.com", custom_domain: true }],
      [{ pattern: "rooms.quizmage.com/*", zone_name: "quizmage.com" }],
      [{ pattern: "rooms.quizmage.com", custom_domain: false }],
      [{ pattern: "rooms.quizmage.com", custom_domain: true, zone_name: "quizmage.com" }],
      [{ pattern: "rooms.quizmage.com", custom_domain: true }, { pattern: "quizmage.com", custom_domain: true }],
      [{ pattern: "rooms.quizmage.com", custom_domain: true }, { pattern: "rooms.quizmage.com", custom_domain: true }],
      ["rooms.quizmage.com"],
      [],
    ];
    for (const routes of refused) expect(configProblems({ ...SAFE, routes }), JSON.stringify(routes)).not.toEqual([]);
  });

  it("fails the approved entry anywhere but the top level, and beside another route key", () => {
    const approved = [{ pattern: "rooms.quizmage.com", custom_domain: true }];
    expect(configProblems({ ...SAFE, env: { production: { routes: approved } } })).not.toEqual([]);
    expect(configProblems({ ...SAFE, routes: approved, route: "quizmage.com/*" })).not.toEqual([]);
    expect(configProblems({ ...SAFE, routes: approved, env: { staging: { route: "a.example/*" } } })).not.toEqual([]);
  });
});

describe("the daily rows", () => {
  it("multiplies the daily room cap by the rows a room may cost", () => {
    expect(dailyRowsOf(SAFE)).toBe(90 * (ROOM_ROWS_MAX + ROWS_OUTSIDE_ROOM));
    expect(dailyRowsOf({ vars: { ROOMS_PER_DAY: "x" } })).toBeNull();
    expect(dailyRowsOf({})).toBeNull();
  });

  it("refuses a cap whose rows reach the day's allowance", () => {
    const rooms = Math.ceil(DAILY_ROWS / (ROOM_ROWS_MAX + ROWS_OUTSIDE_ROOM));
    expect(configProblems({ vars: { ROOMS_PER_DAY: String(rooms) } })).toHaveLength(1);
    expect(configProblems({ vars: { ROOMS_PER_DAY: String(rooms - 1) } })).toEqual([]);
  });

  it("\"off\" for the rooms a day passes only on a plan without a daily row limit", () => {
    expect(dailyRowsOf({ vars: { ROOMS_PER_DAY: "off" } })).toBe(Number.POSITIVE_INFINITY);
    expect(planRowsOf({})).toBe(DAILY_ROWS);
    expect(planRowsOf({ vars: { PLAN_DAILY_ROWS: "off" } })).toBe(Number.POSITIVE_INFINITY);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "off" } })).toHaveLength(1);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "off", PLAN_DAILY_ROWS: String(DAILY_ROWS) } })).toHaveLength(1);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "off", PLAN_DAILY_ROWS: "off" } })).toEqual([]);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "5000", PLAN_DAILY_ROWS: "off" } })).toEqual([]);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "90", PLAN_DAILY_ROWS: "many" } })).toHaveLength(1);
  });

  it("every other limit is a whole number or \"off\"", () => {
    expect(configProblems({ vars: { ROOMS_PER_DAY: "90", ROOMS_PER_ADDRESS: "off", ROOMS_ALERT_AT: "off" } })).toEqual([]);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "90", ROOMS_PER_ADDRESS: "ten" } })).toHaveLength(1);
    expect(configProblems({ vars: { ROOMS_PER_DAY: "90", ROOMS_ALERT_AT: "-1" } })).toHaveLength(1);
  });
});

describe("a config file read as wrangler reads it", () => {
  it("passes the repository's wrangler.jsonc, whose comments name routes", () => {
    expect(checkConfigFile(fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)))).toEqual([]);
  });

  it("fails a route key in JSONC with comments and trailing commas, and one nested in an environment", () => {
    expect(checkText('{ // a comment\n "vars": { "ROOMS_PER_DAY": "90", },\n "routes": [{ "pattern": "a.example" }], }')).toHaveLength(1);
    expect(checkText('{ "vars": { "ROOMS_PER_DAY": "90" }, "env": { "staging": { "route": "a.example/*" } } }')).toHaveLength(1);
    expect(checkText('{ /* "routes": [] */ "vars": { "ROOMS_PER_DAY": "90" } }')).toEqual([]);
    expect(checkText('{ "vars": { "ROOMS_PER_DAY": "90" }, "routes": [{ "pattern": "rooms.quizmage.com", "custom_domain": true, }], }')).toEqual([]);
  });
});
