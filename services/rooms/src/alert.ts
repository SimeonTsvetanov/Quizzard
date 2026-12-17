// The e-mail to the owner when the day's rooms run low (README "The e-mail to the owner"): at `ROOMS_ALERT_AT` rooms and
// at the day's last one. Cloudflare sends it free to a verified destination address of the account (Email Routing). The
// address is the Worker's secret `ALERT_TO`, never in this public repository; without it nothing is sent. A failure is
// only logged: a room never waits for a mail, nor fails with it.
import { type Caps, isCapped } from "./caps.ts";
import { log } from "./log.ts";

/** The sender: an address of the routing domain (a reply lands in the owner's own mailbox by its catch-all rule). */
const FROM = { email: "rooms@quizmage.com", name: "Quizmage" } as const;

/** What the alert needs of the Worker's environment; the secret is not in wrangler.jsonc, so its type is written here. */
export type AlertEnv = Pick<Env, "ALERT"> & { readonly ALERT_TO?: string };

/**
 * Tells whether the room just opened is one to write about: the `alertAt`-th of the day, or the day's last. A limit that
 * is off is never reached, so it writes nothing.
 * @param rooms - the day's rooms with it
 * @param caps - the Worker's limits (caps.ts)
 */
export function isAlertRoom(rooms: number, caps: Pick<Caps, "alertAt" | "perDay">): boolean {
  return rooms === caps.alertAt || rooms === caps.perDay;
}

/**
 * Writes to the owner how many rooms opened today: counts only, never a PIN, a name or an address of a visitor.
 * @param rooms - the day's rooms
 * @param caps - the Worker's limits
 * @param env - the Worker's environment
 */
export async function sendAlert(rooms: number, caps: Pick<Caps, "perDay">, env: AlertEnv): Promise<void> {
  const to = env.ALERT_TO;
  if (to === undefined || to === "") return;
  const isLast = rooms >= caps.perDay;
  const count = isCapped(caps.perDay) ? `${String(rooms)} от ${String(caps.perDay)}` : String(rooms);
  const text = isLast
    ? `Днес се отвориха ${count} стаи за „Играй онлайн“. До 00:00 UTC (02:00 зимно, 03:00 лятно българско време) нови стаи не се отварят; започнатите игри продължават.`
    : `Днес се отвориха ${count} стаи за „Играй онлайн“. Броячът започва отначало в 00:00 UTC (02:00 зимно, 03:00 лятно българско време).`;
  try {
    await env.ALERT.send({ from: FROM, to, subject: `Quizmage: ${count} стаи днес${isLast ? " (лимитът е стигнат)" : ""}`, text });
    log("alert-sent", { roomsToday: rooms });
  } catch {
    // Because a mail that did not go out must not touch the game; the log line says it.
    log("alert-failed", { roomsToday: rooms });
  }
}
