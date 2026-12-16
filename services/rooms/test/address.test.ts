// The rate-limit key of a connecting address (src/address.ts): IPv4 as it is, IPv6 by its /64, mapped IPv4 as IPv4,
// zone ids and short forms read, anything else one shared key — and the Worker's limits keyed that way.
import { describe, expect, it } from "vitest";
import { SHARED_KEY, ipv6Hextets, rateKeyOf } from "../src/address.ts";
import { postRoom, withinOneMinute } from "./support.ts";

describe("rateKeyOf", () => {
  it("keeps an IPv4 address as it is", () => {
    expect(rateKeyOf("203.0.113.7")).toBe("203.0.113.7");
    expect(rateKeyOf("0.0.0.0")).toBe("0.0.0.0");
  });

  it("keys IPv6 by its /64, in any of its written forms", () => {
    const key = "2001:db8:aa:1::/64";
    expect(rateKeyOf("2001:db8:aa:1::1")).toBe(key);
    expect(rateKeyOf("2001:0DB8:00AA:0001:ffff:ffff:ffff:ffff")).toBe(key);
    expect(rateKeyOf("2001:db8:aa:1:0:0:0:0")).toBe(key);
    expect(rateKeyOf("2001:db8:aa:1::abcd%eth0")).toBe(key);
    expect(rateKeyOf("2001:db8:aa:1::1.2.3.4")).toBe(key);
    expect(rateKeyOf("2001:db8:aa:2::1")).not.toBe(key);
    expect(rateKeyOf("::1")).toBe("0:0:0:0::/64");
    expect(rateKeyOf("::")).toBe("0:0:0:0::/64");
    expect(rateKeyOf("fe80::1%25")).toBe("fe80:0:0:0::/64");
  });

  it("reads an IPv4-mapped IPv6 address as its IPv4 address", () => {
    expect(rateKeyOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(rateKeyOf("::FFFF:cb00:7107")).toBe("203.0.113.7");
    expect(rateKeyOf("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("gives everything it cannot read one shared key", () => {
    for (const bad of [null, "", "unknown", "256.1.1.1", "1.2.3", "1.2.3.4.5", "1::2::3", ":::", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7", "12345::", "g::1", "[::1]", "%eth0", "::1%", "1.2.3.4::", "::1.2.3.4.5"]) {
      expect(rateKeyOf(bad), String(bad)).toBe(SHARED_KEY);
    }
  });

  it("never throws, and every address in one /64 gets one key (random addresses)", () => {
    const bytes = crypto.getRandomValues(new Uint16Array(4_000));
    for (let index = 0; index < bytes.length; index += 8) {
      const hextets = [...bytes.slice(index, index + 8)].map((hextet) => hextet.toString(16));
      const prefix = hextets.slice(0, 4).join(":");
      expect(rateKeyOf(hextets.join(":"))).toBe(rateKeyOf(`${prefix}::1`));
      expect(ipv6Hextets(hextets.join(":"))).toHaveLength(8);
    }
    for (let index = 0; index < 500; index += 1) {
      const text = String.fromCharCode(...crypto.getRandomValues(new Uint8Array(1 + (index % 40))).map((byte) => 32 + (byte % 95)));
      expect(typeof rateKeyOf(text)).toBe("string");
    }
  });
});

describe("the Worker's CREATE limit", () => {
  it("counts every address of one /64 together", async () => {
    const statuses = await withinOneMinute(async () => {
      const prefix = `2001:db8:${Array.from(crypto.getRandomValues(new Uint16Array(2)), (hextet) => hextet.toString(16)).join(":")}`;
      const out: number[] = [];
      for (let host = 1; host <= 6; host += 1) out.push((await postRoom({ address: `${prefix}::${host.toString(16)}` })).status);
      return out;
    });
    expect(statuses.slice(0, 5).every((status) => status === 201 || status === 503)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
