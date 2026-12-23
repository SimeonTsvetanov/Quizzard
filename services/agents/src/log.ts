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
  // The app let three calls in a row run out of time.
  "link-silent",
  // One address has taken its links of the day (`LINKS_PER_ADDRESS`).
  "links-address-full",
  // A sign-in the person allowed, refused or dropped in the app; one nobody answered in ten minutes; and a token whose
  // sign-in its device does not know (its grant is ended).
  "link-allowed",
  "link-refused",
  "link-dropped",
  "link-unanswered",
  "link-unknown",
  "origin-refused",
  "code-issued",
  "code-limited",
  "code-wrong",
  "code-waiting",
  // An assistant signed in with a code.
  "signed-in",
  "sign-in-failed",
  "register-limited",
  // A registration's body was larger than a client's few lines.
  "register-too-large",
  "token-limited",
  // A request over plain http to a relay that lives at https.
  "http-refused",
  // A library wrote a warning: only that it did, never its text (it can quote what a client sent).
  "library-warning",
  "mcp-limited",
  "device-forgotten",
  // Allowed sign-ins whose grants had ended left a device's list; a device nobody used for 180 days was deleted.
  "link-ended",
  "device-ended",
  // The day's rows are used up: nothing new is written.
  "rows-full",
  "calls-full",
  "call-timeout",
  "call-absent",
  // The inbox (a new quiz made while the app is closed): kept sealed; refused by the format's check; five already wait;
  // the day's quizzes are used up; handed to the app and deleted; unreadable for the app and deleted; seven days old
  // and deleted by the alarm; this device's share of the day is used up; the sign-in that made it ended (while the
  // call was on its way, or later with quizzes still waiting). Counts only: how many wait, how many went.
  "inbox-kept",
  "inbox-refused",
  "inbox-full",
  "inbox-day-full",
  "inbox-device-full",
  "inbox-ended",
  "inbox-taken",
  "inbox-unreadable",
  "inbox-expired",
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
export const LOG_COUNTS = ["linksToday", "callsToday", "rowsToday", "tools", "left", "seconds", "status", "grants", "dropped", "rows", "requests", "calls", "waiting"] as const;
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

/**
 * Makes every `console.warn` of the Worker one fixed line (`library-warning`): that there was a warning, never what it
 * said. The libraries warn with it, and the sign-in library's warnings quote a client's `client_id` address, which a
 * client chooses freely (the security review of 2026-12-23). Nothing else of `console` is touched.
 */
export function quietWarnings(): void {
  console.warn = (): void => {
    log("library-warning");
  };
}
