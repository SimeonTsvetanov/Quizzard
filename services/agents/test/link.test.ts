// The app's socket (SPEC §4a): `hello` with the device key, `welcome`, an older app replaced, `bye`, and everything the
// relay refuses before or after the upgrade.
import { APP_FRAMES_PER_WINDOW, BAD_FRAMES_TO_CLOSE, CLOSE, KEEPALIVE, LINK_MARK, PROTOCOL, WAITING_SOCKETS_MAX } from "@simeonts/quizzard-quiz-agent-link";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";
import { App, LOCAL_SITE, STRANGER, appTools, newKey, resetDay, send, setDay, useClock } from "./support.ts";

beforeEach(resetDay);

describe("opening the link", () => {
  it("takes a hello with the device's key and says welcome", async () => {
    const app = await App.open(newKey());
    expect(app.got).toEqual([{ t: "welcome" }]);
    expect(app.closed).toBeNull();
  });

  it("takes the second origin of the list", async () => {
    const key = newKey();
    const app = await App.socket(await hashSecret(key), { origin: LOCAL_SITE });
    app.send({ t: "hello", key, tools: [] });
    expect(await app.nextOf("welcome")).toEqual({ t: "welcome" });
  });

  it("closes a hello whose key is not the device's", async () => {
    const app = await App.socket(await hashSecret(newKey()));
    app.send({ t: "hello", key: newKey(), tools: appTools() });
    expect(await app.untilClosed()).toEqual({ code: CLOSE.badFrames, reason: "key" });
    expect(app.got).toEqual([]);
  });

  it("replaces the older app of the same device and tells it why", async () => {
    const key = newKey();
    const first = await App.open(key);
    const second = await App.open(key);
    expect(await first.nextOf("bye")).toEqual({ t: "bye", why: "replaced" });
    expect(await first.untilClosed()).toEqual({ code: CLOSE.bye, reason: "replaced" });
    expect(second.closed).toBeNull();
  });

  it("closes on the app's bye", async () => {
    const app = await App.open(newKey());
    app.send({ t: "bye" });
    expect((await app.untilClosed()).code).toBe(1000);
  });

  it("answers the keep-alive without a frame", async () => {
    const app = await App.open(newKey());
    app.sendRaw(KEEPALIVE.ping);
    app.send({ t: "bye" });
    await app.untilClosed();
    // The pong is not a frame of the link: the reader gives null for it.
    expect(app.got).toEqual([{ t: "welcome" }, { t: "links", links: [] }, null]);
  });
});

describe("what the socket refuses", () => {
  it("a version it does not read: bye version", async () => {
    const key = newKey();
    const app = await App.socket(await hashSecret(key));
    app.send({ t: "hello", key, tools: [] }, PROTOCOL + 1);
    expect(await app.nextOf("bye")).toEqual({ t: "bye", why: "version" });
    expect((await app.untilClosed()).code).toBe(CLOSE.bye);
  });

  it("frames that are not frames, after a few", async () => {
    const app = await App.open(newKey());
    for (let n = 0; n < BAD_FRAMES_TO_CLOSE; n += 1) app.sendRaw(JSON.stringify({ mark: LINK_MARK, v: PROTOCOL, m: { t: "result", id: "a", ok: true, text: "x", extra: 1 } }));
    expect(await app.untilClosed()).toEqual({ code: CLOSE.badFrames, reason: "frames" });
  });

  it("a second hello on a linked socket is a bad frame, not a new link", async () => {
    const key = newKey();
    const app = await App.open(key);
    app.send({ t: "hello", key, tools: [] });
    app.send({ t: "bye" });
    await app.untilClosed();
    expect(app.got.filter((frame) => frame?.t === "welcome")).toHaveLength(1);
  });

  it("two hellos sent at once on one socket make one link", async () => {
    const key = newKey();
    const app = await App.socket(await hashSecret(key));
    app.send({ t: "hello", key, tools: [] });
    app.send({ t: "hello", key, tools: [] });
    await app.nextOf("welcome");
    app.send({ t: "bye" });
    await app.untilClosed();
    expect(app.got.filter((frame) => frame?.t === "welcome")).toHaveLength(1);
    expect((await env.DESK.getByName(DESK_NAME).counts(Date.now())).links).toBe(1);
  });

  it("a flood of frames", async () => {
    const app = await App.open(newKey());
    // Frames that are good in themselves (an answer about a sign-in this device does not keep): nobody asked for them.
    for (let n = 0; n < APP_FRAMES_PER_WINDOW + 1; n += 1) app.send({ t: "allow", link: `none-none-none-${String(n).padStart(3, "0")}` });
    expect(await app.untilClosed()).toEqual({ code: CLOSE.flooding, reason: "rate" });
  });

  it("more sockets waiting for a hello than a few: the oldest goes", async () => {
    const device = await hashSecret(newKey());
    const waiting: App[] = [];
    const clock = useClock();
    for (let n = 0; n < WAITING_SOCKETS_MAX + 1; n += 1) {
      waiting.push(await App.socket(device));
      clock.now += 1;
    }
    expect((await waiting[0]?.untilClosed())?.reason).toBe("waiting");
    expect(waiting.at(-1)?.closed).toBeNull();
  });
});

describe("what the Worker refuses before the socket", () => {
  it("a page that is not in the list, or no origin", async () => {
    const device = await hashSecret(newKey());
    for (const origin of [STRANGER, null]) {
      const response = await send("GET", `/link?device=${device}`, { origin }, { headers: { Upgrade: "websocket" } });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "origin" });
      expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  it("a device that is not a hash, and a request that is no upgrade", async () => {
    expect((await send("GET", "/link?device=short", {}, { headers: { Upgrade: "websocket" } })).status).toBe(400);
    expect((await send("GET", `/link?device=${newKey()}`, {}, { headers: { Upgrade: "websocket" } })).status).toBe(400);
    expect((await send("GET", `/link?device=${await hashSecret(newKey())}`)).status).toBe(426);
    expect((await send("PUT", "/link")).status).toBe(405);
  });

  it("answers a preflight for a listed page only", async () => {
    const allowed = await send("OPTIONS", "/link/code");
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://quizmage.com");
    expect((await send("OPTIONS", "/link/code", { origin: STRANGER })).status).toBe(403);
  });
});

describe("the day's links (LINKS_PER_DAY 6 in tests)", () => {
  it("the seventh link of the day is told bye budget; the next day starts again", async () => {
    await setDay({ links: 5 });
    const sixth = await App.open(newKey());
    expect(sixth.closed).toBeNull();
    const key = newKey();
    const seventh = await App.socket(await hashSecret(key));
    seventh.send({ t: "hello", key, tools: [] });
    expect(await seventh.nextOf("bye")).toEqual({ t: "bye", why: "budget" });
    expect((await seventh.untilClosed()).reason).toBe("budget");
    await resetDay();
    expect((await App.open(newKey())).closed).toBeNull();
  });

  it("no link when the day's rows are used up", async () => {
    await setDay({ rows: 400 });
    const key = newKey();
    const app = await App.socket(await hashSecret(key));
    app.send({ t: "hello", key, tools: [] });
    expect(await app.nextOf("bye")).toEqual({ t: "bye", why: "budget" });
  });
});
