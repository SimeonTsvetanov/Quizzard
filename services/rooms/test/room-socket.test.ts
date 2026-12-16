// The `Room` over real sockets in workerd (docs/online/ARCHITECTURE.md §4, §6 steps 1–2): the host with its key gets the
// room's picture, a wrong key is closed; phones look, join with a token, come back with it after a dropped socket, and
// a second socket with the same token replaces the first. Keep-alives are answered without the room.
import { beforeEach, describe, expect, it } from "vitest";
import { KEEPALIVE } from "../src/sockets.ts";
import { comeBack, hostIn, joinTeam, openRoom } from "./room-flow.ts";
import { Client } from "./socket.ts";
import { resetGate } from "./support.ts";

beforeEach(resetGate);

describe("the host", () => {
  it("with the room's key gets the whole picture: the lobby, no seats", async () => {
    const opened = await openRoom();
    const host = await Client.open(opened.pin, "host");
    host.send({ t: "host", key: opened.key });
    const room = await host.nextOf("room");
    expect(room.picture).toMatchObject({ v: 1, state: "lobby", hostN: 0, seats: [] });
  });

  it("with a wrong key hears `bye expired` and is closed (1008): a saved game whose PIN is another room's stops", async () => {
    const opened = await openRoom();
    const host = await Client.open(opened.pin, "host");
    host.send({ t: "host", key: "A".repeat(22) });
    expect(await host.whenClosed()).toEqual({ code: 1008, reason: "key" });
    expect(host.got).toEqual([{ t: "bye", why: "expired" }]);
  });

  it("a second host socket with the key replaces the first (bye replaced)", async () => {
    const opened = await openRoom();
    const first = await hostIn(opened);
    await hostIn(opened);
    expect(await first.host.nextOf("bye")).toEqual({ t: "bye", why: "replaced" });
    expect((await first.host.whenClosed()).code).toBe(1000);
  });
});

describe("phones", () => {
  it("look → the lobby with the room's language and no heroes taken", async () => {
    const opened = await openRoom();
    const phone = await Client.open(opened.pin, "phone");
    phone.send({ t: "look" });
    expect(await phone.nextOf("lobby")).toEqual({ t: "lobby", lang: "en", taken: [], state: "lobby" });
  });

  it("look at a PIN without a room → bye none, closed", async () => {
    const phone = await Client.open("909090", "phone");
    phone.send({ t: "look" });
    expect(await phone.nextOf("bye")).toEqual({ t: "bye", why: "none" });
    await phone.whenClosed();
  });

  it("join → joined with a seat and a token; the host is told the seat is in", async () => {
    const opened = await openRoom();
    const { host } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    expect(lions.seat).toBe(1);
    expect(lions.token).toMatch(/^[\w-]{22}$/);
    expect(await host.nextOf("seat")).toEqual({ t: "seat", seat: 1, name: "Lions", hero: "banana-nerd", state: "in" });
    const tigers = await joinTeam(opened.pin, "Tigers", "cactus-cool");
    expect(tigers.seat).toBe(2);
    expect(tigers.token).not.toBe(lions.token);
  });

  it("back with the token after a dropped socket → the whole picture; the host hears away, then in", async () => {
    const opened = await openRoom();
    const { host, send } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    expect(await host.nextOf("seat")).toMatchObject({ seat: 1, state: "in" });
    send({ t: "show", show: { at: "wait" } });
    await host.nextOf("ack");
    lions.phone.close();
    expect(await host.nextOf("seat")).toMatchObject({ seat: 1, state: "away" });
    const back = await comeBack(opened.pin, lions);
    expect(back.phone.got.at(-1)).toMatchObject({ t: "picture", picture: { state: "idle", name: "Lions", hero: "banana-nerd", show: { at: "wait" } } });
    expect(await host.nextOf("seat")).toMatchObject({ seat: 1, state: "in" });
  });

  it("a second socket with the same token replaces the first (bye replaced)", async () => {
    const opened = await openRoom();
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    await comeBack(opened.pin, lions);
    expect(await lions.phone.nextOf("bye")).toEqual({ t: "bye", why: "replaced" });
    expect((await lions.phone.whenClosed()).code).toBe(1000);
  });

  it("a replacing socket is told to the host as seat in, so the host can send its result again", async () => {
    const opened = await openRoom();
    const { host } = await hostIn(opened);
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    expect(await host.nextOf("seat")).toMatchObject({ seat: 1, state: "in" });
    await comeBack(opened.pin, lions);
    expect(await host.nextOf("seat")).toMatchObject({ seat: 1, state: "in" });
  });

  it("back with a wrong token → bye none", async () => {
    const opened = await openRoom();
    const lions = await joinTeam(opened.pin, "Lions", "banana-nerd");
    const stranger = await Client.open(opened.pin, "phone");
    stranger.send({ t: "back", seat: lions.seat, token: "B".repeat(22), n: 0 });
    expect(await stranger.nextOf("bye")).toEqual({ t: "bye", why: "none" });
  });
});

describe("keep-alive", () => {
  it(`"${KEEPALIVE.ping}" is answered "${KEEPALIVE.pong}" by the runtime, and is not a frame the room counts`, async () => {
    const opened = await openRoom();
    const phone = await Client.open(opened.pin, "phone");
    for (let ping = 0; ping < 10; ping += 1) phone.sendRaw(KEEPALIVE.ping);
    expect(await phone.nextRaw()).toBe(KEEPALIVE.pong);
    phone.send({ t: "look" });
    expect(await phone.nextOf("lobby")).toMatchObject({ t: "lobby" });
    expect(phone.closed).toBeNull();
  });
});
