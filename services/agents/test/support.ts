// Requests and fixtures shared by the relay's tests (run in workerd by @cloudflare/vitest-plugin): senders, an app's
// socket that answers calls, the whole sign-in as an assistant does it, and JSON-RPC calls to /mcp.
import { type AppUp, DEVICE_KEY_BYTES, type LinkTool, PROTOCOL, type RelayDown, SEAL_INFO, base64url, deviceKeyFrom, readFrame, readSealed, sealSalt, wrapFrame, RELAY_FRAME_MAX_BYTES } from "@simeonts/quizzard-quiz-agent-link";
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { vi } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";

/** An origin in the test project's `ORIGINS`. */
export const SITE = "https://quizmage.com";
/** The second origin of the test project's `ORIGINS`. */
export const LOCAL_SITE = "http://localhost:4273";
/** An origin in no list. */
export const STRANGER = "https://example.com";
/** The test project's `PUBLIC_URL`. */
export const BASE = "https://agents.test";
/** Where the test assistant's sign-in goes back to. */
export const CALLBACK = "https://assistant.example/callback";
/** How long a test waits for a frame or a close. */
const WAIT_MS = 3_000;
const TICK_MS = 25;

/** What a test file sent so far: requests to the Worker (socket upgrades among them) and frames on app sockets. */
export const traffic = { requests: 0, frames: 0 };

let addresses = 0;

/** Returns a connecting address no other test has used, so rate-limit counts never mix between tests. */
export function freshAddress(): string {
  addresses += 1;
  const random = crypto.getRandomValues(new Uint8Array(2));
  return `198.${String(random[0])}.${String(random[1])}.${String(addresses % 256)}`;
}

/** How a test request is sent: its origin (`null` = none) and its connecting address. */
export interface Sender {
  readonly origin?: string | null;
  readonly address?: string;
}

function headersOf(sender: Sender, extra: Record<string, string> = {}): Headers {
  const headers = new Headers(extra);
  const origin = sender.origin === undefined ? SITE : sender.origin;
  if (origin !== null) headers.set("Origin", origin);
  headers.set("CF-Connecting-IP", sender.address ?? freshAddress());
  return headers;
}

/**
 * Sends a request to the Worker.
 * @param method - the HTTP method
 * @param path - the path from the root
 * @param sender - origin and address
 * @param init - a body and more headers
 */
export function send(method: string, path: string, sender: Sender = {}, init: { readonly body?: string; readonly headers?: Record<string, string> } = {}): Promise<Response> {
  traffic.requests += 1;
  return exports.default.fetch(new Request(`${BASE}${path}`, { method, headers: headersOf(sender, init.headers), redirect: "manual", ...(init.body === undefined ? {} : { body: init.body }) }));
}

/** Freezes `Date.now` at a moment a test then moves by hand (restored after each test by `restoreMocks`). */
/**
 * Starts at noon (UTC) of today unless told otherwise: several tests count days and alarms, and a run in the last hour
 * before 00:00 UTC crossed a day more than a run at any other time (CI, 23:13 UTC on 2026-12-23).
 */
export function useClock(start = Math.floor(Date.now() / 86_400_000) * 86_400_000 + 43_200_000): { now: number } {
  const clock = { now: start };
  vi.spyOn(Date, "now").mockImplementation(() => clock.now);
  return clock;
}

/** A new device key, as the app draws one. */
export function newKey(): string {
  const key = deviceKeyFrom(crypto.getRandomValues(new Uint8Array(DEVICE_KEY_BYTES)));
  if (key === null) throw new Error("no key");
  return key;
}

/** The app's real tools (agent-tools' catalogue), as it sends them in its `hello`. */
export function appTools(): LinkTool[] {
  return TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema, hints: { ...tool.hints } }));
}

/** Empties the desk's day (counts, wrong tries), so a test starts with the whole day's caps. */
export async function resetDay(): Promise<void> {
  await runInDurableObject(env.DESK.getByName(DESK_NAME), (_instance, state) => {
    state.storage.sql.exec("DELETE FROM tally");
    state.storage.sql.exec("DELETE FROM tries");
    state.storage.sql.exec("DELETE FROM takers");
  });
}

/** Sets the desk's counts of the current day (made first if needed). */
export async function setDay(counts: { readonly links?: number; readonly calls?: number; readonly rows?: number; readonly wait?: number; readonly wrong?: number; readonly registrations?: number }): Promise<void> {
  const desk = env.DESK.getByName(DESK_NAME);
  await desk.counts(Date.now());
  await runInDurableObject(desk, (_instance, state) => {
    for (const [name, value] of Object.entries(counts)) state.storage.sql.exec(`UPDATE tally SET ${name} = ?`, value);
  });
}

