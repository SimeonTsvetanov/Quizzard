// The keep-alive between a client and the room (ON-05a; the Worker answers through `setWebSocketAutoResponse`): two
// plain texts both ends must spell the same, and timings that notice a dead socket well before a question's time is up.
import { describe, expect, it } from "vitest";
import { KEEPALIVE_EVERY_MS, KEEPALIVE_PING, KEEPALIVE_PONG, KEEPALIVE_WAIT_MS, ONLINE_MARK } from "../src/index.ts";

describe("the keep-alive", () => {
  it("is the texts ping and pong, which are not frames", () => {
    expect([KEEPALIVE_PING, KEEPALIVE_PONG]).toEqual(["ping", "pong"]);
    expect(KEEPALIVE_PING).not.toContain(ONLINE_MARK);
    expect(() => JSON.parse(KEEPALIVE_PONG) as unknown).toThrow();
  });

  it("pings every 25 s and gives up 10 s after a ping without an answer", () => {
    expect([KEEPALIVE_EVERY_MS, KEEPALIVE_WAIT_MS]).toEqual([25_000, 10_000]);
    expect(KEEPALIVE_WAIT_MS).toBeLessThan(KEEPALIVE_EVERY_MS);
  });
});
