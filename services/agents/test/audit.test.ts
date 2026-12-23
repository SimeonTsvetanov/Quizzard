// The security review of 2026-12-23, its medium and low findings (the high ones: audit-high.test.ts). Each test here
// failed on the code as it was reviewed.
import { CODE_TRIES, CODE_TTL_MS, PROTOCOL } from "@simeonts/quizzard-quiz-agent-link";
import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DESK_NAME, type Desk, RELINK_FREE_MAX, RELINK_WINDOW_MS } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";
import { REGISTER_BODY_MAX_BYTES, TOKEN_BODY_MAX_BYTES } from "../src/oauth.ts";
import { App, BASE, CALLBACK, STRANGER, authorizePath, codeFor, freshAddress, linked, mcp, newKey, openPage, postPage, register, resetDay, send, setDay, typeCode, useClock } from "./support.ts";

beforeEach(resetDay);

const FORM = { "Content-Type": "application/x-www-form-urlencoded" };

describe("finding 7: only /mcp is the endpoint", () => {
  it("an address under /mcp/ is not a second way in: 404, with a good token too", async () => {
    const { token } = await linked();
    for (const path of ["/mcp/", "/mcp/x", "/mcp/anything/else"]) {
      const response = await send("POST", path, { origin: STRANGER }, { body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" } });
      expect(response.status).toBe(404);
    }
    // /mcp itself still refuses a stranger's page.
    expect((await mcp(token, "tools/list", {}, { Origin: STRANGER })).status).toBe(403);
  });
});

describe("finding 8: the token endpoint has a rate per address", () => {
  it("an address that asks for tokens without end is asked to wait", async () => {
    const address = freshAddress();
    const statuses: number[] = [];
    for (let n = 0; n < 64; n += 1) statuses.push((await send("POST", "/oauth/token", { origin: null, address }, { body: "grant_type=refresh_token&refresh_token=nothing&client_id=nobody", headers: FORM })).status);
    expect(statuses.slice(0, 60)).not.toContain(429);
    expect(statuses.at(-1)).toBe(429);
  });

  it("sooner when the client is named by a web address, which the relay would fetch each time", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response("gone", { status: 404 })));
    const address = freshAddress();
    const statuses: number[] = [];
    for (let n = 0; n < 24; n += 1) {
      const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: "nothing", client_id: `https://client${String(n)}.example/client.json` }).toString();
      statuses.push((await send("POST", "/oauth/token", { origin: null, address }, { body, headers: FORM })).status);
    }
    expect(statuses.slice(0, 20)).not.toContain(429);
    expect(statuses.slice(20)).toEqual([429, 429, 429, 429]);
    expect(fetched.mock.calls.length).toBeLessThanOrEqual(20);
  });

  it("a token request larger than any real one is refused before it is read by the sign-in library", async () => {
    const response = await send("POST", "/oauth/token", { origin: null }, { body: `grant_type=refresh_token&refresh_token=${"x".repeat(TOKEN_BODY_MAX_BYTES)}`, headers: FORM });
    expect(response.status).toBe(413);
    expect(REGISTER_BODY_MAX_BYTES).toBe(8192);
  });
});

