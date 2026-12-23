// What a link and a call cost on the account's daily allowances, as the deploy's guard counts with them
// (check-config.ts). Measured by test/measure.test.ts in workerd (`pnpm agents:measure`), which fails when a session
// costs more than these; rounded up, with room for a retry.

/** The cost of the relay's two units. */
export const COST = {
  /** Requests to the Worker for one link: the socket, a code, and an assistant's sign-in (two discovery documents, register, the page, the code, the token). The person's yes in the app is a frame, not a request. */
  linkWorkerRequests: 8,
  /**
   * Requests to Durable Objects for the same: 18.05 measured, and the look at the sign-in library's records when an
   * app that has allowed sign-ins says `hello` again — a list and one record per sign-in (2 measured for one
   * sign-in; at most 8 sign-ins, so 9).
   */
  linkObjectRequests: 28,
  /**
   * Rows written for the same: 40 measured (the link 10, the code 4, the sign-in 26). The sign-in library's records are
   * most of them, and each is two rows since 2026-12-23: the record and its entry in the index on `expires`, which is
   * what lets the desk clear what is over without reading the whole table. Two of the sign-in's are the registration
   * of a client that registered itself, which gets its 180 days at its first sign-in (38 for Claude and ChatGPT, which
   * name themselves by a web address and are never stored).
   */
  linkRows: 40,
  /** Requests to the Worker for one call or tool list. */
  callWorkerRequests: 1,
  /** Requests to Durable Objects for one call: the token's record, the device, the app's answer (1/20), a block (1/25). */
  callObjectRequests: 2.2,
  /** Rows written when an assistant refreshes its token (about once an hour while it is in use). */
  refreshRows: 6,
  /**
   * Rows a device writes when its alarm rings for the look at its own record (src/idle.ts), on a LATER day than the
   * link that was counted, so the desk's day does not hold them: an ended sign-in taken out of the list (1) and the
   * alarm set again (1), or the record's end — the tool list, the day's links and calls, the device's name, the list
   * and the alarm, a delete each (Cloudflare counts a delete as a row written; not measured: workerd has no bill). A
   * device's alarm rings for this about once in 180 days (30 until 2026-12-23), so a day sees at most as many as a day's links: the guard adds
   * `LINKS_PER_DAY` × this to the day's rows.
   */
  deviceEndRows: 6,
  /** Requests to Durable Objects for the same: the alarm's own run, a list of the device's grants and one record per sign-in (at most 8). */
  deviceEndObjectRequests: 10,
  /**
   * The inbox (a new quiz kept sealed while the app is closed; SPEC §4d). Requests to the Worker for one kept quiz: the
   * assistant's `create_quiz`.
   */
  inboxWorkerRequests: 1,
  /**
   * Requests to Durable Objects for the same: the token's record, the device, the desk's count of the day's kept
   * quizzes (3 measured) — and, on a later day, the alarm that deletes it unread (1). Handing it to the app is frames of
   * a link that is counted anyway.
   */
  inboxObjectRequests: 4,
  /**
   * Rows written for one kept quiz, all counted in the day's rows when it is kept: 6 measured (the sealed quiz, the
   * list of what waits and the alarm in the device; the day's count of kept quizzes, this device's own count of them
   * and the day's row at the desk). 5 until a device had its own share of the day (2026-12-23).
   */
  inboxRows: 6,
  /**
   * Rows a device writes when a kept quiz goes, on a LATER day than the one it was counted on: the sealed quiz deleted
   * and the list written (handed over, or `dropped`), and the alarm set again when the alarm did it. Every kept quiz
   * goes once, within seven days, so a day sees about as many as a day's kept quizzes: the guard adds `INBOX_PER_DAY`
   * × this to the day's rows. The fourth row is the device's own count of the day (`INBOX_PER_DEVICE`), which the
   * desk's alarm deletes the day after: one for each quiz when every quiz came from another device.
   */
  inboxEndRows: 4,
  /**
   * Seconds a device's object is awake to read, check and seal one quiz — an estimate, not a measurement: one second,
   * twenty times a plain handler, for a quiz of the largest size (200,000 characters) read by the format's check.
   */
  inboxSeconds: 1,
  /**
   * Rows the desk's daily alarm (src/desk.ts) may write outside the day's count: on a day nobody used the relay it
   * deletes the last day's count without making a new one, and sets itself for the next record's end.
   */
  deskAlarmRows: 2,
  /** Runs of the desk's alarm a day, each a Durable Object request: one at the day's start, and one more when over 500 records had ended. */
  deskAlarmObjectRequests: 2,
  /** GB a Durable Object is billed for while it is awake (Cloudflare: 128 MB, whatever it uses). */
  objectGb: 0.128,
  /**
   * Seconds a Durable Object is awake for one request that waits for nothing — an estimate, not a measurement (workerd
   * has no bill): 50 ms, five times Cloudflare's own example figure, as docs/online/STACK.md counts a game's.
   */
  handlerSeconds: 0.05,
} as const;
