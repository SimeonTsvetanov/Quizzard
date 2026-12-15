// The Worker's routes (docs/online/ARCHITECTURE.md §5): what is answered, what is 404, the origin allowlist for a room
// and for a socket, the preflight, the PIN's shape — all before a room object is touched.
import { beforeEach, describe, expect, it } from "vitest";
import { LOCAL_SITE, SITE, STRANGER, openSocket, postRoom, resetGate, send } from "./support.ts";

beforeEach(resetGate);

describe("routes", () => {
  it.each([
    ["GET", "/"],
    ["GET", "/rooms"],
    ["PUT", "/rooms"],
    ["DELETE", "/rooms"],
    ["GET", "/rooms/123456"],
    ["POST", "/rooms/123456/socket"],
    ["DELETE", "/rooms/123456/socket"],
    ["GET", "/rooms/123456/socket/extra"],
    ["POST", "/rooms/"],
  ])("%s %s → 404 { error: not-found }", async (method, path) => {
    const response = await send(method, path);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
  });

  it("no route lists rooms: GET /rooms after opening one says nothing about it", async () => {
    const opened = await postRoom();
    expect(opened.status).toBe(201);
    const { pin } = await opened.json<{ pin: string }>();
    const listing = await send("GET", "/rooms");
    expect(listing.status).toBe(404);
    expect(await listing.text()).not.toContain(pin);
  });

  it("every answer varies by Origin, and only an allowed origin gets CORS headers", async () => {
    const allowed = await send("GET", "/nothing", { origin: SITE });
    expect(allowed.headers.get("Vary")).toContain("Origin");
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
    const stranger = await send("GET", "/nothing", { origin: STRANGER });
    expect(stranger.headers.get("Vary")).toContain("Origin");
    expect(stranger.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("preflight", () => {
  it("OPTIONS from an allowed origin → 204 with the methods, the header and the origin", async () => {
    const response = await send("OPTIONS", "/rooms", { origin: LOCAL_SITE });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(LOCAL_SITE);
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("POST, OPTIONS");
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
  });

  it("OPTIONS on any path is a preflight", async () => {
    expect((await send("OPTIONS", "/anything/at/all")).status).toBe(204);
  });

  it.each([STRANGER, null, "https://quizmage.com.example.com", "http://quizmage.com"])("OPTIONS from %s → 403, no CORS", async (origin) => {
    const response = await send("OPTIONS", "/rooms", { origin });
    expect(response.status).toBe(403);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("origin allowlist", () => {
  it.each([STRANGER, null, "https://quizmage.com/", "HTTPS://QUIZMAGE.COM"])("POST /rooms from %s → 403 { error: origin }", async (origin) => {
    const response = await postRoom({ origin });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "origin" });
  });

  it("POST /rooms from either listed origin opens a room", async () => {
    expect((await postRoom({ origin: SITE })).status).toBe(201);
    const local = await postRoom({ origin: LOCAL_SITE });
    expect(local.status).toBe(201);
    expect(local.headers.get("Access-Control-Allow-Origin")).toBe(LOCAL_SITE);
  });

  it.each([STRANGER, null])("the socket upgrade from %s → 403 { error: origin }", async (origin) => {
    const response = await openSocket("123456", { origin });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "origin" });
  });
});

describe("socket route", () => {
  it.each(["12345", "1234567", "abcdef", "12345a", "", "%31%32%33%34%35%36", "１２３４５６"])("PIN %j → 400 { error: pin }", async (pin) => {
    const response = await openSocket(pin);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "pin" });
  });

  it("a GET without Upgrade: websocket → 426 { error: upgrade }", async () => {
    const response = await openSocket("123456", {}, false);
    expect(response.status).toBe(426);
    expect(await response.json()).toEqual({ error: "upgrade" });
  });

  it("a valid upgrade reaches the Room named by the PIN, which accepts the socket (101), without CORS headers", async () => {
    const response = await openSocket("004217");
    expect(response.status).toBe(101);
    expect(response.webSocket).not.toBeNull();
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    response.webSocket?.accept();
    response.webSocket?.close(1000);
  });
});
