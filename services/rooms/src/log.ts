// The room server's only way to write a log line (docs/online/ARCHITECTURE.md §5 "Logged"): a closed list of event names
// and numeric counts. Never a PIN, name, answer, token, address or body — the types leave no place for one. ESLint
// forbids `console` everywhere else in services/rooms.

/** What can be logged, and nothing else. */
export const LOG_EVENTS = ["room-opened", "rooms-full", "pins-taken", "create-limited", "join-limited", "origin-refused"] as const;
/** One of {@link LOG_EVENTS}. */
export type LogEvent = (typeof LOG_EVENTS)[number];

/** The names a count may have: rooms opened today, PIN draws, seats, frames dropped, SQLite rows. */
export const LOG_COUNTS = ["roomsToday", "tries", "seats", "dropped", "rows"] as const;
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