/** A close as the client saw it. */
export interface Closed {
  readonly code: number;
  readonly reason: string;
}

type DownOf<T extends RelayDown["t"]> = Extract<RelayDown, { t: T }>;
/** How a test app answers a call; `null` = it stays silent. */
export type Answerer = (call: DownOf<"call">) => Omit<Extract<AppUp, { t: "result" }>, "t" | "id"> | null;



/** An open app, from the test's side of its socket. */
export class App {
  readonly got: (RelayDown | null)[] = [];
  closed: Closed | null = null;
  /** How calls are answered; set by a test. */
  answer: Answerer = (call) => ({ ok: true, text: `done ${call.name}` });
  private readonly ws: WebSocket;
  private waiters: (() => void)[] = [];
  private seen = 0;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (event) => {
      const frame = typeof event.data === "string" ? readFrame(event.data, "relayDown", RELAY_FRAME_MAX_BYTES) : null;
      this.got.push(frame?.message ?? null);
      if (frame?.message.t === "call") {
        const result = this.answer(frame.message);
        if (result !== null) this.send({ t: "result", id: frame.message.id, ...result });
      }
      this.wake();
    });
    ws.addEventListener("close", (event) => {
      this.closed = { code: event.code, reason: event.reason };
      this.wake();
    });
  }

  /**
   * Opens a socket through the Worker, without a `hello`.
   * @param device - what goes in `?device=`
   * @param sender - origin and address
   */
  static async socket(device: string, sender: Sender = {}): Promise<App> {
    const response = await send("GET", `/link?device=${device}`, sender, { headers: { Upgrade: "websocket" } });
    const ws = response.webSocket;
    if (response.status !== 101 || ws === null) throw new Error(`no socket: ${String(response.status)}`);
    ws.accept();
    return new App(ws);
  }

  /**
   * Opens the app's link: the socket, its `hello` and the relay's `welcome`.
   * @param key - the device key
   * @param tools - the tools it offers; the real catalogue unless given
   * @param sender - origin and address of the page
   * @param inboxKey - the device's public inbox key; none as an app before the inbox sends none
   */
  static async open(key: string, tools: LinkTool[] = appTools(), sender: Sender = {}, inboxKey?: string): Promise<App> {
    const app = await App.socket(await hashSecret(key), sender);
    app.send({ t: "hello", key, tools, ...(inboxKey === undefined ? {} : { inboxKey }) });
    await app.nextOf("welcome");
    return app;
  }

  /**
   * Plays the person in the app: waits for the relay's question about a sign-in and allows it.
   * @returns the question
   */
  async allow(): Promise<DownOf<"asking">> {
    const asking = await this.nextOf("asking");
    this.send({ t: "allow", link: asking.link });
    await this.nextOf("links");
    return asking;
  }

  /** Sends a message in its envelope. */
  send(message: AppUp, v = PROTOCOL): void {
    traffic.frames += 1;
    this.ws.send(wrapFrame(message, v));
  }

  /** Sends anything as it is. */
  sendRaw(data: string): void {
    traffic.frames += 1;
    this.ws.send(data);
  }

  /** Closes the socket from the app's side. */
  close(): void {
    this.ws.close(1000, "test");
  }

  /**
   * Waits for the next frame of a kind (after the ones already waited for).
   * @param t - the frame's kind
   */
  async nextOf<T extends RelayDown["t"]>(t: T): Promise<DownOf<T>> {
    const until = performance.now() + WAIT_MS;
    for (;;) {
      while (this.seen < this.got.length) {
        const frame = this.got[this.seen];
        this.seen += 1;
        // Safe: the kind was just compared.
        if (frame?.t === t) return frame as DownOf<T>;
      }
      if (performance.now() > until) throw new Error(`no "${t}" frame; got ${JSON.stringify(this.got.map((frame) => frame?.t ?? null))}, closed ${JSON.stringify(this.closed)}`);
      await this.sleep();
    }
  }

  /** Waits for the socket to close. */
  async untilClosed(): Promise<Closed> {
    const until = performance.now() + WAIT_MS;
    while (this.closed === null) {
      if (performance.now() > until) throw new Error("the socket stayed open");
      await this.sleep();
    }
    return this.closed;
  }

  private sleep(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, TICK_MS);
      this.waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const waiter of waiters) waiter();
  }
}

/**
 * Asks for a pairing code as the app does.
 * @param key - the device key
 * @param sender - origin and address
 */
