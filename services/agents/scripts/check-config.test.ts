// The deploy guard (scripts/check-config.ts) in Node (vitest.node.config.ts, `pnpm agents:test`): the one address, the
// limits that must read, and the day of BOTH Workers under the plan — with the repository's two configs as they are.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APPROVED_ROUTES, FREE_PLAN_DAILY, ROOM_COST, budgetProblems, checkConfigFiles, configProblems, dayCostOf } from "./check-config.ts";
import { COST } from "./cost.ts";

const AGENTS_FILE = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const ROOMS_FILE = fileURLToPath(new URL("../../rooms/wrangler.jsonc", import.meta.url));

const VARS = { PUBLIC_URL: "https://agents.quizmage.com", PLAN_DAILY_ROWS: "100000", PLAN_DAILY_REQUESTS: "100000", ROWS_PER_DAY: "7200", LINKS_PER_DAY: "300", CALLS_PER_DAY: "10000", CALLS_PER_LINK: "2000", LINKS_PER_ADDRESS: "30", LINKS_PER_DEVICE: "30", WAIT_SECONDS_PER_DAY: "20000", REGISTRATIONS_PER_DAY: "200", CODE_TRIES: "5", WRONG_CODES_PER_DAY: "500", INBOX_PER_DAY: "80", INBOX_PER_DEVICE: "10", RATE_LIMITS: "on", ORIGINS: "https://quizmage.com", MCP_ORIGINS: "", PLAN_DAILY_GB_SECONDS: "13000" };
const SAFE = { name: "quizmage-agents", workers_dev: false, preview_urls: false, routes: [...APPROVED_ROUTES], observability: { logs: { invocation_logs: false } }, vars: VARS };
const ROOMS = { name: "quizmage-rooms", vars: { ROOMS_PER_DAY: "90" } };
/** The rooms' reserved rows at 90 rooms a day: 90 × (1,000 + 7). */
const ROOM_ROWS = 90_630;

function withVars(vars: Partial<Record<keyof typeof VARS, string | undefined>>): unknown {
  return { ...SAFE, vars: Object.fromEntries(Object.entries({ ...VARS, ...vars }).filter(([, value]) => value !== undefined)) };
}

