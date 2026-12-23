// The deploy's guard on wrangler.jsonc (services/agents/README.md; .github/workflows/agents.yml, test and deploy jobs),
// as the room server has one (services/rooms/scripts/check-config.ts, whose readers it uses and never changes):
// 1. the one address the owner approved (docs/agents/SPEC.md §7.2, Moni's yes of 2026-12-23): `routes` at the top level,
//    exactly {@link APPROVED_ROUTES} — the custom domain agents.quizmage.com — and no other `route`, `routes` or
//    `custom_domain` key at any depth; no workers.dev address and no preview addresses beside it;
// 2. limits that read (src/caps.ts: a whole number or "off"), no invocation logs (PLAN §0a fence 5);
// 3. BOTH Workers' days together under the account's plan (PLAN §0a fence 4): the rooms' reserved rows plus the relay's
//    `ROWS_PER_DAY` and the rows devices write on a later day when their alarms ring (`LINKS_PER_DAY` × `deviceEndRows`)
//    or a quiz kept for a closed app goes (`INBOX_PER_DAY` × `inboxEndRows`),
//    and the requests a full day of rooms and of the relay's caps makes, against `PLAN_DAILY_ROWS` and
//    `PLAN_DAILY_REQUESTS` (the free plan's 100,000 each; "off" on a paid plan); and the time Durable Objects are awake
//    (the relay's waiting calls at `WAIT_SECONDS_PER_DAY`, its handlers, and an estimate for the rooms) against
//    `PLAN_DAILY_GB_SECONDS` (13,000);
// 4. what must not be loosened in a deployed config (the security review of 2026-12-23): `ORIGINS` and `MCP_ORIGINS`
//    exactly as approved, `CODE_TRIES` a number and `RATE_LIMITS` "on" ("off" is for the measuring tests only).
// Read with wrangler's own JSONC reader. Exit code 0 or 1.
import { fileURLToPath } from "node:url";
import { experimental_readRawConfig } from "wrangler";
import { dailyRowsOf, routeKeysIn } from "../../rooms/scripts/check-config.ts";
import { readCap, readSwitch } from "../src/caps.ts";
import { COST } from "./cost.ts";

/** The one address the Worker may be attached to: a Worker Custom Domain, which makes its own DNS record and certificate. */
export const APPROVED_ROUTES: readonly { readonly pattern: string; readonly custom_domain: boolean }[] = [{ pattern: "agents.quizmage.com", custom_domain: true }];
/** What the free plan allows a day, for rows written and for requests (Workers and Durable Objects each). */
export const FREE_PLAN_DAILY = 100_000;
/** What the free plan allows a day of Durable Object duration, in GB-s. */
export const FREE_PLAN_DAILY_GB_SECONDS = 13_000;
/** The pages that may open the app's routes, and the browser pages that may call /mcp (none): a change needs the owner's yes and a change here. */
export const APPROVED_ORIGINS = { ORIGINS: "https://quizmage.com", MCP_ORIGINS: "" } as const;
/**
 * What one online game costs the rooms' Worker in requests, at the most careful reading (docs/online/STACK.md §"What a
 * game costs": 91 Worker requests; 411 Durable Object requests if keep-alive pings counted). A full day of rooms is
 * `ROOMS_PER_DAY` games.
 */
export const ROOM_COST = {
  workerRequests: 91,
  objectRequests: 411,
  /**
   * GB-s of one game — the rooms' own estimate, not a measurement (docs/online/STACK.md §"What a game costs": about
   * 1,770 handler runs; 2.3 GB-s at 10 ms each, 11 at 50 ms). It holds while rooms hibernate between messages; a room
   * that never slept would be 1,382.
   */
  gbSeconds: 11,
} as const;
/** The relay's limits the guard reads; each must be a whole number or "off". */
const CAPS = ["ROWS_PER_DAY", "LINKS_PER_DAY", "CALLS_PER_DAY", "CALLS_PER_LINK", "LINKS_PER_ADDRESS", "LINKS_PER_DEVICE", "WAIT_SECONDS_PER_DAY", "REGISTRATIONS_PER_DAY", "CODE_TRIES", "WRONG_CODES_PER_DAY", "INBOX_PER_DAY", "INBOX_PER_DEVICE"] as const;

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
}

