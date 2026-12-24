// `pnpm agents:measure`, and a part of `pnpm agents:test`: one whole session with EVERY cap "off" and the rate limits
// off (vitest.measure.config.ts) — so it is also the proof that "off" removes the limits — counting what the session
// costs: requests to the Worker, requests to the two Durable Objects (each call of a stub is one; 20 frames of the
// app's socket are one), and rows as the desk counts them. docs/agents/PLAN.md §3 and scripts/check-config.ts use the
// numbers; a change here must change them there.
import { CALLS_PER_WINDOW, CODE_TRIES } from "@simeonts/quizzard-quiz-agent-link";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { DESK_NAME, Desk } from "../src/desk.ts";
import { CALL_BLOCK } from "../src/budget.ts";
import { Device } from "../src/device.ts";
import { log } from "../src/log.ts";
import { COST } from "../scripts/cost.ts";
import { App, appTools, callTool, codeFor, inboxKeys, listTools, newKey, openPage, postToken, register, signIn, traffic, typeCode, useClock } from "./support.ts";

const DESK_METHODS = ["counts", "takeLink", "takeCalls", "returnWait", "issueCode", "redeemCode", "forgetCodes", "takeInbox", "returnInbox", "kvGet", "kvPut", "kvDelete", "kvList"] as const;
const DEVICE_METHODS = ["fetch", "alarm", "offered", "call", "asked", "since", "forget"] as const;

/** Counts every call of the two objects' public methods: each is one Durable Object request. */
function meter(): { objects: number } {
  const count = { objects: 0 };
  for (const name of DESK_METHODS) {
    // Safe: a method of the class, called below with the instance it was called on.
    const real = Reflect.get(Desk.prototype, name) as (...parts: unknown[]) => unknown;
    vi.spyOn(Desk.prototype, name).mockImplementation(function (this: Desk, ...parts: unknown[]) {
      count.objects += 1;
      return real.apply(this, parts) as never;
    });
  }
  for (const name of DEVICE_METHODS) {
    // Safe: as above.
    const real = Reflect.get(Device.prototype, name) as (...parts: unknown[]) => unknown;
    vi.spyOn(Device.prototype, name).mockImplementation(function (this: Device, ...parts: unknown[]) {
      count.objects += 1;
      return real.apply(this, parts) as never;
    });
  }
  return count;
}

async function rows(): Promise<number> {
  return (await env.DESK.getByName(DESK_NAME).counts(Date.now())).rows;
}

interface Cost {
  readonly worker: number;
  readonly objects: number;
  readonly frames: number;
  readonly rows: number;
}

