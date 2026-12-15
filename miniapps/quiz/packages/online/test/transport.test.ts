// The socket under "Play online": frames in and out, junk dropped, the keep-alive, reconnects with backoff after any
// close without a `bye` (a reset room closes with 1006), and the two ways it stops.
import { HOST_FRAME_MAX_BYTES, type HostDown, KEEPALIVE_EVERY_MS, KEEPALIVE_PING, KEEPALIVE_PONG, KEEPALIVE_WAIT_MS, type Received, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Link, RECONNECT_BASE_MS, RECONNECT_CAP_MS, reconnectDelay, socketTransport } from "../src/link/index.ts";
import { socketFactory } from "./fake-socket.ts";

const URL = "ws://rooms.test/rooms/123456/socket";

/** A transport on fake sockets, with what it told its owner. */
function harness(random = 0) {
  const factory = socketFactory();
  const heard: Received<HostDown>[] = [];
  const links: Link[] = [];
  let opens = 0;
  const transport = socketTransport(URL, {
    onOpen: () => { opens += 1; },
    onMessage: (received) => { heard.push(received); },
    onLink: (link) => { links.push(link); },
  }, { direction: "hostDown", maxBytes: HOST_FRAME_MAX_BYTES, createSocket: factory.create, random: () => random });
  return { factory, heard, links, transport, opens: () => opens };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("reconnectDelay", () => {
  it("doubles from the base, keeps a random half and never passes the cap", () => {
    expect(reconnectDelay(0, 0)).toBe(RECONNECT_BASE_MS / 2);
    expect(reconnectDelay(0, 0.999_999)).toBe(RECONNECT_BASE_MS);
    expect(reconnectDelay(3, 0)).toBe(RECONNECT_BASE_MS * 4);
    for (const attempt of [10, 40, 1000]) {
      expect(reconnectDelay(attempt, 0.999_999)).toBe(RECONNECT_CAP_MS);
      expect(reconnectDelay(attempt, 0)).toBe(RECONNECT_CAP_MS / 2);
    }
  });
});

describe("socketTransport", () => {
  it("opens, tells `on` once, and sends frames in their envelope", () => {
    const { factory, links, transport, opens } = harness();
    expect(transport.send({ t: "close", n: 1 })).toBe(false);
    factory.last().open();
    expect(factory.last().url).toBe(URL);
    expect([links, opens()]).toEqual([["on"], 1]);
    expect(transport.send({ t: "lock", q: "q1", n: 1 }, 1)).toBe(true);
    expect(readFrame(factory.last().sent[0] ?? "", "hostUp", HOST_FRAME_MAX_BYTES)?.message).toEqual({ t: "lock", q: "q1", n: 1 });
  });

  it("hands on the frames of its direction and drops the rest", () => {
    const { factory, heard } = harness();
    factory.last().open();
    const socket = factory.last();
    socket.hear(wrapFrame({ t: "ack", n: 3 }));
    socket.hear("not a frame");
    socket.hear(wrapFrame({ t: "join", name: "Owls", hero: "owl" }));
    socket.hear(new ArrayBuffer(4));
    socket.hear(wrapFrame({ t: "answered", q: "q".repeat(HOST_FRAME_MAX_BYTES), seat: 1 }));
    expect(heard.map((received) => received.message)).toEqual([{ t: "ack", n: 3 }]);
  });

  it("pings while open, never reads ping or pong as a frame, and stays when the pong comes", () => {
    const { factory, heard, links } = harness();
    factory.last().open();
    vi.advanceTimersByTime(KEEPALIVE_EVERY_MS);
    expect(factory.last().sent).toEqual([KEEPALIVE_PING]);
    factory.last().hear(KEEPALIVE_PONG);
    factory.last().hear(KEEPALIVE_PING);
    vi.advanceTimersByTime(KEEPALIVE_WAIT_MS);
    expect([heard, links, factory.sockets.length]).toEqual([[], ["on"], 1]);
    vi.advanceTimersByTime(KEEPALIVE_EVERY_MS - KEEPALIVE_WAIT_MS);
    expect(factory.last().sent).toEqual([KEEPALIVE_PING, KEEPALIVE_PING]);
  });

  it("takes any frame for an answer to the ping", () => {
    const { factory, links } = harness();
    factory.last().open();
    vi.advanceTimersByTime(KEEPALIVE_EVERY_MS);
    factory.last().hear(wrapFrame({ t: "ack", n: 1 }));
    vi.advanceTimersByTime(KEEPALIVE_WAIT_MS);
    expect(links).toEqual(["on"]);
  });

  it("drops a socket silent after a ping: away, closed, and opened again after the backoff", () => {
    const { factory, links } = harness();
    factory.last().open();
    const silent = factory.last();
    vi.advanceTimersByTime(KEEPALIVE_EVERY_MS + KEEPALIVE_WAIT_MS);
    expect(links).toEqual(["on", "away"]);
    expect(silent.closedWith).toBe(1000);
    silent.drop(1000); // its late close starts no second try
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    expect(factory.sockets.length).toBe(2);
    factory.last().open();
    expect(links).toEqual(["on", "away", "on"]);
  });

  it("reconnects with a growing backoff after closes without a bye (1006), and starts over once open", () => {
    const { factory, links } = harness();
    factory.last().open();
    factory.last().drop(1006);
    expect(links).toEqual(["on", "away"]);
    vi.advanceTimersByTime(reconnectDelay(0, 0) - 1);
    expect(factory.sockets.length).toBe(1);
    vi.advanceTimersByTime(1);
    factory.last().drop(1006);
    vi.advanceTimersByTime(reconnectDelay(1, 0) - 1);
    expect(factory.sockets.length).toBe(2);
    vi.advanceTimersByTime(1);
    expect(factory.sockets.length).toBe(3);
    factory.last().open();
    factory.last().drop(1006);
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    expect(factory.sockets.length).toBe(4);
    expect(links).toEqual(["on", "away", "on", "away"]);
  });

  it("tries again when the socket cannot even be made", () => {
    let fails = 1;
    const factory = socketFactory();
    const links: Link[] = [];
    socketTransport(URL, { onOpen: () => undefined, onMessage: () => undefined, onLink: (link) => { links.push(link); } }, {
      direction: "hostDown", maxBytes: HOST_FRAME_MAX_BYTES, random: () => 0,
      createSocket: (url) => {
        if (fails-- > 0) throw new Error("refused");
        return factory.create(url);
      },
    });
    expect(links).toEqual(["away"]);
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    factory.last().open();
    expect(links).toEqual(["away", "on"]);
  });

  it("stops for good on a bye, after handing it on", () => {
    const { factory, heard, links } = harness();
    factory.last().open();
    factory.last().hear(wrapFrame({ t: "bye", why: "replaced" }));
    expect(heard.map((received) => received.message)).toEqual([{ t: "bye", why: "replaced" }]);
    expect(factory.last().closedWith).toBe(1000);
    factory.last().drop(1000);
    vi.advanceTimersByTime(RECONNECT_CAP_MS * 4);
    expect([factory.sockets.length, links]).toEqual([1, ["on"]]);
  });

  it("stops for good when closed by its owner, also while waiting to reconnect", () => {
    const { factory, transport, links } = harness();
    factory.last().open();
    factory.last().drop();
    transport.close();
    vi.advanceTimersByTime(RECONNECT_CAP_MS * 4);
    expect([factory.sockets.length, links]).toEqual([1, ["on", "away"]]);
    expect(transport.send({ t: "close", n: 1 })).toBe(false);
  });
});