export async function postCode(key: string, sender: Sender = {}): Promise<Response> {
  return send("POST", "/link/code", sender, { body: JSON.stringify({ v: PROTOCOL, key }), headers: { "Content-Type": "application/json" } });
}

/** Asks for a pairing code and returns it. */
export async function codeFor(key: string): Promise<string> {
  const response = await postCode(key);
  if (response.status !== 201) throw new Error(`no code: ${String(response.status)}`);
  return (await response.json<{ code: string }>()).code;
}

/** A registered test assistant. */
export interface Assistant {
  readonly clientId: string;
  readonly verifier: string;
  readonly address: string;
}

/** Registers a public client (RFC 7591), as an assistant without a metadata document does. */
export async function register(): Promise<Assistant> {
  const address = freshAddress();
  const response = await send("POST", "/oauth/register", { origin: null, address }, {
    body: JSON.stringify({ client_name: "Test <b>assistant</b>", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
    headers: { "Content-Type": "application/json" },
  });
  if (response.status !== 201) throw new Error(`not registered: ${String(response.status)} ${await response.text()}`);
  const { client_id: clientId } = await response.json<{ client_id: string }>();
  return { clientId, verifier: base64url(crypto.getRandomValues(new Uint8Array(32))), address };
}

/** The address of the sign-in page for an assistant, with PKCE and the resource. */
export async function authorizePath(assistant: Assistant, state = "state-1"): Promise<string> {
  const challenge = await hashSecret(assistant.verifier);
  const query = new URLSearchParams({ response_type: "code", client_id: assistant.clientId, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", state, resource: `${BASE}/mcp`, scope: "quizzes" });
  return `/authorize?${query.toString()}`;
}

/** The sign-in page as a browser got it: its HTML, the handle of its form and the cookie that binds it. */
export interface Page {
  readonly response: Response;
  readonly html: string;
  readonly handle: string;
  readonly cookie: string;
  readonly path: string;
}

/** Reads a sign-in page out of an answer: its form's handle and the cookies a browser would keep of it. */
export async function pageOf(response: Response, path: string): Promise<Page> {
  const html = await response.clone().text();
  const handle = /name="handle" value="([^"]*)"/.exec(html)?.[1] ?? "";
  // A cookie the answer takes back (the handle that was just used) is not kept.
  const cookie = response.headers.getSetCookie().filter((value) => !/max-age=0/i.test(value)).map((value) => value.split(";")[0] ?? "").join("; ");
  return { response, html, handle, cookie, path };
}

/** Opens the sign-in page. */
export async function openPage(assistant: Assistant, headers: Record<string, string> = {}): Promise<Page> {
  const path = await authorizePath(assistant);
  return pageOf(await send("GET", path, { origin: null, address: assistant.address }, { headers }), path);
}

/** Posts the page's form, as the browser that opened the page does. */
export function postPage(page: Page, assistant: Assistant, fields: Record<string, string>, headers: Record<string, string> = {}): Promise<Response> {
  return send("POST", page.path, { origin: BASE, address: assistant.address }, {
    body: new URLSearchParams({ handle: page.handle, ...fields }).toString(),
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: page.cookie, "Sec-Fetch-Site": "same-origin", ...headers },
  });
}

/**
 * Posts the page's form and reads the page that comes back (after a code that was not taken, it has a new handle).
 */
export async function typeCode(page: Page, assistant: Assistant, code: string): Promise<Page> {
  return pageOf(await postPage(page, assistant, { code, decision: "approve" }), page.path);
}

/** What the token endpoint answered. */
export interface Tokens {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly expires_in: number;
  readonly token_type: string;
}

/** Posts a form to the token endpoint. */
export function postToken(fields: Record<string, string>): Promise<Response> {
  return send("POST", "/oauth/token", { origin: null }, { body: new URLSearchParams(fields).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
}

/**
 * The whole sign-in of an assistant with a code: register, the page, the code, the token.
 * @param code - the pairing code as a person types it
 */
export async function signIn(code: string): Promise<Tokens & { readonly assistant: Assistant }> {
  const assistant = await register();
  const page = await openPage(assistant);
  const posted = await postPage(page, assistant, { code, decision: "approve" });
  const location = posted.headers.get("Location");
  if (posted.status !== 302 || location === null) throw new Error(`not signed in: ${String(posted.status)}`);
  const authCode = new URL(location).searchParams.get("code") ?? "";
  const response = await postToken({ grant_type: "authorization_code", code: authCode, client_id: assistant.clientId, redirect_uri: CALLBACK, code_verifier: assistant.verifier, resource: `${BASE}/mcp` });
  if (response.status !== 200) throw new Error(`no token: ${String(response.status)} ${await response.text()}`);
  return { ...(await response.json<Tokens>()), assistant };
}

/** A device's inbox key pair as the app makes it: the public point as text, and the opening of what was sealed to it. */
export interface InboxKeys {
  readonly publicKey: string;
  /** Opens a sealed text under its item's id; throws when it does not open. */
  open(sealed: string, id: string): Promise<string>;
}

/** Makes an inbox key pair and its opener, with the platform's WebCrypto as the app does (agent-link `seal.ts`). */
export async function inboxKeys(): Promise<InboxKeys> {
  // Safe: generating an ECDH key gives a pair.
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])) as CryptoKeyPair;
  // Safe: the "raw" format of a public key is bytes.
  const mine = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  return {
    publicKey: base64url(mine),
    open: async (sealed, id) => {
      const parts = readSealed(sealed);
      if (parts === null) throw new Error("not a sealed text");
      const theirs = await crypto.subtle.importKey("raw", parts.point, { name: "ECDH", namedCurve: "P-256" }, false, []);
      // The runtime reads `public`; its types call the field `$public`.
      const agreed = await crypto.subtle.deriveBits({ name: "ECDH", public: theirs } as unknown as SubtleCryptoDeriveKeyAlgorithm, pair.privateKey, 256);
      const material = await crypto.subtle.importKey("raw", agreed, "HKDF", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: sealSalt(parts.point, mine), info: new TextEncoder().encode(SEAL_INFO) }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: parts.nonce, additionalData: new TextEncoder().encode(id) }, key, parts.body));
    },
  };
}