describe("what a session costs, with every cap off", () => {
  it("a link, a sign-in and calls", async () => {
    const clock = useClock();
    const count = meter();
    const spent = async (run: () => Promise<void>): Promise<Cost> => {
      const before = { worker: traffic.requests, objects: count.objects, frames: traffic.frames, rows: await rows() };
      // The row count's own reads are not the session's.
      const own = count.objects;
      await run();
      const objects = count.objects - own;
      return { worker: traffic.requests - before.worker, objects, frames: traffic.frames - before.frames, rows: (await rows()) - before.rows };
    };
    const key = newKey();
    let app: App | undefined;
    let token = "";
    let code = "";
    let refresh = "";
    let client = "";
    // The day's first step writes the day's row; it is not a link's.
    await rows();

    const keys = await inboxKeys();
    const link = await spent(async () => {
      app = await App.open(key, appTools(), {}, keys.publicKey);
    });
    const pairing = await spent(async () => {
      code = await codeFor(key);
    });
    const signing = await spent(async () => {
      const tokens = await signIn(code);
      token = tokens.access_token;
      refresh = tokens.refresh_token;
      client = tokens.assistant.clientId;
      // The person's yes in the app: a frame of the socket, and the device's note of it.
      await app?.allow();
    });
    const list = await spent(async () => {
      expect((await listTools(token)).length).toBe(17);
    });
    const calls = 200;
    const calling = await spent(async () => {
      for (let n = 0; n < calls; n += 1) {
        if (n % CALLS_PER_WINDOW === 0) clock.now += 10_000;
        expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
      }
    });
    const refreshing = await spent(async () => {
      const response = await postToken({ grant_type: "refresh_token", refresh_token: refresh, client_id: client });
      expect(response.status).toBe(200);
    });
    // The app connects again with one assistant let in: the device looks whether that sign-in's grant still lives.
    const again = await spent(async () => {
      app?.close();
      await app?.untilClosed();
      app = await App.open(key, appTools(), {}, keys.publicKey);
    });
    // The inbox: the app closes, the assistant makes a quiz of 40 questions, the app opens again and takes it.
    app?.close();
    await app?.untilClosed();
    clock.now += 10_000;
    const quiz = { name: "Measured", rounds: [1, 2, 3, 4].map((round) => ({ name: `Round ${String(round)}`, questions: Array.from({ length: 10 }, (_unused, index) => ({ q: `Question ${String(index + 1)} of round ${String(round)}?`, a: "An answer" })) })) };
    const keeping = await spent(async () => {
      expect((await callTool(token, "create_quiz", { quiz })).isError ?? false).toBe(false);
    });
    const refusing = await spent(async () => {
      expect((await callTool(token, "create_quiz", { quiz: { name: "No rounds" } })).isError).toBe(true);
      expect((await callTool(token, "get_quiz", { quizId: "q1" })).isError).toBe(true);
    });
    // After the ten minutes in which a link of the same device goes uncounted, so that the link's own rows are seen.
    const taking = await spent(async () => {
      const opened = await App.open(key, appTools(), {}, keys.publicKey);
      const item = (await opened.nextOf("inbox")).items[0];
      opened.send({ t: "took", id: item?.id ?? "" });
      app = opened;
    });
    const perCall = { worker: calling.worker / calls, objects: calling.objects / calls + calling.frames / calls / 20, rows: calling.rows / calls };
    const session = { worker: link.worker + pairing.worker + signing.worker, objects: link.objects + pairing.objects + signing.objects + link.frames / 20, rows: link.rows + pairing.rows + signing.rows };

    // Written before the comparisons, so that a session that costs more than COST says what it costs.
    log("session-measured", { requests: session.worker, calls: Math.round(session.objects * 100) / 100, rows: session.rows });
    log("session-measured", { requests: perCall.worker, calls: Math.round(perCall.objects * 1000) / 1000, rows: Math.round(perCall.rows * 1000) / 1000 });
    log("session-measured", { requests: refreshing.worker, calls: refreshing.objects, rows: refreshing.rows });
    log("session-measured", { requests: link.worker, calls: link.objects, rows: link.rows });
    log("session-measured", { requests: pairing.worker, calls: pairing.objects, rows: pairing.rows });
    log("session-measured", { requests: signing.worker, calls: signing.objects, rows: signing.rows });
    log("session-measured", { requests: again.worker, calls: again.objects, rows: again.rows });
    log("session-measured", { requests: keeping.worker, calls: keeping.objects, rows: keeping.rows });
    log("session-measured", { requests: refusing.worker, calls: refusing.objects, rows: refusing.rows });
    log("session-measured", { requests: taking.worker, calls: taking.objects, rows: taking.rows });
    // A kept quiz: one request, the token's record, the device and the desk's count; its rows are all counted. The alarm
    // that may delete it unread on a later day is the fourth object request COST counts.
    expect(keeping.worker).toBe(COST.inboxWorkerRequests);
    expect(keeping.objects).toBeLessThanOrEqual(COST.inboxObjectRequests - 1);
    expect(keeping.rows).toBe(COST.inboxRows);
    // A refused quiz and a tool that needs the app write nothing and ask the desk only for the token's record.
    expect(refusing.rows).toBe(0);
    expect(refusing.objects).toBe(4);
    // Handing it over costs the link no more requests than a link without a quiz.
    expect(taking.objects).toBe(again.objects - 1);
    // What scripts/check-config.ts counts with is at least what was measured.
    expect(session.worker).toBeLessThanOrEqual(COST.linkWorkerRequests);
    expect(session.objects).toBeLessThanOrEqual(COST.linkObjectRequests);
    expect(session.rows).toBeLessThanOrEqual(COST.linkRows);
    // The closing socket's waiting time given back, the new socket and its hello, then the look: a list of the device's
    // grants and the one grant (2). With the 8 sign-ins a device may keep the look is 9, which COST.linkObjectRequests
    // has room for beside a whole first session.
    expect(again.objects).toBe(5);
    expect(session.objects + 9).toBeLessThanOrEqual(COST.linkObjectRequests);
    // A link that is not counted again (within ten minutes) still writes its rows, and they are counted.
    expect(again.rows).toBeLessThanOrEqual(link.rows + 1);
    expect(perCall.worker).toBeLessThanOrEqual(COST.callWorkerRequests);
    expect(perCall.objects).toBeLessThanOrEqual(COST.callObjectRequests);
    expect(perCall.rows).toBeLessThanOrEqual(1 / CALL_BLOCK + 0.01);
    expect(list.worker).toBe(1);
    expect(refreshing.rows).toBeLessThanOrEqual(COST.refreshRows);
    // Register, the page, the code, the token (a real assistant also reads the two discovery documents first).
    expect(signing.worker).toBe(4);

    vi.restoreAllMocks();
    app?.close();
  });

  it('"off" removes the limits: more links, calls and wrong codes than the caps of wrangler.jsonc would allow in the tests', async () => {
    const clock = useClock();
    const key = newKey();
    for (let n = 0; n < 8; n += 1) (await App.open(newKey())).close();
    const app = await App.open(key);
    const token = (await signIn(await codeFor(key))).access_token;
    await app.allow();
    for (let n = 0; n < 130; n += 1) {
      if (n % CALLS_PER_WINDOW === 0) clock.now += 10_000;
      expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
    }
    const assistant = await register();
    let page = await openPage(assistant);
    for (let n = 0; n < CODE_TRIES + 3; n += 1) {
      page = await typeCode(page, assistant, "AAAAAAAA");
      expect(page.response.status).toBe(200);
    }
    // More registrations than the tests' day allows (vitest.config.ts).
    for (let n = 0; n < 14; n += 1) await register();
    expect((await env.DESK.getByName(DESK_NAME).counts(Date.now())).links).toBeGreaterThan(8);
  });
});
