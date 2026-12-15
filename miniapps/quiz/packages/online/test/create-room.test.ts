// Opening a room: every answer of the room server (and no answer at all) becomes one typed result; nothing throws.
import { PROTOCOL } from "@simeonts/quizzard-quiz-online-core";
import { describe, expect, it } from "vitest";
import { type Fetch, createRoom } from "../src/link/index.ts";

const ORIGIN = "https://rooms.test";
const KEY = "K000000000000000000001";

/** A fetch that answers with one response and records what it was asked. */
function answering(status: number, body: unknown) {
  const asked: { input: string; init: RequestInit }[] = [];
  const fetcher: Fetch = (input, init) => {
    asked.push({ input, init });
    return Promise.resolve(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  };
  return { asked, fetcher };
}

describe("createRoom", () => {
  it("posts the version and language as a simple request and returns the room", async () => {
    const { asked, fetcher } = answering(201, { pin: "123456", key: KEY, until: 5_000 });
    await expect(createRoom(ORIGIN, { v: PROTOCOL, lang: "bg" }, fetcher)).resolves.toEqual({ kind: "ok", pin: "123456", key: KEY, until: 5_000 });
    const [call] = asked;
    expect(call?.input).toBe(`${ORIGIN}/rooms`);
    expect(call?.init).toMatchObject({ method: "POST", body: JSON.stringify({ v: PROTOCOL, lang: "bg" }), credentials: "omit", cache: "no-store" });
    expect(call?.init.headers).toBeUndefined();
  });

  it.each([
    ["a bad PIN", { pin: "12345", key: KEY, until: 1 }],
    ["a bad key", { pin: "123456", key: "short", until: 1 }],
    ["no time", { pin: "123456", key: KEY }],
    ["a list", [1]],
    ["no JSON", "<html>"],
  ])("takes a 201 with %s for an error", async (_, body) => {
    await expect(createRoom(ORIGIN, { v: PROTOCOL, lang: "en" }, answering(201, body).fetcher)).resolves.toEqual({ kind: "error" });
  });

  it.each([
    [429, {}, "busy"],
    [503, { error: "full" }, "full"],
    [503, { error: "pins" }, "error"],
    [503, "", "error"],
    [500, {}, "error"],
    [200, {}, "error"],
  ])("turns a %i into %s", async (status, body, kind) => {
    await expect(createRoom(ORIGIN, { v: PROTOCOL, lang: "en" }, answering(status, body).fetcher)).resolves.toEqual({ kind });
  });

  it("is offline when no answer came", async () => {
    const fetcher: Fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    await expect(createRoom(ORIGIN, { v: PROTOCOL, lang: "en" }, fetcher)).resolves.toEqual({ kind: "offline" });
  });
});
