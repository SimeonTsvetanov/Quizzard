// Every limit of the relay that follows the Cloudflare plan, read in ONE place from the Worker's variables
// (wrangler.jsonc `vars`; README "Changing or removing a limit"), as the room server does (services/rooms/src/caps.ts).
// Each is a whole number from 0 up, or "off" for no limit — so a paid plan changes or removes one by editing one line of
// wrangler.jsonc, and no code. The rest of the Worker asks only this module. The limits of the link itself (frame sizes,
// calls in a window, the wait for an answer) are the protocol's and live in agent-link `limits.ts`.
import { CALL_TIMEOUT_MS, CODE_TRIES } from "@simeonts/quizzard-quiz-agent-link";

const MS = 1_000;
/** The value that switches a limit off. */
export const OFF = "off";

/** A limit as the code counts with it: a whole number from 0 up, or `Infinity` for none (no count ever reaches it). */
export type Cap = number;

/** The relay's limits. */
export interface Caps {
  /** SQLite rows the relay writes a UTC day, everything together (`ROWS_PER_DAY`). */
  readonly rowsPerDay: Cap;
  /** App sockets taken a UTC day, all devices together (`LINKS_PER_DAY`). */
  readonly linksPerDay: Cap;
  /** Calls and tool lists passed to open apps a UTC day, all devices together (`CALLS_PER_DAY`). */
  readonly callsPerDay: Cap;
  /** Calls and tool lists passed to one device's app a UTC day (`CALLS_PER_LINK`). */
  readonly callsPerLink: Cap;
  /** App sockets one connecting address may take a UTC day (`LINKS_PER_ADDRESS`). */
  readonly linksPerAddress: Cap;
  /** Links one device may open a UTC day (`LINKS_PER_DEVICE`). */
  readonly linksPerDevice: Cap;
  /** Milliseconds calls may keep devices awake a UTC day, all devices together (`WAIT_SECONDS_PER_DAY` × 1,000). */
  readonly waitMsPerDay: Cap;
  /** Clients that may register themselves a UTC day (`REGISTRATIONS_PER_DAY`). */
  readonly registrationsPerDay: Cap;
  /** Wrong pairing codes one address may type in ten minutes (`CODE_TRIES`). */
  readonly codeTries: Cap;
  /** Wrong pairing codes everyone together may type a UTC day (`WRONG_CODES_PER_DAY`). */
  readonly wrongCodesPerDay: Cap;
  /** New quizzes kept for closed apps a UTC day, all devices together (`INBOX_PER_DAY`). */
  readonly inboxPerDay: Cap;
  /** New quizzes kept for ONE device's closed app a UTC day (`INBOX_PER_DEVICE`): nobody uses up everyone's day alone. */
  readonly inboxPerDevice: Cap;
  /** Whether the per-minute rate limits are asked (`RATE_LIMITS`: "on" or "off"). */
  readonly hasRateLimits: boolean;
}

/** The variables the limits are read from; one left out counts as "off" — but `CODE_TRIES`, which has the link's default. */
export interface CapsEnv {
  readonly ROWS_PER_DAY?: string;
  readonly LINKS_PER_DAY?: string;
  readonly CALLS_PER_DAY?: string;
  readonly CALLS_PER_LINK?: string;
  readonly LINKS_PER_ADDRESS?: string;
  readonly LINKS_PER_DEVICE?: string;
  readonly WAIT_SECONDS_PER_DAY?: string;
  readonly REGISTRATIONS_PER_DAY?: string;
  readonly CODE_TRIES?: string;
  readonly WRONG_CODES_PER_DAY?: string;
  readonly INBOX_PER_DAY?: string;
  readonly INBOX_PER_DEVICE?: string;
  readonly RATE_LIMITS?: string;
}

/** Whether a cap limits anything. */
export const isCapped = (cap: Cap): boolean => Number.isFinite(cap);

/**
 * Reads one limit.
 * @param text - the variable's value: a whole number from 0 up, or "off"; left out or empty = "off"
 * @param name - the variable, for the error
 * @throws {@link RangeError} for anything else — a broken deploy, not a client's mistake
 */
export function readCap(text: string | undefined, name: string): Cap {
  const value = (text ?? "").trim().toLowerCase();
  if (value === "" || value === OFF) return Number.POSITIVE_INFINITY;
  const cap = Number(value);
  if (!Number.isInteger(cap) || cap < 0) throw new RangeError(`${name} must be a whole number from 0 up, or "${OFF}".`);
  return cap;
}

/**
 * Reads a switch.
 * @param text - "on" or "off"; left out or empty = on
 * @param name - the variable, for the error
 * @throws {@link RangeError} for anything else
 */
export function readSwitch(text: string | undefined, name: string): boolean {
  const value = (text ?? "").trim().toLowerCase();
  if (value === "" || value === "on") return true;
  if (value === OFF) return false;
  throw new RangeError(`${name} must be "on" or "${OFF}".`);
}

/**
 * Reads every limit of the Worker.
 * @param env - the Worker's variables
 * @throws {@link RangeError} when one is neither a whole number from 0 up nor "off"
 */
export function readCaps(env: CapsEnv): Caps {
  return {
    rowsPerDay: readCap(env.ROWS_PER_DAY, "ROWS_PER_DAY"),
    linksPerDay: readCap(env.LINKS_PER_DAY, "LINKS_PER_DAY"),
    callsPerDay: readCap(env.CALLS_PER_DAY, "CALLS_PER_DAY"),
    callsPerLink: readCap(env.CALLS_PER_LINK, "CALLS_PER_LINK"),
    linksPerAddress: readCap(env.LINKS_PER_ADDRESS, "LINKS_PER_ADDRESS"),
    linksPerDevice: readCap(env.LINKS_PER_DEVICE, "LINKS_PER_DEVICE"),
    waitMsPerDay: readCap(env.WAIT_SECONDS_PER_DAY, "WAIT_SECONDS_PER_DAY") * MS,
    registrationsPerDay: readCap(env.REGISTRATIONS_PER_DAY, "REGISTRATIONS_PER_DAY"),
    wrongCodesPerDay: readCap(env.WRONG_CODES_PER_DAY, "WRONG_CODES_PER_DAY"),
    inboxPerDay: readCap(env.INBOX_PER_DAY, "INBOX_PER_DAY"),
    inboxPerDevice: readCap(env.INBOX_PER_DEVICE, "INBOX_PER_DEVICE"),
    // Because a guesser must be slowed down also by a Worker of the version before, which has no such variable.
    codeTries: (env.CODE_TRIES ?? "").trim() === "" ? CODE_TRIES : readCap(env.CODE_TRIES, "CODE_TRIES"),
    hasRateLimits: readSwitch(env.RATE_LIMITS, "RATE_LIMITS"),
  };
}

/**
 * Reads how long a call waits for the app's answer: `CALL_TIMEOUT_MS`, a whole number of ms from 1; left out or
 * anything else = the link's 30 s (never "off": a call that waits for ever holds its Durable Object awake).
 * @param text - the variable's value
 */
export function readCallTimeout(text: string | undefined): number {
  const ms = Number((text ?? "").trim());
  return Number.isInteger(ms) && ms >= 1 && (text ?? "").trim() !== "" ? Math.min(ms, CALL_TIMEOUT_MS) : CALL_TIMEOUT_MS;
}
