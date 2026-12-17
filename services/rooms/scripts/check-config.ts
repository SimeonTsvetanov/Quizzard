// The deploy's guard on wrangler.jsonc (services/rooms/README.md; .github/workflows/rooms.yml, test and deploy jobs):
// the one address the owner approved (Moni's yes of 2026-12-16, DECISIONS) — `routes` at the top level, exactly
// {@link APPROVED_ROUTES}: the custom domain rooms.quizmage.com — and no other `route`, `routes` or `custom_domain` key
// at any depth (online PLAN §0a fence 6: any other address needs his yes and a change here); and limits that read
// (src/caps.ts: a number or "off"), with a daily room cap whose rows stay under the plan's (`vars.PLAN_DAILY_ROWS`: the
// free plan's 100,000; "off" on a paid plan). The file is read with wrangler's own JSONC reader, so comments and trailing
// commas read as wrangler reads them. Exit code 0 or 1.
import { fileURLToPath } from "node:url";
import { ROOM_ROWS_MAX } from "@simeonts/quizzard-quiz-online-core";
import { experimental_readRawConfig } from "wrangler";
import { readCap } from "../src/caps.ts";

/** Keys that attach the Worker to a domain or a route. */
export const ROUTE_KEYS: ReadonlySet<string> = new Set(["route", "routes", "custom_domain"]);
/** The one address the Worker may be attached to: a Worker Custom Domain, which makes its own DNS record and certificate. */
export const APPROVED_ROUTES: readonly { readonly pattern: string; readonly custom_domain: boolean }[] = [{ pattern: "rooms.quizmage.com", custom_domain: true }];
/** SQLite rows the account may write a day on the free plan (STACK contradiction 1). */
export const DAILY_ROWS = 100_000;
/**
 * Rows a room costs outside its own count (`ROOM_ROWS_MAX` counts what online-core writes): creating its two tables, 2
 * rows each in workerd (scripts/play-game.ts `TABLE_ROWS`), and the gate's count of the room, of its opener and that
 * opener's deletion on a later day.
 */
export const ROWS_OUTSIDE_ROOM = 7;

/**
 * Returns where a route key stands in a parsed config, at any depth (`$.env.production.routes`).
 * @param value - the parsed config, or any part of it
 * @param path - where `value` stands
 */
export function routeKeysIn(value: unknown, path = "$"): readonly string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => routeKeysIn(item, `${path}[${String(index)}]`));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [...(ROUTE_KEYS.has(key) ? [`${path}.${key}`] : []), ...routeKeysIn(inner, `${path}.${key}`)]);
}

/** Whether a value is exactly one route entry of {@link APPROVED_ROUTES}: its two fields with their values, nothing more. */
function isApprovedEntry(value: unknown, approved: (typeof APPROVED_ROUTES)[number]): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value).sort();
  return keys.length === 2 && keys[0] === "custom_domain" && keys[1] === "pattern"
    && Reflect.get(value, "pattern") === approved.pattern && Reflect.get(value, "custom_domain") === approved.custom_domain;
}

/**
 * Returns the config without its top-level `routes` when that is exactly {@link APPROVED_ROUTES} (the same entries in
 * the same order, no more and no fewer); anything else is returned as it is, for {@link routeKeysIn} to refuse.
 * @param config - the parsed config
 */
function withoutApprovedRoutes(config: unknown): unknown {
  if (typeof config !== "object" || config === null || Array.isArray(config)) return config;
  const routes: unknown = Reflect.get(config, "routes");
  if (!Array.isArray(routes) || routes.length !== APPROVED_ROUTES.length) return config;
  if (!APPROVED_ROUTES.every((approved, index) => isApprovedEntry(routes[index], approved))) return config;
  return Object.fromEntries(Object.entries(config).filter(([key]) => key !== "routes"));
}

/** A variable of the parsed config, when it is a text. */
function varOf(config: unknown, name: string): string | undefined {
  const vars: unknown = typeof config === "object" && config !== null ? Reflect.get(config, "vars") : undefined;
  const text: unknown = typeof vars === "object" && vars !== null ? Reflect.get(vars, name) : undefined;
  return typeof text === "string" ? text : undefined;
}

