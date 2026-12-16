// The socket under "Play online" when its page comes back (a phone unlocked, the page out of the back/forward cache, the
// network back): `wake` opens a lost socket at once with the backoff started over, pings an open one and opens it again
// when the ping is not answered within WAKE_WAIT_MS, and gives a socket still opening the same time.
import { HOST_FRAME_MAX_BYTES, KEEPALIVE_PING, KEEPALIVE_PONG, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Link, reconnectDelay, socketTransport } from "../src/link/index.ts";
import { WAKE_WAIT_MS } from "../src/link/transport.ts";
import { socketFactory } from "./fake-socket.ts";

const URL = "ws://rooms.test/rooms/123456/socket";

/** A transport on fake sockets, with the links it told and the times a socket opened. */
function harness() {
  const factory = socketFactory();
  const links: Link[] = [];
  let opens = 0;
  const transport = socketTransport(URL, {
    onOpen: () => { opens += 1; },
    onMessage: () => undefined,
    onLink: (link) => { links.push(link); },
  }, { direction: "hostDown", maxBytes: HOST_FRAME_MAX_BYTES, createSocket: factory.create, random: () => 0 });
  return { factory, links, transport, opens: () => opens };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("Transport.wake", () => {
  it("opens a lost socket at once, and starts the backoff over", () => {
    const { factory, transport, links } = harness();
    factory.last().drop();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      vi.advanceTimersByTime(reconnectDelay(attempt, 0));
      factory.last().drop();
    }
    // Six sockets made: the next try waits for the sixth delay (several seconds) — the page is back now.
    expect(factory.sockets).toHaveLength(6);
    transport.wake();
    expect(factory.sockets).toHaveLength(7);
    factory.last().open();
    expect(links).toEqual(["away", "on"]);
    factory.last().drop();
    vi.advanceTimersByTime(reconnectDelay(0, 0));
    expect(factory.sockets).toHaveLength(8);
    // The delay that was waiting is gone: no extra socket when it would have run out.
    vi.advanceTimersByTime(reconnectDelay(5, 0));
    expect(factory.sockets).toHaveLength(8);
  });

  it("pings an open socket and keeps it when anything answers", () => {
    const { factory, transport, links } = harness();
    factory.last().open();
    transport.wake();
    expect(factory.last().sent).toEqual([KEEPALIVE_PING]);
    factory.last().hear(KEEPALIVE_PONG);
    vi.advanceTimersByTime(WAKE_WAIT_MS * 2);
    expect([factory.sockets.length, links]).toEqual([1, ["on"]]);
    transport.wake();
    factory.last().hear(wrapFrame({ t: "ack", n: 1 }));
    vi.advanceTimersByTime(WAKE_WAIT_MS * 2);
    expect(factory.sockets).toHaveLength(1);
  });

  it("drops an open socket that died quietly and opens a new one, after WAKE_WAIT_MS — not after the keep-alive", () => {
    const { factory, transport, links, opens } = harness();
    factory.last().open();
    const dead = factory.last();
    transport.wake();
    vi.advanceTimersByTime(WAKE_WAIT_MS - 1);
    expect(factory.sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(dead.closedWith).toBe(1000);
    expect(factory.sockets).toHaveLength(2);
    expect(links).toEqual(["on", "away"]);
    // The dead socket's late `close` starts no second try.
    dead.drop();
    expect(factory.sockets).toHaveLength(2);
    factory.last().open();
    expect([links, opens()]).toEqual([["on", "away", "on"], 2]);
  });

  it("gives a socket still opening WAKE_WAIT_MS to open, else opens another", () => {
    const { factory, transport } = harness();
    transport.wake();
    expect(factory.last().sent).toEqual([]);
    vi.advanceTimersByTime(WAKE_WAIT_MS);
    expect(factory.sockets).toHaveLength(2);
    transport.wake();
    factory.last().open();
    vi.advanceTimersByTime(WAKE_WAIT_MS * 2);
    expect(factory.sockets).toHaveLength(2);
  });

  it("does nothing once the transport is closed", () => {
    const { factory, transport } = harness();
    transport.close();
    transport.wake();
    vi.advanceTimersByTime(WAKE_WAIT_MS * 2);
    expect(factory.sockets).toHaveLength(1);
  });
});
