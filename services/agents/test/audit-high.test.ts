// Regression tests for the security review of 2026-12-23 (docs/agents/PLAN.md G2), the findings rated high: what a
// stranger could spend of the account's day (rows read, frames, awake seconds, stored bytes), a sign-in nobody at the
// app allowed, and a "Disconnect" that lost to a refresh. Each failed on the code before its fix.
import { CLOSE, HELLO_WAIT_MS, PENDING_LINK_MS, type RelayDown } from "@simeonts/quizzard-quiz-agent-link";
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DESK_NAME, type Desk } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";
import { App, BASE, CALLBACK, authorizePath, callTool, codeFor, freshAddress, listTools, mcp, newKey, openPage, postToken, register, resetDay, send, setDay, signIn, typeCode, useClock } from "./support.ts";

beforeEach(resetDay);

const JSON_BODY = { "Content-Type": "application/json" };

function desk(): DurableObjectStub<Desk> {
  return env.DESK.getByName(DESK_NAME);
}

async function rowsToday(): Promise<number> {
  return (await desk().counts(Date.now())).rows;
}

/** The sign-in records of a device that are still kept. */
async function grantsOf(device: string): Promise<number> {
  return runInDurableObject(desk(), (_instance, state) => state.storage.sql.exec("SELECT key FROM kv WHERE key >= ? AND key < ?", `grant:${device}:`, `grant:${device}:\u{10FFFF}`).toArray().length);
}

/** An open app and an assistant that typed its code; the app has not answered the relay's question yet. */
async function asked(): Promise<{ key: string; device: string; app: App; token: string; refresh: string; client: string; asking: Extract<RelayDown, { t: "asking" }> }> {
  const key = newKey();
  const app = await App.open(key);
  const tokens = await signIn(await codeFor(key));
  return { key, device: await hashSecret(key), app, token: tokens.access_token, refresh: tokens.refresh_token, client: tokens.assistant.clientId, asking: await app.nextOf("asking") };
}

describe("finding 1: the desk reads a few rows, however many records it keeps", () => {
  it("a write and a list with 4,000 strangers' clients kept read rows by the handful, not by the table", async () => {
    const read = await runInDurableObject(desk(), (instance, state) => {
      const sql = state.storage.sql;
      const now = Date.now();
      const later = Math.floor(now / 1000) + 1_000_000;
      for (let n = 0; n < 4_000; n += 1) sql.exec("INSERT INTO kv (key, value, expires, meta) VALUES (?, '{}', ?, NULL)", `client:stranger${String(n)}`, later);
      for (let n = 0; n < 3; n += 1) sql.exec("INSERT INTO kv (key, value, expires, meta) VALUES (?, '{}', ?, NULL)", `grant:device-a:${String(n)}`, later);
      const before = { list: 0, put: 0 };
      // The cursor of every statement the desk runs, so that what each read can be added up.
      const cursors: { rowsRead: number }[] = [];
      const real = sql.exec.bind(sql);
      Object.defineProperty(sql, "exec", { configurable: true, value: (...parts: Parameters<typeof real>) => { const cursor = real(...parts); cursors.push(cursor); return cursor; } });
      const total = (): number => cursors.reduce((sum, cursor) => sum + cursor.rowsRead, 0);
      const page = instance.kvList("grant:device-a:", 100, null, now);
      before.list = total();
      instance.kvPut("token:device-a:0:t", "{}", later, null, now);
      before.put = total() - before.list;
      Reflect.deleteProperty(sql, "exec");
      sql.exec("DELETE FROM kv WHERE key >= 'client:stranger' AND key < 'client:strangerz'");
      sql.exec("DELETE FROM kv WHERE key >= 'grant:device-a:' AND key < 'grant:device-a:z'");
      sql.exec("DELETE FROM kv WHERE key = 'token:device-a:0:t'");
      return { ...before, keys: page.keys.map((key) => key.name) };
    });
    expect(read.keys).toEqual(["grant:device-a:0", "grant:device-a:1", "grant:device-a:2"]);
    // The three keys and the row that ends the range; the day's row, the sweep's look at the oldest end and the write.
    expect(read.list).toBeLessThanOrEqual(8);
    expect(read.put).toBeLessThanOrEqual(12);
  });

  it("lists by prefix exactly: a page, its cursor, the next page, and no neighbour's keys", async () => {
    const pages = await runInDurableObject(desk(), (instance, state) => {
      const sql = state.storage.sql;
      const now = Date.now();
      for (const key of ["grant:a:1", "grant:a:2", "grant:a:3", "grant:a", "grant:b:1", "grant:a;", "grant:a9"]) sql.exec("INSERT OR REPLACE INTO kv (key, value, expires, meta) VALUES (?, '{}', NULL, NULL)", key);
      sql.exec("INSERT OR REPLACE INTO kv (key, value, expires, meta) VALUES ('grant:a:0', '{}', ?, NULL)", Math.floor(now / 1000) - 5);
      const first = instance.kvList("grant:a:", 2, null, now);
      const second = instance.kvList("grant:a:", 2, first.cursor, now);
      const all = instance.kvList("", 1_000, null, now).keys.length;
      sql.exec("DELETE FROM kv WHERE key >= 'grant:a' AND key < 'grant:c'");
      return { first, second, all };
    });
    expect(pages.first.keys.map((key) => key.name)).toEqual(["grant:a:1", "grant:a:2"]);
    expect(pages.first.cursor).toBe("grant:a:2");
    expect(pages.second.keys.map((key) => key.name)).toEqual(["grant:a:3"]);
    expect(pages.second.cursor).toBeNull();
    expect(pages.all).toBeGreaterThanOrEqual(6);
  });
});