/** Reads a limit of the config as the Worker does (src/caps.ts): a number, `Infinity` for "off", `null` for anything else. */
function capOf(config: unknown, name: string): number | null {
  try {
    return readCap(varOf(config, name), name);
  } catch {
    return null;
  }
}

/**
 * Returns the rows a day of rooms may write at most: `ROOMS_PER_DAY` × (`ROOM_ROWS_MAX` + {@link ROWS_OUTSIDE_ROOM}).
 * @param config - the parsed config
 * @returns the rows (`Infinity` with the cap "off"), or `null` when `vars.ROOMS_PER_DAY` is missing, or neither a whole number from 0 up nor "off"
 */
export function dailyRowsOf(config: unknown): number | null {
  // Because a config without the variable is a mistake here, though the Worker would read it as "off".
  const rooms = varOf(config, "ROOMS_PER_DAY") === undefined ? null : capOf(config, "ROOMS_PER_DAY");
  return rooms === null ? null : rooms * (ROOM_ROWS_MAX + ROWS_OUTSIDE_ROOM);
}

/**
 * Returns the rows the account's plan lets it write a day: `vars.PLAN_DAILY_ROWS` — {@link DAILY_ROWS} on the free plan
 * (also when left out: the careful reading), "off" on a paid plan, which bills rows instead of stopping at a number.
 * @param config - the parsed config
 * @returns the rows (`Infinity` for "off"), or `null` when the variable is neither
 */
export function planRowsOf(config: unknown): number | null {
  return varOf(config, "PLAN_DAILY_ROWS") === undefined ? DAILY_ROWS : capOf(config, "PLAN_DAILY_ROWS");
}

/**
 * Returns what is wrong with a config, one line each; none when it may be deployed.
 * @param config - the parsed config
 */
export function configProblems(config: unknown): readonly string[] {
const routes = routeKeysIn(withoutApprovedRoutes(config)).map((at) => `${at}: only the approved custom domain ${APPROVED_ROUTES.map((route) => route.pattern).join(", ")} may stand here, at the top level; any other route needs the owner's yes and a change to this guard (README).`);
  const limits = ["ROOMS_PER_ADDRESS", "ROOMS_ALERT_AT"].flatMap((name) => (capOf(config, name) === null ? [`vars.${name}: neither a whole number nor "off".`] : []));
  const rows = dailyRowsOf(config);
  const plan = planRowsOf(config);
  if (rows === null) return [...routes, ...limits, 'vars.ROOMS_PER_DAY: neither a whole number nor "off".'];
  if (plan === null) return [...routes, ...limits, 'vars.PLAN_DAILY_ROWS: neither a whole number nor "off".'];
  // Because a plan that stops at a number of rows a day needs a number of rooms a day under it; "off" needs a plan without one.
  if (Number.isFinite(plan) && rows >= plan) return [...routes, ...limits, `vars.ROOMS_PER_DAY: ${Number.isFinite(rows) ? String(rows) : "unlimited"} rows a day at most, not under the plan's ${String(plan)} (vars.PLAN_DAILY_ROWS).`];
  return [...routes, ...limits];
}

/**
 * Reads a wrangler config file as wrangler does (JSONC) and returns its problems.
 * @param file - the config's path
 */
export function checkConfigFile(file: string): readonly string[] {
  const read = experimental_readRawConfig({ config: file });
  // Because wrangler may follow a redirect to a generated config; the guard is about the file in the repository.
  if (read.redirected) return [`${file}: wrangler read a redirected config instead.`];
  return configProblems(read.rawConfig);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] ?? fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  const problems = checkConfigFile(file);
  for (const problem of problems) process.stdout.write(`::error file=services/rooms/wrangler.jsonc::${problem}\n`);
  if (problems.length === 0) process.stdout.write("wrangler.jsonc: no address but the approved one; the daily rows fit.\n");
  process.exitCode = problems.length === 0 ? 0 : 1;
}
