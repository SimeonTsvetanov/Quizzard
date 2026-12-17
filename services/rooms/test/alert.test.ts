// The e-mail to the owner (src/alert.ts): which rooms it is sent for, what it says, and that a room never depends on it.
import { describe, expect, it, vi } from "vitest";
import { type AlertEnv, isAlertRoom, sendAlert } from "../src/alert.ts";
import { readCaps } from "../src/caps.ts";

const TO = "owner@example.com";
/** The limits as wrangler.jsonc has them. */
const CAPS = readCaps({ ROOMS_PER_DAY: "90", ROOMS_ALERT_AT: "70" });

/** An environment whose binding only records what it is asked to send (or fails). */
function mailbox(to: string | undefined, fails = false): { env: AlertEnv; send: ReturnType<typeof vi.fn> } {
  const send = vi.fn(() => (fails ? Promise.reject(new Error("E_RECIPIENT_NOT_ALLOWED")) : Promise.resolve({ messageId: "m1" })));
  // because the binding's other shape (a raw EmailMessage) is never used here
  const ALERT = { send } as unknown as AlertEnv["ALERT"];
  return { env: { ALERT, ...(to === undefined ? {} : { ALERT_TO: to }) }, send };
}

/** The lines the Worker logs from now on. */
function logged(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: unknown) => { lines.push(String(line)); });
  return lines;
}

describe("the e-mail when rooms run low", () => {
  it("goes out at the 70th and the 90th room only", () => {
    expect([1, 69, 70, 71, 89, 90].filter((rooms) => isAlertRoom(rooms, CAPS))).toEqual([70, 90]);
  });

  it("a limit that is off sends nothing for it; the count then stands alone", async () => {
    expect([1, 70, 90, 5000].filter((rooms) => isAlertRoom(rooms, readCaps({ ROOMS_PER_DAY: "off", ROOMS_ALERT_AT: "off" })))).toEqual([]);
    const open = readCaps({ ROOMS_PER_DAY: "off", ROOMS_ALERT_AT: "70" });
    expect([1, 70, 90].filter((rooms) => isAlertRoom(rooms, open))).toEqual([70]);
    const { env, send } = mailbox(TO);
    logged();
    await sendAlert(70, open, env);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ subject: "Quizmage: 70 стаи днес" });
  });

  it("says the count, to the owner's address, and logs no address", async () => {
    const lines = logged();
    const { env, send } = mailbox(TO);
    await sendAlert(70, CAPS, env);
    await sendAlert(90, CAPS, env);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ to: TO, from: { email: "rooms@quizmage.com" }, subject: "Quizmage: 70 от 90 стаи днес" });
    expect(send.mock.calls[1]?.[0]).toMatchObject({ subject: "Quizmage: 90 от 90 стаи днес (лимитът е стигнат)" });
    expect(lines).toEqual(['{"event":"alert-sent","roomsToday":70}', '{"event":"alert-sent","roomsToday":90}']);
  });

  it("without the secret nothing is sent; a failure is only logged", async () => {
    const lines = logged();
    const none = mailbox(undefined);
    await sendAlert(70, CAPS, none.env);
    expect(none.send).not.toHaveBeenCalled();
    await expect(sendAlert(70, CAPS, mailbox(TO, true).env)).resolves.toBeUndefined();
    expect(lines).toEqual(['{"event":"alert-failed","roomsToday":70}']);
  });
});
