// What a link and a call cost on the account's daily allowances, as the deploy's guard counts with them
// (check-config.ts). Measured by test/measure.test.ts in workerd (`pnpm agents:measure`), which fails when a session
// costs more than these; rounded up, with room for a retry.

/** The cost of the relay's two units. */
export const COST = {
  /** Requests to the Worker for one link: the socket, a code, and an assistant's sign-in (two discovery documents, register, the page, the code, the token). The person's yes in the app is a frame, not a request. */
  linkWorkerRequests: 8,
  /** Requests to Durable Objects for the same. */
  linkObjectRequests: 24,
  /**
   * Rows written for the same: 36 measured (the link 9, the code 4, the sign-in 23). The sign-in library's records are
   * most of them, and each is two rows since 2026-12-23: the record and its entry in the index on `expires`, which is
   * what lets the desk clear what is over without reading the whole table.
   */
  linkRows: 40,
  /** Requests to the Worker for one call or tool list. */
  callWorkerRequests: 1,
  /** Requests to Durable Objects for one call: the token's record, the device, the app's answer (1/20), a block (1/25). */
  callObjectRequests: 2.2,
  /** Rows written when an assistant refreshes its token (about once an hour while it is in use). */
  refreshRows: 6,
  /** GB a Durable Object is billed for while it is awake (Cloudflare: 128 MB, whatever it uses). */
  objectGb: 0.128,
  /**
   * Seconds a Durable Object is awake for one request that waits for nothing — an estimate, not a measurement (workerd
   * has no bill): 50 ms, five times Cloudflare's own example figure, as docs/online/STACK.md counts a game's.
   */
  handlerSeconds: 0.05,
} as const;
