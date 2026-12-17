// Every limit of the room server that follows the Cloudflare plan, read in ONE place from the Worker's variables
// (wrangler.jsonc `vars`; README "Changing or removing a limit"). Each is a whole number from 0 up, or "off" for no
// limit — so a paid plan changes or removes one by editing one line of wrangler.jsonc, and no code. The rest of the
// Worker asks only this module: create.ts for the caps, worker.ts for the rate limits, alert.ts for the e-mail.
// The limits of one room (teams, names, rows) are the game's own and live in online-core `limits.ts`.

/** The value that switches a limit off. */
export const OFF = "off";

/** A limit as the code counts with it: a whole number from 0 up, or `Infinity` for none (no count ever reaches it). */
export type Cap = number;

/** The limits on new rooms. */
export interface Caps {
  /** New rooms a UTC day, all openers together (`ROOMS_PER_DAY`). */
  readonly perDay: Cap;
  /** New rooms one address may open a UTC day (`ROOMS_PER_ADDRESS`). */
  readonly perAddress: Cap;
  /** The owner gets an e-mail at this many rooms of a day, and at the day's last one (`ROOMS_ALERT_AT`). */
  readonly alertAt: Cap;
  /** Whether the per-minute rate limits of new rooms and joins are asked (`RATE_LIMITS`: "on" or "off"). */
  readonly hasRateLimits: boolean;
}

/** The variables the limits are read from; one left out counts as "off" (a Worker of the version before, mid-deploy). */
export interface CapsEnv {
  readonly ROOMS_PER_DAY?: string;
  readonly ROOMS_PER_ADDRESS?: string;
  readonly ROOMS_ALERT_AT?: string;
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
    perDay: readCap(env.ROOMS_PER_DAY, "ROOMS_PER_DAY"),
    perAddress: readCap(env.ROOMS_PER_ADDRESS, "ROOMS_PER_ADDRESS"),
    alertAt: readCap(env.ROOMS_ALERT_AT, "ROOMS_ALERT_AT"),
    hasRateLimits: readSwitch(env.RATE_LIMITS, "RATE_LIMITS"),
  };
}
