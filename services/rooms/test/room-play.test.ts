// A question in the real `Room` (docs/online/ARCHITECTURE.md §4 "Three answer states", "Limits"; §6 steps 4–6): the
// host coming back mid-question hears who answered and, after the lock, the frozen set; a late answer is refused; a
// flooding phone and bad frames close their socket; the largest answer fits a socket's attachment with room to spare.
import { PHONE_FRAME_MAX_BYTES, type PhoneUp, PHONE_FRAMES_PER_WINDOW, answerFault, utf8Length, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { attachedOf } from "../src/sockets.ts";
import { hostIn, joinTeam, openRoom, question, roomStub, useClock } from "./room-flow.ts";
import { Client } from "./socket.ts";
import { resetGate } from "./support.ts";

/** An answer as a phone sends it (online-core re-exports the protocol, not the quiz core's `Given`). */
type Given = NonNullable<Extract<PhoneUp, { t: "answer" }>["given"]>;

const Q1 = question(1);
const open = (text: string): Given => ({ type: "open", text });

/** The largest `list` answer a four-answer question accepts: four fields of 300 three-byte characters, cut to fit a frame. */
function largestAnswer(): Given {
  const items = Array.from({ length: 4 }, () => "€".repeat(300));
  const list = question(1, "list");
  for (;;) {
    const given: Given = { type: "list", items };
    if (answerFault(list, given) === null) return given;
    items[3] = (items[3] ?? "").slice(1);
  }
}

beforeEach(resetGate);

describe("a question", () => {
  it("the host coming back mid-question hears who answered, and after the lock the frozen set", async () => {
    useClock();
    const opened = await openRoom();
    const first = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    const tigers = await joinTeam(opened.pin, "Tigers", "cactus-cool");
    first.send({ t: "show", show: { at: "question", q: Q1, clock: { run: true, leftMs: 30_000 } } });
    await lions.phone.nextOf("picture");
    lions.phone.send({ t: "answer", q: Q1.id, n: 1, given: open("Paris") });
    expect(await lions.phone.nextOf("saved")).toEqual({ t: "saved", q: Q1.id, n: 1 });
    first.host.close();

    const again = await hostIn(opened, 1);
    expect(again.host.got[0]).toMatchObject({ t: "room", picture: { state: "open", hostN: 1, open: { q: Q1.id, answered: [lions.seat] } } });
    tigers.phone.send({ t: "answer", q: Q1.id, n: 1, given: open("Lyon") });
    expect(await again.host.nextOf("answered")).toEqual({ t: "answered", q: Q1.id, seat: tigers.seat });
    again.send({ t: "lock", q: Q1.id });
    const frozen = { [lions.seat]: open("Paris"), [tigers.seat]: open("Lyon") };
    expect(await again.host.nextOf("answers")).toEqual({ t: "answers", q: Q1.id, by: frozen });
    again.host.close();

    const third = await hostIn(opened, 2);
    expect(third.host.got[0]).toMatchObject({ t: "room", picture: { state: "locked", frozen: { q: Q1.id, by: frozen } } });
  });

  it("an answer after the room's deadline, or after the lock, is refused late", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const { send } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    send({ t: "show", show: { at: "question", q: Q1, clock: { run: true, leftMs: 10_000 } } });
    await lions.phone.nextOf("picture");
    clock.now += 10_001;
    lions.phone.send({ t: "answer", q: Q1.id, n: 1, given: open("Paris") });
    expect(await lions.phone.nextOf("refused")).toEqual({ t: "refused", q: Q1.id, n: 1, why: "late" });
    send({ t: "lock", q: Q1.id });
    await lions.phone.nextOf("picture");
    lions.phone.send({ t: "answer", q: Q1.id, n: 2, given: open("Paris") });
    expect(await lions.phone.nextOf("refused")).toEqual({ t: "refused", q: Q1.id, n: 2, why: "late" });
  });

  it("the largest answer is saved, and its socket's attachment stays far under 16,384 bytes", async () => {
    useClock();
    const opened = await openRoom();
    const { send } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    const list = question(1, "list");
    send({ t: "show", show: { at: "question", q: list, clock: null } });
    await lions.phone.nextOf("picture");
    const given = largestAnswer();
    const frame = wrapFrame({ t: "answer", q: list.id, n: 1, given });
    expect(utf8Length(frame)).toBeGreaterThan(PHONE_FRAME_MAX_BYTES - 400);
    lions.phone.sendRaw(frame);
    expect(await lions.phone.nextOf("saved")).toEqual({ t: "saved", q: list.id, n: 1 });
    const sizes = await runInDurableObject(roomStub(opened.pin), (_room, state) =>
      state.getWebSockets().map((ws) => utf8Length(JSON.stringify(attachedOf(ws)))),
    );
    // JSON is a stand-in for the runtime's structured clone, which keeps this text as two bytes a character (V8):
    // 1,200 characters, so the clone is near 2,400 bytes plus the rest — the bound below holds for both.
    expect(Math.max(...sizes)).toBeGreaterThan(3_000);
    expect(Math.max(...sizes)).toBeLessThan(8_192);
  });
});

describe("limits on a socket", () => {
  it(`a phone sending more than ${String(PHONE_FRAMES_PER_WINDOW)} frames in 10 s is closed (1008 rate)`, async () => {
    useClock();
    const opened = await openRoom();
    const phone = await Client.open(opened.pin, "phone");
    for (let frame = 0; frame <= PHONE_FRAMES_PER_WINDOW; frame += 1) phone.send({ t: "look" });
    expect(await phone.whenClosed()).toEqual({ code: 1008, reason: "rate" });
    expect(phone.got.filter((message) => message?.t === "lobby")).toHaveLength(PHONE_FRAMES_PER_WINDOW);
  });

  it("the window starts again after 10 s: the same pace a minute long is not closed", async () => {
    const clock = useClock();
    const opened = await openRoom();
    const phone = await Client.open(opened.pin, "phone");
    for (let window = 0; window < 6; window += 1) {
      for (let frame = 0; frame < PHONE_FRAMES_PER_WINDOW; frame += 1) phone.send({ t: "look" });
      await phone.next((message) => message.t === "lobby" && phone.got.length >= (window + 1) * PHONE_FRAMES_PER_WINDOW);
      clock.now += 10_000;
    }
    expect(phone.closed).toBeNull();
  });

  it.each([
    ["binary", (): ArrayBuffer => new Uint8Array([123, 125]).buffer],
    ["oversized", (): string => wrapFrame({ t: "join", name: "x".repeat(PHONE_FRAME_MAX_BYTES), hero: "banana-nerd" })],
    ["not ours", (): string => JSON.stringify({ t: "look" })],
  ])("five %s frames in a row close the socket (1008 bad); four do not", async (_kind, frameOf) => {
    useClock();
    const opened = await openRoom();
    const patient = await Client.open(opened.pin, "phone");
    for (let frame = 0; frame < 4; frame += 1) patient.sendRaw(frameOf());
    patient.send({ t: "look" });
    expect(await patient.nextOf("lobby")).toMatchObject({ t: "lobby" });
    const flooding = await Client.open(opened.pin, "phone");
    for (let frame = 0; frame < 5; frame += 1) flooding.sendRaw(frameOf());
    expect(await flooding.whenClosed()).toEqual({ code: 1008, reason: "bad" });
    expect(flooding.got).toEqual([]);
  });
});
