// The rate limits (SPEC O9; docs/online/ARCHITECTURE.md §5): CREATE 5 and JOIN 60 a minute per connecting address,
// checked in the Worker before any object is touched. The local runtime simulates the binding.
import { describe, expect, it } from "vitest";
import { freshAddress, openSocket, postRoom, withinOneMinute } from "./support.ts";

async function statusesOf(requests: number, send: (address: string) => Promise<Response>): Promise<{ statuses: number[]; other: number }> {
  const address = freshAddress();
  const statuses: number[] = [];
  for (let request = 0; request < requests; request += 1) statuses.push((await send(address)).status);
  return { statuses, other: (await send(freshAddress())).status };
}

describe("rate limits", () => {
  it("CREATE: the 6th request from one address in a minute → 429 { error: rate }; another address goes on", async () => {
    // Bodies the Worker refuses (400) still count: the limit comes before the body is read, and no room is opened.
    const { statuses, other } = await withinOneMinute(() => statusesOf(6, (address) => postRoom({ address }, "{}")));
    expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
    expect(other).toBe(400);
  });

  it("CREATE answers 429 with Retry-After and the error code", async () => {
    const address = freshAddress();
    const last = await withinOneMinute(async () => {
      for (let request = 0; request < 5; request += 1) await postRoom({ address }, "{}");
      return postRoom({ address }, "{}");
    });
    expect(last.status).toBe(429);
    expect(last.headers.get("Retry-After")).toBe("60");
    expect(await last.json()).toEqual({ error: "rate" });
  });

  it("JOIN: the 61st socket request from one address in a minute → 429; another address goes on", async () => {
    const { statuses, other } = await withinOneMinute(() => statusesOf(61, (address) => openSocket("135790", { address })));
    // 101: the Room accepts a socket for any PIN (ON-03b); a PIN without a room is told `bye none` at its first frame.
    expect(statuses.slice(0, 60)).toEqual(Array.from({ length: 60 }, () => 101));
    expect(statuses[60]).toBe(429);
    expect(other).toBe(101);
  });

  it("a refused origin or PIN shape spends nothing: they are checked first", async () => {
    const address = freshAddress();
    const statuses = await withinOneMinute(async () => {
      for (let request = 0; request < 10; request += 1) await postRoom({ address, origin: null });
      for (let request = 0; request < 40; request += 1) await openSocket("12345", { address });
      return [(await postRoom({ address }, "{}")).status, (await openSocket("135790", { address })).status];
    });
    expect(statuses).toEqual([400, 101]);
  });
});
