// Hibernation: the `Device` object sleeps between frames and calls with the app's socket kept. After an eviction the
// tool list (storage), the app's socket (its attachment) and the day's calls (the attachment) are all still there.
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { beforeEach, describe, expect, it } from "vitest";
import { hashSecret } from "../src/secret.ts";
import { NOT_OPEN, STATUS_TOOL } from "../src/words.ts";
import { App, callTool, linked, listTools, resetDay, setDay } from "./support.ts";

beforeEach(resetDay);

async function evict(key: string): Promise<void> {
  await evictDurableObject(env.DEVICES.getByName(await hashSecret(key)));
}

describe("eviction with the app's socket kept (hibernation)", () => {
  it("the tool list survives, and a call still reaches the app and comes back", async () => {
    const { key, app, token } = await linked();
    const before = await listTools(token);
    await evict(key);
    expect(await listTools(token)).toEqual(before);
    expect(before.length).toBe(15);
    await evict(key);
    app.answer = (call) => ({ ok: true, text: `after sleep: ${call.name}` });
    expect((await callTool(token, "get_guide")).content[0]?.text).toBe("after sleep: get_guide");
    expect(app.closed).toBeNull();
  });

  it("the day's calls survive without a row written: the count goes on, and no new block is asked", async () => {
    const { key, token } = await linked();
    await callTool(token, "get_guide");
    await callTool(token, "get_guide");
    const stub = env.DEVICES.getByName(await hashSecret(key));
    expect(await runInDurableObject(stub, (_device, state) => state.storage.kv.get("calls"))).toBeUndefined();
    await evict(key);
    // No calls are left at the desk: a device that had forgotten its block would be refused.
    await setDay({ calls: 100 });
    expect((await callTool(token, "get_guide")).isError ?? false).toBe(false);
    const attached = await runInDurableObject(stub, (_device, state) => state.getWebSockets().map((ws) => ws.deserializeAttachment() as { calls?: { n: number; lease: number } }));
    expect(attached.map((socket) => socket.calls)).toEqual([expect.objectContaining({ n: 3, lease: 22 })]);
  });

  it("a replaced app after an eviction: the new one is the device's app, with the count carried over", async () => {
    const { key, app, token } = await linked();
    await callTool(token, "get_guide");
    await evict(key);
    const next = await App.open(key);
    expect((await app.untilClosed()).reason).toBe("replaced");
    next.answer = () => ({ ok: true, text: "from the new app" });
    expect((await callTool(token, "get_guide")).content[0]?.text).toBe("from the new app");
    const stub = env.DEVICES.getByName(await hashSecret(key));
    const attached = await runInDurableObject(stub, (_device, state) => state.getWebSockets().map((ws) => ws.deserializeAttachment() as { calls?: { n: number } }));
    expect(attached.map((socket) => socket.calls?.n)).toEqual([2]);
  });

  it("the app closes while the object sleeps: the count is kept for the next link, and the list is still the app's (changed on purpose 2026-12-23: it was the status tool alone)", async () => {
    const { key, app, token } = await linked();
    await callTool(token, "get_guide");
    await evict(key);
    app.close();
    await app.untilClosed();
    const stub = env.DEVICES.getByName(await hashSecret(key));
    await expect.poll(() => runInDurableObject(stub, (_device, state) => state.storage.kv.get("calls"))).toMatchObject({ n: 1, lease: 24 });
    expect((await listTools(token)).map((tool) => tool.name)).toEqual([STATUS_TOOL, ...TOOLS.map((tool) => tool.name)]);
    // Changed on purpose 2026-12-23: get_guide is answered by the relay itself now; a tool that needs the app is not.
    expect((await callTool(token, "get_quiz", { quizId: "q1" })).content[0]?.text).toBe(NOT_OPEN);
  });
});