function varOf(config: unknown, name: string): string | undefined {
  const text = field(field(config, "vars"), name);
  return typeof text === "string" ? text : undefined;
}

/** Reads a limit as the Worker does: a number, `Infinity` for "off", `null` for anything else or a variable left out. */
function capOf(config: unknown, name: string): number | null {
  // Because a config without the variable is a mistake here, though the Worker would read it as "off".
  if (varOf(config, name) === undefined) return null;
  try {
    return readCap(varOf(config, name), name);
  } catch {
    return null;
  }
}

/** What the plan allows a day: the variable, or the free plan's number when it is left out (the careful reading). */
function planOf(config: unknown, name: string, free: number = FREE_PLAN_DAILY): number | null {
  return varOf(config, name) === undefined ? free : capOf(config, name);
}

function isApprovedEntry(value: unknown, approved: (typeof APPROVED_ROUTES)[number]): boolean {
  if (typeof value !== "object" || value === null) return false;
  const keys = Object.keys(value).sort();
  return keys.length === 2 && keys[0] === "custom_domain" && keys[1] === "pattern" && Reflect.get(value, "pattern") === approved.pattern && Reflect.get(value, "custom_domain") === approved.custom_domain;
}

/** The config without its top-level `routes` when that is exactly the approved list; as it is otherwise. */
function withoutApprovedRoutes(config: unknown): unknown {
  const routes = field(config, "routes");
  if (typeof config !== "object" || config === null || !Array.isArray(routes)) return config;
  if (routes.length !== APPROVED_ROUTES.length || !APPROVED_ROUTES.every((approved, index) => isApprovedEntry(routes[index], approved))) return config;
  return Object.fromEntries(Object.entries(config).filter(([name]) => name !== "routes"));
}

function shown(count: number): string {
  return Number.isFinite(count) ? String(Math.ceil(count)) : "unlimited";
}

/**
 * Returns what is wrong with the relay's own config, one line each.
 * @param config - the parsed services/agents/wrangler.jsonc
 */
export function configProblems(config: unknown): readonly string[] {
  const routes = routeKeysIn(withoutApprovedRoutes(config)).map((at) => `${at}: only the approved custom domain ${APPROVED_ROUTES.map((route) => route.pattern).join(", ")} may stand here, at the top level; any other route needs the owner's yes and a change to this guard (README).`);
  const missing = field(config, "routes") === undefined ? ["$.routes: the approved custom domain is missing; the sign-in's issuer and the connector's address are that one origin."] : [];
  const addresses = ["workers_dev", "preview_urls"].flatMap((name) => (field(config, name) === false ? [] : [`$.${name}: must be false; the relay has one address.`]));
  const logs = field(field(field(config, "observability"), "logs"), "invocation_logs") === false ? [] : ["$.observability.logs.invocation_logs: must be false; invocation logs carry request addresses and headers (PLAN fence 5)."];
  const limits = CAPS.flatMap((name) => (capOf(config, name) === null ? [`vars.${name}: missing, or neither a whole number nor "off".`] : []));
  let switches: readonly string[] = [];
  try {
    // Because the per-minute limits are what slows a flood at the door: "off" is for the measuring tests, never deployed.
    if (!readSwitch(varOf(config, "RATE_LIMITS"), "RATE_LIMITS")) switches = ['vars.RATE_LIMITS: must be "on" in a deployed config.'];
  } catch {
    switches = ['vars.RATE_LIMITS: neither "on" nor "off".'];
  }
  // Because a pairing code is eight characters: without a count of wrong tries it can be guessed.
  const tries = capOf(config, "CODE_TRIES") === Infinity ? ['vars.CODE_TRIES: must be a number in a deployed config, not "off".'] : [];
  const origins = (["ORIGINS", "MCP_ORIGINS"] as const).flatMap((name) => (varOf(config, name) === APPROVED_ORIGINS[name] ? [] : [`vars.${name}: must be exactly "${APPROVED_ORIGINS[name]}"; another page that may reach the relay needs the owner's yes and a change to this guard.`]));
  const url = varOf(config, "PUBLIC_URL");
  const origin = url === `https://${APPROVED_ROUTES[0]?.pattern ?? ""}` ? [] : ["vars.PUBLIC_URL: must be https:// and the approved custom domain, with nothing after it."];
  return [...routes, ...missing, ...addresses, ...logs, ...limits, ...switches, ...tries, ...origins, ...origin];
}

