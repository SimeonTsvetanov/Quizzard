// The room server's only way to write a log line (docs/online/ARCHITECTURE.md §5 "Logged"): a closed list of event names
// and numeric counts. Never a PIN, name, answer, token, address or body — the types leave no place for one. ESLint
// forbids `console` everywhere else in services/rooms.

/** What can be logged, and nothing else. */
export const LOG_EVENTS = [
  "room-opened",
  "rooms-full",
  // One address has opened its rooms of the day (`ROOMS_PER_ADDRESS`).
  "address-full",
  // The e-mail to the owner that the day's rooms run low (alert.ts).
  "alert-sent",
  "alert-failed",
  "pins-taken",
  "create-limited",
  "join-limited",
  "origin-refused",
  // A room deleted (its time up, its alarm, or the host gave up), with the rows its instance wrote and its seats.
  "room-wiped",
  // A room ended because its next step would have written more than ROOM_ROWS_MAX, with its rows and seats.
  "room-over-budget",
  "socket-bad-frames",
  "socket-flooding",
  "host-key-refused",
  // The measuring game (scripts/play-game.ts), never written by the Worker.
  "game-measured",
] as const;
/** One of {@link LOG_EVENTS}. */
export type LogEvent = (typeof LOG_EVENTS)[number];

/**
 * The names a count may have: rooms opened today, PIN draws, seats, frames dropped, SQLite rows; and the measuring
 * game's rows as the machine counts them, sockets dropped, HTTP requests, frames in and the requests they are billed as.
 */
export const LOG_COUNTS = ["roomsToday", "tries", "seats", "dropped", "rows", "machineRows", "drops", "requests", "frames", "billed"] as const;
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