describe("finding 9: links a day for one address and for one device", () => {
  it("the fifth socket of one address gets a goodbye instead of a link; another address goes on", async () => {
    const address = freshAddress();
    for (let n = 0; n < 4; n += 1) await App.open(newKey(), undefined, { address });
    const refused = await App.socket(await deviceOf(newKey()), { address });
    expect(await refused.nextOf("bye")).toEqual({ t: "bye", why: "budget" });
    expect((await refused.untilClosed()).reason).toBe("budget");
    const other = await App.open(newKey());
    expect(other.closed).toBeNull();
  });

  it("the fifth link of one device, from any address", async () => {
    const clock = useClock();
    const key = newKey();
    for (let n = 0; n < 4; n += 1) {
      await App.open(key);
      clock.now += RELINK_WINDOW_MS;
    }
    const fifth = await App.socket(await deviceOf(key));
    fifth.send({ t: "hello", key, tools: [] });
    expect(await fifth.nextOf("bye")).toEqual({ t: "bye", why: "budget" });
  });

  it("an app that reconnects within ten minutes is one link of the day, of its address and of its device", async () => {
    const clock = useClock();
    const address = freshAddress();
    const key = newKey();
    // More reconnects than the tests' day has links (6), than an address (4) and than a device (4).
    for (let n = 0; n < 9; n += 1) {
      const app = await App.open(key, undefined, { address });
      // The list of allowed sign-ins follows every welcome, so the app never shows an old one.
      expect(await app.nextOf("links")).toEqual({ t: "links", links: [] });
      clock.now += 30_000;
    }
    expect((await desk().counts(clock.now)).links).toBe(1);
    // Ten minutes after the counted one the next is counted again.
    clock.now += RELINK_WINDOW_MS;
    await App.open(key, undefined, { address });
    expect((await desk().counts(clock.now)).links).toBe(2);
  });

  it("but not without end: after twenty uncounted links the next one is counted", async () => {
    const clock = useClock();
    const key = newKey();
    for (let n = 0; n < RELINK_FREE_MAX + 2; n += 1) {
      (await App.open(key)).close();
      clock.now += 1000;
    }
    expect((await desk().counts(clock.now)).links).toBe(2);
  });
});

describe("Disconnect with a key whose app is gone (the app draws a new key and sends the old one later)", () => {
  it("ends the old key's sign-ins with no socket open, and again does no harm", async () => {
    const { key, app, token } = await linked();
    app.close();
    await app.untilClosed();
    const forget = (): Promise<Response> => send("POST", "/link/forget", {}, { body: JSON.stringify({ v: PROTOCOL, key }), headers: { "Content-Type": "application/json" } });
    expect((await forget()).status).toBe(200);
    expect((await mcp(token, "tools/list")).status).toBe(401);
    expect((await forget()).status).toBe(200);
    // A key that never had a link or a sign-in.
    expect((await send("POST", "/link/forget", {}, { body: JSON.stringify({ v: PROTOCOL, key: newKey() }), headers: { "Content-Type": "application/json" } })).status).toBe(200);
  });
});

function desk(): DurableObjectStub<Desk> {
  return env.DESK.getByName(DESK_NAME);
}

function deviceOf(key: string): Promise<string> {
  return hashSecret(key);
}