/** What a full day of both Workers costs at most, by their caps. */
export interface DayCost {
  readonly rows: number;
  readonly workerRequests: number;
  readonly objectRequests: number;
  /** GB-s of Durable Object duration: the rooms' estimate, the relay's waiting calls at their cap, and its handlers. */
  readonly gbSeconds: number;
}

/**
 * Adds up a day at both Workers' caps. Requests refused at the door (a wrong token, a rate limit, a stranger's page)
 * are in no cap and not in the sum, as for the rooms: the caps bound what is admitted.
 * @param agents - the parsed services/agents/wrangler.jsonc
 * @param rooms - the parsed services/rooms/wrangler.jsonc
 * @returns the sums (`Infinity` where a cap is "off"); `null` when a cap of either config cannot be read
 */
export function dayCostOf(agents: unknown, rooms: unknown): DayCost | null {
  const roomRows = dailyRowsOf(rooms);
  const roomsPerDay = field(field(rooms, "vars"), "ROOMS_PER_DAY");
  const [rows, links, calls, wait, inbox] = [capOf(agents, "ROWS_PER_DAY"), capOf(agents, "LINKS_PER_DAY"), capOf(agents, "CALLS_PER_DAY"), capOf(agents, "WAIT_SECONDS_PER_DAY"), capOf(agents, "INBOX_PER_DAY")];
  if (roomRows === null || typeof roomsPerDay !== "string" || rows === null || links === null || calls === null || wait === null || inbox === null) return null;
  const games = readCap(roomsPerDay, "ROOMS_PER_DAY");
  // `0 * Infinity` is NaN: a cap of 0 costs nothing whatever the other factor.
  const times = (count: number, each: number): number => (count === 0 ? 0 : count * each);
  // The relay's Durable Object requests: a link's and a call's, the alarms that end earlier days' devices, the desk's alarm.
  // A quiz kept for a closed app is no call of `CALLS_PER_DAY` (nothing is passed on): it has its own cap and cost.
  const relayObjectRequests = times(links, COST.linkObjectRequests) + times(calls, COST.callObjectRequests) + times(links, COST.deviceEndObjectRequests) + times(inbox, COST.inboxObjectRequests) + COST.deskAlarmObjectRequests;
  return {
    // The desk counts `ROWS_PER_DAY` as they are written or allowed for; beside them stand the rows of earlier days'
    // devices whose alarms ring today, the quizzes kept on earlier days that go today, and the desk's own alarm.
    rows: roomRows + rows + times(links, COST.deviceEndRows) + times(inbox, COST.inboxEndRows) + COST.deskAlarmRows,
    workerRequests: times(games, ROOM_COST.workerRequests) + times(links, COST.linkWorkerRequests) + times(calls, COST.callWorkerRequests) + times(inbox, COST.inboxWorkerRequests),
    objectRequests: times(games, ROOM_COST.objectRequests) + relayObjectRequests,
    // Waiting is the large part: a device's object is awake for as long as a call waits for the app. The rest is every
    // Durable Object request of the relay at a handler's length, and the reading and sealing of each kept quiz.
    gbSeconds: times(games, ROOM_COST.gbSeconds) + times(wait, COST.objectGb) + relayObjectRequests * COST.handlerSeconds * COST.objectGb + times(inbox, COST.inboxSeconds * COST.objectGb),
  };
}

/**
 * Returns what is wrong with the two configs together: a day at both Workers' caps must fit the plan.
 * @param agents - the parsed services/agents/wrangler.jsonc
 * @param rooms - the parsed services/rooms/wrangler.jsonc
 */
