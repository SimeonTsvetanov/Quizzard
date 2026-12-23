// The relay's only way to write a log line (docs/agents/PLAN.md §0a fence 5): a closed list of event names and numeric
// counts. Never a tool's input or answer, a quiz's text, a code, key, token, address or body — the types leave no place
// for one. ESLint forbids `console` everywhere else in services/agents.

/** What can be logged, and nothing else. */
export const LOG_EVENTS = [
  // An app's `hello` was taken, with the links of the day.
  "link-opened",
  "link-replaced",
  "links-full",
  "link-limited",
  "link-bad-frames",
  "link-flooding",
  "link-key-refused",
  "origin-refused",
  "code-issued",
  "code-limited",
  "code-wrong",
  "code-waiting",
  // An assistant signed in with a code.
  "signed-in",
  "sign-in-failed",
  "register-limited",
  "mcp-limited",
  "device-forgotten",
  // The day's rows are used up: nothing new is written.
  "rows-full",
  "calls-full",
  "call-timeout",
  "call-absent",
  // The sign-in library answered an error (its code is not logged: only that it happened, and the HTTP status).
  "oauth-error",
  // The MCP SDK reported an error outside a call.
  "mcp-error",
  // scripts/try-client.ts and test/measure.test.ts, never written by the Worker.
  "session-measured",
] as const;
/** One of {@link LOG_EVENTS}. */
export type LogEvent = (typeof LOG_EVENTS)[number];

/** The names a count may have. */
export const LOG_COUNTS = ["linksToday", "callsToday", "rowsToday", "tools", "left", "seconds", "status", "grants", "dropped", "rows", "requests", "calls"] as const;
/** One of {@link LOG_COUNTS}. */
export type LogCount = (typeof LOG_COUNTS)[number];

/** The numbers that go with an event; any left out are simply not written. */
export type LogCounts = Partial<Readonly<Record<LogCount, number>>>;

/**
 * Writes one JSON line `{ event, ...counts }` to the Worker's log.
 * @param event - what happened
 * @param counts - numbers only; a count that is not a finite number is left out
 */
export function log(event: LogEvent, counts: LogCounts = {}): void {
  const line: Record<string, string | number> = { event };
  for (const name of LOG_COUNTS) {
    const value = counts[name];
    if (value !== undefined && Number.isFinite(value)) line[name] = value;
  }
  console.log(JSON.stringify(line));
}