describe("finding 11: the form is checked before the code", () => {
  it("a form without the page's cookie does not use the code up", async () => {
    const code = await codeFor(newKey());
    const assistant = await register();
    const page = await openPage(assistant);
    const stolen = await postPage({ ...page, cookie: "" }, assistant, { code, decision: "approve" });
    expect(stolen.status).toBe(400);
    expect((await postPage(page, assistant, { code, decision: "approve" })).status).toBe(302);
  });

  it("a form with a made-up handle does not use the code up, nor count a wrong try", async () => {
    const code = await codeFor(newKey());
    const assistant = await register();
    const page = await openPage(assistant);
    for (let n = 0; n < CODE_TRIES + 1; n += 1) expect((await postPage({ ...page, handle: "made-up" }, assistant, { code: "AAAAAAAA", decision: "approve" })).status).toBe(400);
    expect((await postPage({ ...page, handle: "made-up" }, assistant, { code, decision: "approve" })).status).toBe(400);
    expect((await postPage(page, assistant, { code, decision: "approve" })).status).toBe(302);
  });

  it("a form posted from another site is refused whatever it carries, and locks nobody out", async () => {
    const code = await codeFor(newKey());
    const assistant = await register();
    const page = await openPage(assistant);
    for (let n = 0; n < CODE_TRIES + 1; n += 1) {
      const crossed = await postPage(page, assistant, { code: "AAAAAAAA", decision: "approve" }, { "Sec-Fetch-Site": "cross-site" });
      expect(crossed.status).toBe(403);
      expect(crossed.headers.get("Location")).toBeNull();
    }
    expect((await postPage(page, assistant, { decision: "deny" }, { "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    // The person's own form, from the page itself (or from a browser that sends no such header), still works.
    expect((await postPage(page, assistant, { code, decision: "approve" }, { "Sec-Fetch-Site": "same-origin" })).status).toBe(302);
  });

  it("a page whose time is up does not use the right code up", async () => {
    const clock = useClock();
    const assistant = await register();
    const old = await openPage(assistant);
    clock.now += CODE_TTL_MS - 60_000;
    const code = await codeFor(newKey());
    clock.now += 120_000;
    const late = await postPage(old, assistant, { code, decision: "approve" });
    expect(late.status).toBe(400);
    expect(await late.text()).toContain("This page has expired");
    expect((await postPage(await openPage(assistant), assistant, { code, decision: "approve" })).status).toBe(302);
  });

  it("after a wrong code the page that comes back takes the right one", async () => {
    const code = await codeFor(newKey());
    const assistant = await register();
    const again = await typeCode(await openPage(assistant), assistant, "AAAAAAAA");
    expect(again.html).toContain(`Tries left: <strong>${String(CODE_TRIES - 1)}</strong>`);
    expect((await postPage(again, assistant, { code, decision: "approve" })).status).toBe(302);
  });
});

describe("wrong codes of everyone in a day", () => {
  it("past the day's count no code is looked at, the right one neither, until the next day", async () => {
    const clock = useClock();
    const key = newKey();
    const code = await codeFor(key);
    await setDay({ wrong: 12 });
    const assistant = await register();
    const waiting = await typeCode(await openPage(assistant), assistant, code);
    expect(waiting.response.status).toBe(429);
    expect(waiting.html).toContain("Too many wrong codes");
    clock.now += 86_400_000;
    const next = await register();
    expect((await postPage(await openPage(next), next, { code: await codeFor(key), decision: "approve" })).status).toBe(302);
  });

  it("counts every wrong code, whoever typed it", async () => {
    for (let n = 0; n < 3; n += 1) {
      const assistant = await register();
      await typeCode(await openPage(assistant), assistant, "AAAAAAAA");
    }
    expect((await desk().counts(Date.now())).wrong).toBe(3);
  });
});

describe("finding 13: what a library warns is not logged", () => {
  it("a client address that cannot be read leaves one fixed line, without the address", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.reject(new Error("no route to marker-in-error.example")));
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => { lines.push(parts.map(String).join(" ")); });
    const response = await send("GET", await authorizePath({ clientId: "https://marker-in-address.example/client.json", verifier: "v".repeat(43), address: freshAddress() }), { origin: null });
    expect(response.status).toBe(400);
    const all = lines.join("\n");
    expect(all).toContain('"event":"library-warning"');
    expect(all).not.toContain("marker-in");
  });
});

describe("finding 15: https and no redirect nobody asked for", () => {
  it("every answer tells the browser to keep to https", async () => {
    const assistant = await register();
    const answers = [await send("GET", "/nothing"), await send("GET", "/.well-known/oauth-authorization-server", { origin: null }), (await openPage(assistant)).response, await mcp(null, "tools/list"), await send("POST", "/link/code", {}, { body: JSON.stringify({ v: PROTOCOL, key: newKey() }), headers: { "Content-Type": "application/json" } })];
    for (const answer of answers) expect(answer.headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
  });

  it("a request over plain http is refused, whatever it asks for", async () => {
    for (const path of ["/.well-known/oauth-authorization-server", "/mcp", "/authorize", "/link/code"]) {
      const response = await exports.default.fetch(new Request(`${BASE.replace("https:", "http:")}${path}`, { headers: { "CF-Connecting-IP": freshAddress() } }));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "https" });
    }
  });

  it("a wrong response_type shows our page: a known client's address does not send a browser on without a button", async () => {
    const assistant = await register();
    const response = await send("GET", (await authorizePath(assistant)).replace("response_type=code", "response_type=token"), { origin: null });
    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
    expect(await response.text()).toContain("This sign-in request cannot be used");
    expect(CALLBACK).toContain("assistant.example");
  });
});
