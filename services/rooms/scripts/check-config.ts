// The deploy's guard on wrangler.jsonc (services/rooms/README.md; .github/workflows/rooms.yml, test and deploy jobs):
// no `route`, `routes` or `custom_domain` key at any depth — the address rooms.quizmage.com is a later, owner-approved
// change (online PLAN §0a fence 6) — and a daily room cap whose rows stay under the free plan's 100,000. The file is
// read with wrangler's own JSONC reader, so comments and trailing commas read as wrangler reads them. Exit code 0 or 1.
import { fileURLToPath } from "node:url";
import { ROOM_ROWS_MAX } from "@simeonts/quizzard-quiz-online-core";
import { experimental_readRawConfig } from "wrangler";

/** Keys that attach the Worker to a domain or a route. */
export const ROUTE_KEYS: ReadonlySet<string> = new Set(["route", "routes", "custom_domain"]);
/** SQLite rows the account may write a day on the free plan (STACK contradiction 1). */
export const DAILY_ROWS = 100_000;
/**
 * Rows a room costs outside its own count (`ROOM_ROWS_MAX` counts what online-core writes): creating its two tables, 2
 * rows each in workerd (scripts/play-game.ts `TABLE_ROWS`), and the gate's count of the room.
 */
export const ROWS_OUTSIDE_ROOM = 5;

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

/**
 * Returns the rows a day of rooms may write at most: `ROOMS_PER_DAY` × (`ROOM_ROWS_MAX` + {@link ROWS_OUTSIDE_ROOM}).
 * @param config - the parsed config
 * @returns the rows, or `null` when `vars.ROOMS_PER_DAY` is not a whole number from 0 up
 */
export function dailyRowsOf(config: unknown): number | null {
  const vars: unknown = typeof config === "object" && config !== null ? Reflect.get(config, "vars") : undefined;
  const text: unknown = typeof vars === "object" && vars !== null ? Reflect.get(vars, "ROOMS_PER_DAY") : undefined;
  const rooms = typeof text === "string" ? Number(text) : Number.NaN;
  return Number.isInteger(rooms) && rooms >= 0 ? rooms * (ROOM_ROWS_MAX + ROWS_OUTSIDE_ROOM) : null;
}

/**
 * Returns what is wrong with a config, one line each; none when it may be deployed.
 * @param config - the parsed config
 */
export function configProblems(config: unknown): readonly string[] {
  const routes = routeKeysIn(config).map((at) => `${at}: a route or custom domain needs the owner's yes and a change to rooms.yml (README).`);
  const rows = dailyRowsOf(config);
  if (rows === null) return [...routes, "vars.ROOMS_PER_DAY: not a whole number."];
  if (rows >= DAILY_ROWS) return [...routes, `vars.ROOMS_PER_DAY: ${String(rows)} rows a day at most, not under ${String(DAILY_ROWS)}.`];
  return routes;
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
  if (problems.length === 0) process.stdout.write("wrangler.jsonc: no route, no custom domain; the daily rows fit.\n");
  process.exitCode = problems.length === 0 ? 0 : 1;
}