describe("finding 2: frames nobody asked for", () => {
  it("answers to calls that were never sent are bad frames: the socket is closed after a few", async () => {
    const app = await App.open(newKey(), []);
    for (let n = 0; n < 10 && app.closed === null; n += 1) {
      app.send({ t: "result", id: `nobody-${String(n)}`, ok: true, text: "x" });
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect((await app.untilClosed()).code).toBe(CLOSE.badFrames);
  });

  it("a socket takes as many frames as calls were sent to it and twenty more, then it is closed", async () => {
    const clock = useClock();
    const app = await App.open(newKey(), []);
    let sent = 0;
    // Four frames that are no frames, then one that is good in itself (an answer about a sign-in nobody made), with a
    // pause: neither the five-bad-in-a-row rule nor the ten-second window is what closes this socket.
    for (let round = 0; round < 12 && app.closed === null; round += 1) {
      clock.now += 10_001;
      for (let n = 0; n < 4; n += 1) {
        app.sendRaw("nothing");
        sent += 1;
      }
      app.send({ t: "allow", link: "nobody-made-this-one" });
      sent += 1;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    expect((await app.untilClosed()).code).toBe(CLOSE.flooding);
    expect(sent).toBeLessThanOrEqual(30);
  });

  it("a socket that says no hello in time is closed by the object's alarm", async () => {
    const clock = useClock();
    const device = await hashSecret(newKey());
    const socket = await App.socket(device);
    clock.now += HELLO_WAIT_MS + 1;
    expect(await runDurableObjectAlarm(env.DEVICES.getByName(device))).toBe(true);
    expect((await socket.untilClosed()).code).toBe(CLOSE.bye);
  });
});

describe("finding 3: seconds a device is kept awake by waiting calls", () => {
  it("an app that lets three calls in a row run out of time is told bye and closed", async () => {
    const { app, token } = await allowed();
    app.answer = () => null;
    for (let n = 0; n < 3; n += 1) expect((await callTool(token, "get_guide")).isError).toBe(true);
    expect(await app.nextOf("bye")).toEqual({ t: "bye", why: "silent" });
    expect((await app.untilClosed()).code).toBe(CLOSE.bye);
  });

  it("an answer in between starts the count again", async () => {
    const { app, token } = await allowed();
    for (let n = 0; n < 4; n += 1) {
      app.answer = () => null;
      expect((await callTool(token, "get_guide")).isError).toBe(true);
      expect((await callTool(token, "get_guide")).isError).toBe(true);
      app.answer = () => ({ ok: true, text: "here" });
      expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
    }
    expect(app.closed).toBeNull();
  });

  it("past the day's waiting seconds (WAIT_SECONDS_PER_DAY 30 in tests) a call is told so and never reaches the app", async () => {
    const { app, token } = await allowed();
    await setDay({ wait: 30_000 });
    const before = app.got.length;
    const result = await callTool(token, "get_guide");
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain("free allowance for today");
    expect(app.got.length).toBe(before);
  });

  it("charges what a call may wait when it is admitted and gives back what it did not use when the app goes", async () => {
    const { app, token } = await allowed();
    expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
    // Four full waits (0.3 s each in tests) were taken for the device; the call itself took next to nothing.
    expect((await desk().counts(Date.now())).wait).toBe(1_200);
    app.close();
    await app.untilClosed();
    await expect.poll(async () => (await desk().counts(Date.now())).wait).toBeLessThan(100);
  });
});

describe("finding 4: what registering a client may store", () => {
  it("refuses a body over 8 KB before anything is kept", async () => {
    const before = await rowsToday();
    const response = await send("POST", "/oauth/register", { origin: null }, { headers: JSON_BODY, body: JSON.stringify({ client_name: "x".repeat(9_000), redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }) });
    expect(response.status).toBe(413);
    expect(await rowsToday()).toBe(before);
  });

  it("refuses a name longer than a line", async () => {
    const response = await send("POST", "/oauth/register", { origin: null }, { headers: JSON_BODY, body: JSON.stringify({ client_name: "x".repeat(201), redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }) });
    expect(response.status).toBe(400);
  });

  // Changed on purpose 2026-12-23: it was thirty days; a sign-in now lives 180 days without a refresh, and its client's
  // registration must not end before it. Changed again the same day (the legal review): a registration nobody signed
  // in with is free to make and holds a name a stranger chose, so it ends after one day; the 180 days start with the
  // first sign-in.
  it("keeps a registration one day until somebody signs in with it, then 180 days, the life of a sign-in without a refresh", async () => {
    const endOf = (clientId: string): Promise<number> => runInDurableObject(desk(), (_instance, state) => state.storage.sql.exec<{ expires: number }>("SELECT expires FROM kv WHERE key = ?", `client:${clientId}`).one().expires);
    const seconds = (): number => Math.floor(Date.now() / 1000);
    const unused = await register();
    expect((await endOf(unused.clientId)) - seconds()).toBeLessThanOrEqual(86_400);
    expect((await endOf(unused.clientId)) - seconds()).toBeGreaterThan(86_400 - 60);
    // A wrong code is no sign-in: the registration keeps its day.
    await typeCode(await openPage(unused), unused, "AAAAAAAA");
    expect((await endOf(unused.clientId)) - seconds()).toBeLessThanOrEqual(86_400);
    const key = newKey();
    const app = await App.open(key);
    const used = (await signIn(await codeFor(key))).assistant;
    expect((await endOf(used.clientId)) - seconds()).toBeLessThanOrEqual(180 * 86_400);
    expect((await endOf(used.clientId)) - seconds()).toBeGreaterThan(179 * 86_400);
    app.close();
  });

  it("an unused registration is gone after its day: the sign-in page no longer knows the client, and the desk's alarm deletes the record", async () => {
    const clock = useClock();
    const unused = await register();
    expect((await send("GET", await authorizePath(unused), { origin: null, address: unused.address })).status).toBe(200);
    clock.now += 86_400_000 + 1_000;
    expect((await send("GET", await authorizePath(unused), { origin: null, address: unused.address })).status).toBeGreaterThanOrEqual(400);
    expect(await runInDurableObject(desk(), (_instance, state) => state.storage.sql.exec("SELECT 1 FROM kv WHERE key = ?", `client:${unused.clientId}`).toArray().length)).toBe(1);
    await runDurableObjectAlarm(desk());
    expect(await runInDurableObject(desk(), (_instance, state) => state.storage.sql.exec("SELECT 1 FROM kv WHERE key = ?", `client:${unused.clientId}`).toArray().length)).toBe(0);
  });

  it("the day takes so many registrations (REGISTRATIONS_PER_DAY 12 in tests), then answers 503", async () => {
    for (let n = 0; n < 12; n += 1) await register();
    const response = await send("POST", "/oauth/register", { origin: null }, { headers: JSON_BODY, body: JSON.stringify({ client_name: "one more", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }) });
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).not.toBeNull();
  });
});

/** An open app, a signed-in assistant, and the person's yes. */
async function allowed(): Promise<Awaited<ReturnType<typeof asked>>> {
  const all = await asked();
  all.app.send({ t: "allow", link: all.asking.link });
  await all.app.nextOf("links");
  return all;
}

describe("finding 5: the app allows each sign-in", () => {
  // Changed on purpose 2026-12-23 (was: the list is the status tool alone): the list is shown, the calls are shut.
  it("a typed code alone reaches nothing: the app is asked, the list is the catalogue and no more, a call is not passed on", async () => {
    const { app, token, asking } = await asked();
    expect(asking).toEqual({ t: "asking", link: expect.stringMatching(/^[A-Za-z0-9_-]{16,43}$/) as string, host: "assistant.example", name: "Test <b>assistant</b>", verified: false });
    const before = app.got.length;
    expect((await listTools(token)).map((tool) => tool.name)).toEqual(["quizmage_status", ...TOOLS.map((tool) => tool.name)]);
    const call = await callTool(token, "list_quizzes");
    expect(call.isError).toBe(true);
    expect(call.content[0]?.text).toContain("waiting for the person to allow it in Quizmage");
    expect(call.content).toHaveLength(1);
    expect((await callTool(token, "quizmage_status")).content[0]?.text).toContain("waiting for the person to allow");
    expect(app.got.length).toBe(before);
  });

  it("after the app's allow the assistant works, and the app has the list of what it allowed", async () => {
    const { app, token, asking } = await asked();
    app.send({ t: "allow", link: asking.link });
    const { links } = await app.nextOf("links");
    expect(links).toEqual([{ link: asking.link, host: "assistant.example", name: "Test <b>assistant</b>", verified: false, since: expect.any(Number) as number }]);
    expect((await listTools(token)).length).toBe(15);
    expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
  });

  it("the app's refuse ends that sign-in: its token is refused and its grant is gone", async () => {
    const { app, token, asking, device } = await asked();
    expect(await grantsOf(device)).toBe(1);
    app.send({ t: "refuse", link: asking.link });
    await expect.poll(() => grantsOf(device)).toBe(0);
    expect((await mcp(token, "tools/list")).status).toBe(401);
  });

  it("an app that opens later is asked then; a question nobody answers ends after ten minutes, with its grant", async () => {
    const clock = useClock();
    const key = newKey();
    const device = await hashSecret(key);
    const tokens = await signIn(await codeFor(key));
    const app = await App.open(key);
    expect((await app.nextOf("asking")).host).toBe("assistant.example");
    app.close();
    clock.now += PENDING_LINK_MS + 1;
    expect(await runDurableObjectAlarm(env.DEVICES.getByName(device))).toBe(true);
    expect(await grantsOf(device)).toBe(0);
    expect((await mcp(tokens.access_token, "tools/list")).status).toBe(401);
    const again = await App.open(key);
    await expect(again.nextOf("asking")).rejects.toThrow("no \"asking\" frame");
  }, 10_000);

  it("the app drops an assistant it allowed: the list is sent again without it, and its token ends", async () => {
    const { app, token, asking, device } = await allowed();
    app.send({ t: "drop", link: asking.link });
    expect((await app.nextOf("links")).links).toEqual([]);
    await expect.poll(() => grantsOf(device)).toBe(0);
    expect((await mcp(token, "tools/list")).status).toBe(401);
  });

  it("a token whose sign-in the device does not know is refused, and its grant is ended at that moment", async () => {
    const { token, device, refresh, client } = await allowed();
    await runInDurableObject(env.DEVICES.getByName(device), async (_instance, state) => {
      await state.storage.deleteAll();
    });
    expect(await grantsOf(device)).toBe(1);
    const refused = await mcp(token, "tools/call", { name: "get_guide", arguments: {} });
    expect(refused.status).toBe(401);
    expect(refused.headers.get("WWW-Authenticate")).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`);
    expect(await grantsOf(device)).toBe(0);
    expect((await postToken({ grant_type: "refresh_token", refresh_token: refresh, client_id: client })).status).toBe(400);
  });

  it("a link id is one device's: another device's allow does nothing", async () => {
    const one = await asked();
    const other = await App.open(newKey());
    other.send({ t: "allow", link: one.asking.link });
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Changed on purpose 2026-12-23 (was: the list is the status tool alone): the sign-in still waits, so no call passes.
    expect((await callTool(one.token, "quizmage_status")).content[0]?.text).toContain("waiting for the person to allow");
    const before = one.app.got.length;
    expect((await callTool(one.token, "list_quizzes")).isError).toBe(true);
    expect(one.app.got.length).toBe(before);
  });

  it("the page shows where the sign-in goes back to first, and a registered name only as what the client calls itself", async () => {
    const address = freshAddress();
    const named = async (name: string): Promise<string> => {
      const registered = await send("POST", "/oauth/register", { origin: null, address: freshAddress() }, { headers: JSON_BODY, body: JSON.stringify({ client_name: name, redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }) });
      const { client_id: clientId } = await registered.json<{ client_id: string }>();
      return (await openPage({ clientId, verifier: "v".repeat(43), address })).html;
    };
    const spoofed = await named("Claude (claude.ai)");
    expect(spoofed).toContain('<p class="host"><bdi>assistant.example</bdi></p>');
    expect(spoofed).toContain("calls itself “<bdi>Claude (claude.ai)</bdi>”");
    expect(spoofed).toContain("name not checked");
    expect(spoofed.indexOf("assistant.example")).toBeLessThan(spoofed.indexOf("Claude (claude.ai)"));
    expect(spoofed).toContain("Type the code only on a page your own assistant opened just now, never from a link someone sent you.");
    // U+202E turns the text around for the eye, U+200B hides in it, U+0007 is a control character: none is shown.
    const turned = await named("ia.edualc\u202E Claude\u200B\u0007 Desktop");
    expect(turned).toContain("<bdi>ia.edualc Claude Desktop</bdi>");
    expect(await named("N".repeat(150))).toContain(`<bdi>${"N".repeat(59)}…</bdi>`);
  });
});

describe("finding 6: Disconnect beside a refresh in flight", () => {
  it("records a refresh in flight writes after Disconnect bring nothing back: the token is refused and they are deleted", async () => {
    const key = newKey();
    const device = await hashSecret(key);
    const tokens = await signIn(await codeFor(key));
    type Row = Record<string, SqlStorageValue>;
    const kept = await runInDurableObject(desk(), (_instance, state) => state.storage.sql.exec<Row>("SELECT key, value, expires, meta FROM kv WHERE (key >= ? AND key < ?) OR (key >= ? AND key < ?)", `grant:${device}:`, `grant:${device}:\u{10FFFF}`, `token:${device}:`, `token:${device}:\u{10FFFF}`).toArray());
    expect(kept.length).toBe(2);
    expect((await send("POST", "/link/forget", {}, { headers: JSON_BODY, body: JSON.stringify({ v: 1, key }) })).status).toBe(200);
    expect(await grantsOf(device)).toBe(0);
    // What the refresh that lost the race to nobody writes: the grant and its token, as they were.
    await runInDurableObject(desk(), (_instance, state) => {
      for (const row of kept) state.storage.sql.exec("INSERT OR REPLACE INTO kv (key, value, expires, meta) VALUES (?, ?, ?, ?)", row["key"] ?? null, row["value"] ?? null, row["expires"] ?? null, row["meta"] ?? null);
    });
    expect((await mcp(tokens.access_token, "tools/list")).status).toBe(401);
    expect(await grantsOf(device)).toBe(0);
    expect((await postToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.assistant.clientId })).status).toBe(400);
  });

  it("raced for real, twelve times: no refreshed token works after Disconnect answered", async () => {
    let alive = 0;
    for (let n = 0; n < 12; n += 1) {
      await resetDay();
      const key = newKey();
      const device = await hashSecret(key);
      const tokens = await signIn(await codeFor(key));
      const refresh = postToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.assistant.clientId });
      for (let turn = 0; turn < n % 4; turn += 1) await Promise.resolve();
      const [refreshed, forgotten] = await Promise.all([refresh, send("POST", "/link/forget", {}, { headers: JSON_BODY, body: JSON.stringify({ v: 1, key }) })]);
      expect(forgotten.status).toBe(200);
      if (refreshed.status !== 200) continue;
      const { access_token: revived } = await refreshed.json<{ access_token: string }>();
      if ((await mcp(revived, "tools/list")).status !== 401) alive += 1;
      expect(await grantsOf(device)).toBe(0);
    }
    expect(alive).toBe(0);
  }, 60_000);
});