export function budgetProblems(agents: unknown, rooms: unknown): readonly string[] {
  const planRows = planOf(agents, "PLAN_DAILY_ROWS");
  const planRequests = planOf(agents, "PLAN_DAILY_REQUESTS");
  if (planRows === null) return ['vars.PLAN_DAILY_ROWS: neither a whole number nor "off".'];
  if (planRequests === null) return ['vars.PLAN_DAILY_REQUESTS: neither a whole number nor "off".'];
  const planDuration = planOf(agents, "PLAN_DAILY_GB_SECONDS", FREE_PLAN_DAILY_GB_SECONDS);
  if (planDuration === null) return ['vars.PLAN_DAILY_GB_SECONDS: neither a whole number nor "off".'];
  const cost = dayCostOf(agents, rooms);
  if (cost === null) return ["The day's cost cannot be added up: a cap of the relay or ROOMS_PER_DAY of services/rooms/wrangler.jsonc does not read."];
  const problems: string[] = [];
  // Because a plan that stops at a number needs both Workers' caps under it; "off" needs a plan without one.
  if (Number.isFinite(planRows) && cost.rows >= planRows) problems.push(`vars.ROWS_PER_DAY: with the rooms' reserved rows, what devices write when they end by themselves (LINKS_PER_DAY × ${String(COST.deviceEndRows)}) and when a kept quiz goes (INBOX_PER_DAY × ${String(COST.inboxEndRows)}) the day may write ${shown(cost.rows)} rows, not under the plan's ${String(planRows)} (vars.PLAN_DAILY_ROWS). The rooms come first: lower ROWS_PER_DAY.`);
  if (Number.isFinite(planRequests) && cost.workerRequests >= planRequests) problems.push(`vars.CALLS_PER_DAY / LINKS_PER_DAY: with a full day of rooms the day may make ${shown(cost.workerRequests)} Worker requests, not under the plan's ${String(planRequests)} (vars.PLAN_DAILY_REQUESTS).`);
  if (Number.isFinite(planRequests) && cost.objectRequests >= planRequests) problems.push(`vars.CALLS_PER_DAY / LINKS_PER_DAY: with a full day of rooms the day may make ${shown(cost.objectRequests)} Durable Object requests, not under the plan's ${String(planRequests)} (vars.PLAN_DAILY_REQUESTS).`);
  if (Number.isFinite(planDuration) && cost.gbSeconds >= planDuration) problems.push(`vars.WAIT_SECONDS_PER_DAY: with a full day of rooms (an estimate of ${String(ROOM_COST.gbSeconds)} GB-s a game) the day may keep Durable Objects awake for ${shown(cost.gbSeconds)} GB-s, not under the plan's ${String(planDuration)} (vars.PLAN_DAILY_GB_SECONDS).`);
  return problems;
}

function read(file: string): { readonly config: unknown } | { readonly problem: string } {
  const result = experimental_readRawConfig({ config: file });
  // Because wrangler may follow a redirect to a generated config; the guard is about the files in the repository.
  return result.redirected ? { problem: `${file}: wrangler read a redirected config instead.` } : { config: result.rawConfig };
}

/**
 * Reads both wrangler configs as wrangler does (JSONC) and returns their problems.
 * @param agentsFile - the relay's config
 * @param roomsFile - the room server's config
 */
export function checkConfigFiles(agentsFile: string, roomsFile: string): readonly string[] {
  const agents = read(agentsFile);
  const rooms = read(roomsFile);
  if ("problem" in agents) return [agents.problem];
  if ("problem" in rooms) return [rooms.problem];
  return [...configProblems(agents.config), ...budgetProblems(agents.config, rooms.config)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const agentsFile = process.argv[2] ?? fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  const roomsFile = process.argv[3] ?? fileURLToPath(new URL("../../rooms/wrangler.jsonc", import.meta.url));
  const problems = checkConfigFiles(agentsFile, roomsFile);
  for (const problem of problems) process.stdout.write(`::error file=services/agents/wrangler.jsonc::${problem}\n`);
  if (problems.length === 0) process.stdout.write("wrangler.jsonc: the approved address only; with the rooms, the day's rows, requests and awake time stay under the plan.\n");
  process.exitCode = problems.length === 0 ? 0 : 1;
}