/** Writes two config texts to a new temporary folder, runs the file check on them and removes the folder. */
function checkTexts(agents: string, rooms: string): readonly string[] {
  const folder = mkdtempSync(join(tmpdir(), "agents-config-"));
  try {
    writeFileSync(join(folder, "agents.jsonc"), agents);
    writeFileSync(join(folder, "rooms.jsonc"), rooms);
    return checkConfigFiles(join(folder, "agents.jsonc"), join(folder, "rooms.jsonc"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("the relay's own config", () => {
  it("passes with the approved custom domain and nothing else", () => {
    expect(configProblems(SAFE)).toEqual([]);
  });

  it("refuses another address, a second one, a zone route, and routes in an environment", () => {
    expect(configProblems({ ...SAFE, routes: [{ pattern: "mcp.quizmage.com", custom_domain: true }] })).not.toEqual([]);
    expect(configProblems({ ...SAFE, routes: [...APPROVED_ROUTES, { pattern: "quizmage.com/mcp*", zone_name: "quizmage.com" }] })).not.toEqual([]);
    expect(configProblems({ ...SAFE, routes: [{ pattern: "agents.quizmage.com", custom_domain: false }] })).not.toEqual([]);
    expect(configProblems({ ...SAFE, route: "agents.quizmage.com/*" })).not.toEqual([]);
    expect(configProblems({ ...SAFE, env: { staging: { routes: [...APPROVED_ROUTES] } } })).toEqual([expect.stringContaining("$.env.staging.routes"), expect.stringContaining("custom_domain")]);
    const bare = Object.fromEntries(Object.entries(SAFE).filter(([name]) => name !== "routes"));
    expect(configProblems(bare)).toEqual([expect.stringContaining("missing")]);
  });

  it("refuses a workers.dev or preview address beside it, and invocation logs", () => {
    expect(configProblems({ ...SAFE, workers_dev: true })).toEqual([expect.stringContaining("$.workers_dev")]);
    expect(configProblems({ ...SAFE, preview_urls: undefined })).toEqual([expect.stringContaining("$.preview_urls")]);
    expect(configProblems({ ...SAFE, observability: { logs: { invocation_logs: true } } })).toEqual([expect.stringContaining("invocation_logs")]);
    expect(configProblems({ ...SAFE, observability: undefined })).toEqual([expect.stringContaining("invocation_logs")]);
  });

  it("refuses a limit that is missing or does not read, and an issuer that is not the approved address", () => {
    expect(configProblems(withVars({ LINKS_PER_DAY: "many" }))).toEqual([expect.stringContaining("vars.LINKS_PER_DAY")]);
    expect(configProblems(withVars({ ROWS_PER_DAY: undefined }))).toEqual([expect.stringContaining("vars.ROWS_PER_DAY")]);
    expect(configProblems(withVars({ RATE_LIMITS: "maybe" }))).toEqual([expect.stringContaining("vars.RATE_LIMITS")]);
    expect(configProblems(withVars({ PUBLIC_URL: "https://agents.quizmage.com/" }))).toEqual([expect.stringContaining("vars.PUBLIC_URL")]);
    expect(configProblems(withVars({ PUBLIC_URL: "http://agents.quizmage.com" }))).toEqual([expect.stringContaining("vars.PUBLIC_URL")]);
    for (const name of ["LINKS_PER_ADDRESS", "LINKS_PER_DEVICE", "WAIT_SECONDS_PER_DAY", "REGISTRATIONS_PER_DAY", "WRONG_CODES_PER_DAY", "INBOX_PER_DAY", "INBOX_PER_DEVICE"] as const) expect(configProblems(withVars({ [name]: undefined }))).toEqual([expect.stringContaining(`vars.${name}`)]);
    // A cap of the day may be "off" (with a plan that allows it: the sums below).
    expect(configProblems(withVars({ WRONG_CODES_PER_DAY: "off", REGISTRATIONS_PER_DAY: "off", LINKS_PER_ADDRESS: "off" }))).toEqual([]);
  });

  it("refuses what must not be loosened where it is deployed: the code tries, the rate limits, the pages that may call", () => {
    expect(configProblems(withVars({ CODE_TRIES: "off" }))).toEqual([expect.stringContaining("vars.CODE_TRIES")]);
    expect(configProblems(withVars({ RATE_LIMITS: "off" }))).toEqual([expect.stringContaining("vars.RATE_LIMITS")]);
    expect(configProblems(withVars({ ORIGINS: "https://quizmage.com, https://evil.example" }))).toEqual([expect.stringContaining("vars.ORIGINS")]);
    expect(configProblems(withVars({ ORIGINS: undefined }))).toEqual([expect.stringContaining("vars.ORIGINS")]);
    expect(configProblems(withVars({ MCP_ORIGINS: "https://evil.example" }))).toEqual([expect.stringContaining("vars.MCP_ORIGINS")]);
    expect(configProblems(withVars({ MCP_ORIGINS: undefined }))).toEqual([expect.stringContaining("vars.MCP_ORIGINS")]);
  });
});

/** The relay's Durable Object requests of a full day at SAFE's caps: links, calls, the devices' own ends and the desk's alarm. */
const RELAY_OBJECT_REQUESTS = 300 * COST.linkObjectRequests + 10_000 * COST.callObjectRequests + 300 * COST.deviceEndObjectRequests + COST.deskAlarmObjectRequests + 80 * COST.inboxObjectRequests;

describe("the day of both Workers", () => {
  it("adds the rooms' reserved rows and a full day of games to the relay's caps", () => {
    expect(dayCostOf(SAFE, ROOMS)).toEqual({
      // Beside the relay's own cap: what devices write on a later day when their alarms end them, and the desk's alarm.
      // Since 2026-12-23 also the quizzes kept for closed apps: their requests, their rows of a later day, their reading.
      rows: ROOM_ROWS + 7200 + 300 * COST.deviceEndRows + 80 * COST.inboxEndRows + COST.deskAlarmRows,
      workerRequests: 90 * ROOM_COST.workerRequests + 300 * COST.linkWorkerRequests + 10_000 * COST.callWorkerRequests + 80 * COST.inboxWorkerRequests,
      objectRequests: 90 * ROOM_COST.objectRequests + RELAY_OBJECT_REQUESTS,
      gbSeconds: 90 * ROOM_COST.gbSeconds + 20_000 * COST.objectGb + RELAY_OBJECT_REQUESTS * COST.handlerSeconds * COST.objectGb + 80 * COST.inboxSeconds * COST.objectGb,
    });
    // Changed on purpose 2026-12-23: 70,392 requests and 3,764 GB-s before the inbox; 70,792 and 3,780 with 100 kept
    // quizzes a day, 80 since the inbox's review.
    expect(dayCostOf(SAFE, ROOMS)?.objectRequests).toBe(70_712);
    expect(Math.ceil(dayCostOf(SAFE, ROOMS)?.gbSeconds ?? 0)).toBe(3777);
    expect(budgetProblems(SAFE, ROOMS)).toEqual([]);
  });

  it("fails when waiting calls could keep devices awake past the plan's duration", () => {
    // 13,000 GB-s is 101,562 s of one object awake; the rooms' estimate and the handlers take 1,177 GB-s of it.
    expect(budgetProblems(withVars({ WAIT_SECONDS_PER_DAY: "93000" }), ROOMS)).toEqual([expect.stringContaining("vars.WAIT_SECONDS_PER_DAY")]);
    expect(budgetProblems(withVars({ WAIT_SECONDS_PER_DAY: "92000" }), ROOMS)).toEqual([]);
    expect(budgetProblems(withVars({ WAIT_SECONDS_PER_DAY: "off" }), ROOMS)).toEqual([expect.stringContaining("unlimited GB-s")]);
    expect(budgetProblems(withVars({ WAIT_SECONDS_PER_DAY: "off", PLAN_DAILY_GB_SECONDS: "off" }), ROOMS)).toEqual([]);
    expect(budgetProblems(withVars({ PLAN_DAILY_GB_SECONDS: undefined, WAIT_SECONDS_PER_DAY: "93000" }), ROOMS)).toEqual([expect.stringContaining("vars.WAIT_SECONDS_PER_DAY")]);
    expect(budgetProblems(withVars({ PLAN_DAILY_GB_SECONDS: "lots" }), ROOMS)).toEqual([expect.stringContaining("vars.PLAN_DAILY_GB_SECONDS")]);
  });

  it("fails when the relay's rows and the rooms' pass the plan — the relay is the one to lower", () => {
    const beside = 300 * COST.deviceEndRows + 80 * COST.inboxEndRows + COST.deskAlarmRows;
    expect(budgetProblems(withVars({ ROWS_PER_DAY: String(FREE_PLAN_DAILY - ROOM_ROWS - beside) }), ROOMS)).toEqual([expect.stringContaining("vars.ROWS_PER_DAY")]);
    expect(budgetProblems(withVars({ ROWS_PER_DAY: String(FREE_PLAN_DAILY - ROOM_ROWS - beside - 1) }), ROOMS)).toEqual([]);
    // The cap before devices ended by themselves no longer fits: their rows of a later day are part of the day.
    expect(budgetProblems(withVars({ ROWS_PER_DAY: "9000" }), ROOMS)).toEqual([expect.stringContaining("vars.ROWS_PER_DAY")]);
    // Changed on purpose 2026-12-23: 99,632 before the inbox; INBOX_PER_DAY 100 × 3 rows stood beside it (99,932), and
    // since a device has its own share of the day (the inbox's review) it is 80 × 4.
    expect(dayCostOf(SAFE, ROOMS)?.rows).toBe(99_952);
    // The inbox is part of the day: more kept quizzes than the day has rows for fail, and "off" needs a plan without a limit.
    expect(budgetProblems(withVars({ INBOX_PER_DAY: "92" }), ROOMS)).toEqual([expect.stringContaining("vars.ROWS_PER_DAY")]);
    expect(budgetProblems(withVars({ INBOX_PER_DAY: "91" }), ROOMS)).toEqual([]);
    expect(budgetProblems(withVars({ INBOX_PER_DAY: "off" }), ROOMS).length).toBeGreaterThan(0);
    expect(dayCostOf(withVars({ INBOX_PER_DAY: "0" }), ROOMS)?.rows).toBe(99_632);
    expect(budgetProblems(withVars({ ROWS_PER_DAY: "off" }), ROOMS)).toEqual([expect.stringContaining("unlimited rows")]);
    // More rooms a day leave the relay fewer rows: the same relay config then fails.
    expect(budgetProblems(SAFE, { vars: { ROOMS_PER_DAY: "91" } })).toEqual([expect.stringContaining("vars.ROWS_PER_DAY")]);
  });

  it("fails when the requests of both pass the plan (PLAN §3's first caps did: 300 × 2,000 calls)", () => {
    expect(budgetProblems(withVars({ CALLS_PER_DAY: "600000" }), ROOMS)).toEqual([expect.stringContaining("Worker requests"), expect.stringContaining("Durable Object requests")]);
    expect(budgetProblems(withVars({ CALLS_PER_DAY: "off" }), ROOMS)).toHaveLength(3);
    // Durable Object requests are the tighter of the two: a call costs more of them than Worker requests.
    expect(budgetProblems(withVars({ CALLS_PER_DAY: "30000" }), ROOMS)).toEqual([expect.stringContaining("Durable Object requests")]);
    // Links without a limit are also devices without a limit that end by themselves one day: the rows too.
    expect(budgetProblems(withVars({ LINKS_PER_DAY: "off" }), ROOMS)).toHaveLength(4);
  });

  it('"off" for the plan (a paid plan) takes any caps; a plan left out is the free plan', () => {
    expect(budgetProblems(withVars({ PLAN_DAILY_ROWS: "off", PLAN_DAILY_REQUESTS: "off", PLAN_DAILY_GB_SECONDS: "off", ROWS_PER_DAY: "off", CALLS_PER_DAY: "off", LINKS_PER_DAY: "off" }), ROOMS)).toEqual([]);
    expect(budgetProblems(withVars({ PLAN_DAILY_ROWS: undefined, ROWS_PER_DAY: "20000" }), ROOMS)).toEqual([expect.stringContaining("vars.ROWS_PER_DAY")]);
    expect(budgetProblems(withVars({ PLAN_DAILY_REQUESTS: "lots" }), ROOMS)).toEqual([expect.stringContaining("vars.PLAN_DAILY_REQUESTS")]);
  });

  it("fails when either config's caps do not read", () => {
    expect(budgetProblems(SAFE, { vars: {} })).toEqual([expect.stringContaining("cannot be added up")]);
    expect(budgetProblems(withVars({ CALLS_PER_DAY: undefined }), ROOMS)).toEqual([expect.stringContaining("cannot be added up")]);
    expect(budgetProblems(withVars({ INBOX_PER_DAY: undefined }), ROOMS)).toEqual([expect.stringContaining("cannot be added up")]);
    expect(dayCostOf(withVars({ LINKS_PER_DAY: "0", CALLS_PER_DAY: "0", ROWS_PER_DAY: "0", INBOX_PER_DAY: "0" }), ROOMS)).toEqual({ rows: ROOM_ROWS + COST.deskAlarmRows, workerRequests: 90 * ROOM_COST.workerRequests, objectRequests: 90 * ROOM_COST.objectRequests + COST.deskAlarmObjectRequests, gbSeconds: 90 * ROOM_COST.gbSeconds + 20_000 * COST.objectGb + COST.deskAlarmObjectRequests * COST.handlerSeconds * COST.objectGb });
  });
});

describe("the files", () => {
  it("the repository's two configs pass, read as wrangler reads them", () => {
    expect(checkConfigFiles(AGENTS_FILE, ROOMS_FILE)).toEqual([]);
  });

  it("reads comments and trailing commas, and reports both kinds of problem", () => {
    const rooms = '{ "vars": { "ROOMS_PER_DAY": "90", } }';
    expect(checkTexts(`// the relay\n${JSON.stringify(SAFE)}`, rooms)).toEqual([]);
    const problems = checkTexts(JSON.stringify({ ...withVars({ ROWS_PER_DAY: "50000" }) as object, workers_dev: true }), rooms);
    expect(problems).toEqual([expect.stringContaining("$.workers_dev"), expect.stringContaining("vars.ROWS_PER_DAY")]);
  });
});
