// The pairing code (SPEC §4b): asked by the app, good for ten minutes and one sign-in, kept only as a hash; wrong codes
// are counted per address.
import { CODE_TRIES, CODE_TRIES_WINDOW_MS, CODE_TTL_MS, PROTOCOL, isCode, showCode } from "@simeonts/quizzard-quiz-agent-link";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";
import { STRANGER, codeFor, freshAddress, newKey, openPage, postCode, postPage, register, resetDay, send, setDay, typeCode, useClock } from "./support.ts";

beforeEach(resetDay);

function codesKept(): Promise<Record<string, unknown>[]> {
  return runInDurableObject(env.DESK.getByName(DESK_NAME), (_desk, state) => state.storage.sql.exec("SELECT * FROM codes").toArray());
}

describe("asking for a code", () => {
  it("gives eight characters and when they end; the desk keeps only hashes", async () => {
    const clock = useClock();
    const key = newKey();
    const response = await postCode(key);
    expect(response.status).toBe(201);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://quizmage.com");
    const { code, until } = await response.json<{ code: string; until: number }>();
    expect(isCode(code)).toBe(true);
    expect(until).toBe(clock.now + CODE_TTL_MS);
    const kept = await codesKept();
    const mine = kept.find((row) => row["until"] === until);
    expect(mine).toEqual({ hash: await hashSecret(code), device: await hashSecret(key), until });
    expect(JSON.stringify(kept)).not.toContain(code);
    expect(JSON.stringify(kept)).not.toContain(key);
  });

  it("a new code ends the device's earlier one", async () => {
    const key = newKey();
    const first = await codeFor(key);
    const second = await codeFor(key);
    const device = await hashSecret(key);
    expect((await codesKept()).filter((row) => row["device"] === device)).toHaveLength(1);
    const assistant = await register();
    const again = await typeCode(await openPage(assistant), assistant, first);
    expect(again.response.status).toBe(200);
    expect((await postPage(again, assistant, { code: second, decision: "approve" })).status).toBe(302);
  });

  it("refuses a stranger's page, a body that is not { v, key }, and another version", async () => {
    expect((await postCode(newKey(), { origin: STRANGER })).status).toBe(403);
    const post = (body: string): Promise<Response> => send("POST", "/link/code", {}, { body });
    expect((await post("{")).status).toBe(400);
    expect((await post(JSON.stringify({ v: PROTOCOL, key: "short" }))).status).toBe(400);
    expect((await post(JSON.stringify({ v: PROTOCOL, key: newKey(), more: 1 }))).status).toBe(400);
    expect((await post(JSON.stringify([PROTOCOL]))).status).toBe(400);
    expect(await (await post(JSON.stringify({ v: PROTOCOL + 1, key: newKey() }))).json()).toEqual({ error: "version" });
    expect((await post("x".repeat(300))).status).toBe(413);
    expect((await send("GET", "/link/code")).status).toBe(405);
  });

  it("is limited per address and per device in a minute", async () => {
    // The limiter counts in fixed minutes: a burst that straddles the turn of a minute is counted in two of them (seen in
    // CI as 7 of 7 let through). A second burst right after it cannot straddle one too, so each case gets two goes.
    const burst = async (post: () => Promise<Response>): Promise<number[]> => {
      const statuses: number[] = [];
      for (let n = 0; n < 7; n += 1) statuses.push((await post()).status);
      return statuses;
    };
    const limited = async (fresh: () => () => Promise<Response>): Promise<number[]> => {
      const first = await burst(fresh());
      return first.includes(429) ? first : burst(fresh());
    };
    const byAddress = await limited(() => {
      const address = freshAddress();
      return () => postCode(newKey(), { address });
    });
    expect(byAddress.filter((status) => status === 201).length).toBeLessThanOrEqual(5);
    expect(byAddress).toContain(429);
    const byDevice = await limited(() => {
      const key = newKey();
      return () => postCode(key);
    });
    expect(byDevice.filter((status) => status === 201).length).toBeLessThanOrEqual(5);
    expect(byDevice).toContain(429);
  });

  it("gives none when the day's rows are used up", async () => {
    await setDay({ rows: 400 });
    const response = await postCode(newKey());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "full" });
  });
});

describe("typing a code", () => {
  it("works once: the second sign-in with it shows the page again", async () => {
    const code = await codeFor(newKey());
    const first = await register();
    expect((await postPage(await openPage(first), first, { code: showCode(code).toLowerCase(), decision: "approve" })).status).toBe(302);
    const second = await register();
    const again = await postPage(await openPage(second), second, { code, decision: "approve" });
    expect(again.status).toBe(200);
    expect(await again.text()).toContain('role="alert"');
  });

  it("is refused after ten minutes", async () => {
    const clock = useClock();
    const code = await codeFor(newKey());
    const assistant = await register();
    clock.now += CODE_TTL_MS;
    // The page is opened after the code's time: a page as old as the code has ended with it (test/audit.test.ts).
    const again = await typeCode(await openPage(assistant), assistant, code);
    expect(again.response.status).toBe(200);
    expect(again.html).toContain("That code is not right, or its time is up.");
  });

  it("five wrong codes from one address, then a wait — also for the right code; ten minutes later it goes on", async () => {
    const clock = useClock();
    const key = newKey();
    const code = await codeFor(key);
    const assistant = await register();
    let page = await openPage(assistant);
    for (let n = 1; n <= CODE_TRIES; n += 1) {
      page = await typeCode(page, assistant, "AAAAAAAA");
      expect(page.response.status).toBe(200);
      expect(page.html).toContain(`Tries left: <strong>${String(CODE_TRIES - n)}</strong>`);
    }
    const waiting = await postPage(page, assistant, { code, decision: "approve" });
    expect(waiting.status).toBe(429);
    expect(await waiting.text()).toContain("Too many wrong codes");
    // Another address is not held up by this one.
    const other = await register();
    const otherPage = await openPage(other);
    expect((await postPage(otherPage, other, { code: "BBBBBBBB", decision: "approve" })).status).toBe(200);
    // The wait is as long as a code lives, so the person comes back with a new code.
    clock.now += CODE_TRIES_WINDOW_MS;
    const fresh = await openPage(assistant);
    expect((await postPage(fresh, assistant, { code: await codeFor(key), decision: "approve" })).status).toBe(302);
  });

  it("keeps no address: the count is under a salted hash", async () => {
    const assistant = await register();
    await postPage(await openPage(assistant), assistant, { code: "CCCCCCCC", decision: "approve" });
    const tries = await runInDurableObject(env.DESK.getByName(DESK_NAME), (_desk, state) => state.storage.sql.exec("SELECT * FROM tries").toArray());
    expect(tries).toHaveLength(1);
    expect(JSON.stringify(tries)).not.toContain(assistant.address);
  });
});