/**
 * A device with an open app and an assistant that signed in with its code and was allowed in the app.
 * @param inboxKey - the app's public inbox key; none as an app before the inbox
 * @param tools - what the app offers; the whole catalogue when left out
 */
export async function linked(inboxKey?: string, tools = appTools()): Promise<{ key: string; app: App; token: string; tokens: Tokens & { readonly assistant: Assistant } }> {
  const key = newKey();
  const app = await App.open(key, tools, {}, inboxKey);
  const tokens = await signIn(await codeFor(key));
  await app.allow();
  return { key, app, token: tokens.access_token, tokens };
}

let ids = 0;

/**
 * Sends a JSON-RPC request to /mcp as a 2025-era client does (no session; the answer is one JSON body).
 * @param token - the bearer token; `null` = none
 * @param method - the JSON-RPC method
 * @param params - its parameters
 * @param headers - more headers
 */
export function mcp(token: string | null, method: string, params: unknown = {}, headers: Record<string, string> = {}): Promise<Response> {
  ids += 1;
  return send("POST", "/mcp", { origin: null }, {
    body: JSON.stringify({ jsonrpc: "2.0", id: ids, method, params }),
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", ...(token === null ? {} : { Authorization: `Bearer ${token}` }), ...headers },
  });
}

/**
 * Reads the JSON-RPC message of an answer: a JSON body, or the one message of an event stream.
 * @param response - what /mcp answered
 */
export async function rpcOf(response: Response): Promise<{ result?: unknown; error?: { code: number; message: string } }> {
  const text = await response.text();
  const data = (response.headers.get("Content-Type") ?? "").includes("text/event-stream") ? (/^data: (.*)$/m.exec(text)?.[1] ?? "") : text;
  // Safe: a test's own reading of the server's answer; a wrong shape fails the test that looks at it.
  return JSON.parse(data) as { result?: unknown; error?: { code: number; message: string } };
}

/** A tool result as /mcp answers it. */
export interface ToolResult {
  readonly content: readonly { readonly type: string; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

/** Calls a tool and returns its result. */
export async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const response = await mcp(token, "tools/call", { name, arguments: args });
  const body = await rpcOf(response);
  if (body.result === undefined) throw new Error(`no result: ${String(response.status)} ${JSON.stringify(body)}`);
  // Safe: a test's own reading of a tool result; a wrong shape fails the test that looks at it.
  return body.result as ToolResult;
}

/** A listed tool as /mcp answers it. */
export interface ListedTool {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly inputSchema: Record<string, unknown>;
  readonly annotations?: { readonly readOnlyHint?: boolean; readonly destructiveHint?: boolean; readonly idempotentHint?: boolean; readonly openWorldHint?: boolean };
}

/** Lists the tools. */
export async function listTools(token: string): Promise<readonly ListedTool[]> {
  const response = await mcp(token, "tools/list");
  const body = await rpcOf(response);
  if (body.result === undefined) throw new Error(`no list: ${String(response.status)} ${JSON.stringify(body)}`);
  // Safe: as above.
  return (body.result as { tools: ListedTool[] }).tools;
}
