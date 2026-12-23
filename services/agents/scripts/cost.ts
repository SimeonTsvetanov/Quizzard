// What a link and a call cost on the account's daily allowances, as the deploy's guard counts with them
// (check-config.ts). Measured by test/measure.test.ts in workerd (`pnpm agents:measure`), which fails when a session
// costs more than these; rounded up, with room for a retry.

/** The cost of the relay's two units. */
export const COST = {
  /** Requests to the Worker for one link: the socket, a code, and an assistant's sign-in (two discovery documents, register, the page, the code, the token). */
  linkWorkerRequests: 8,
  /** Requests to Durable Objects for the same. */
  linkObjectRequests: 24,
  /** Rows written for the same (the sign-in library's records are most of them). */
  linkRows: 24,
  /** Requests to the Worker for one call or tool list. */
  callWorkerRequests: 1,
  /** Requests to Durable Objects for one call: the token's record, the device, the app's answer (1/20), a block (1/25). */
  callObjectRequests: 2.2,
  /** Rows written when an assistant refreshes its token (about once an hour while it is in use). */
  refreshRows: 6,
} as const;
