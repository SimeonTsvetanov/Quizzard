// A whole session against a running relay (`pnpm agents:dev`; README "Trying it locally"), as both ends really are:
// the app's side is the real tool catalogue over agent-tools' fake workspace, behind a real socket; the assistant's side
// is the official MCP client SDK with its own OAuth flow (discovery, registration, PKCE, tokens) — only the browser is
// played by this script: it opens the sign-in page, reads the form and types the code.
//   node scripts/try-client.ts [base address]      (default http://localhost:8788)
// Prints step names and counts only — never the key, the code or a token. Exit code 0 or 1.
import { Client, type OAuthClientInformationMixed, type OAuthClientMetadata, type OAuthClientProvider, type OAuthDiscoveryState, type OAuthTokens, StreamableHTTPClientTransport, UnauthorizedError } from "@modelcontextprotocol/client";
import { type AppUp, DEVICE_KEY_BYTES, type Json, PROTOCOL, RELAY_FRAME_MAX_BYTES, type RelayDown, base64url, deviceKeyFrom, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { TOOLS, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import { fakeWorkspace } from "@simeonts/quizzard-quiz-agent-tools/fake";

/** The page the app's requests come from; in the relay's `ORIGINS`. */
const SITE_ORIGIN = "https://quizmage.com";
/** Where the test assistant's sign-in goes back to: nothing listens there, the script reads the redirect itself. */
const CALLBACK = "http://localhost:53682/callback";
const RUN_MS = 60_000;

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** A step that failed, with what to print. */
class TryError extends Error {}

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new TryError(what);
  return value;
}

async function sha256(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

/** The app's side: a socket that says hello with the real catalogue and answers calls with the real tools. */
async function openApp(base: URL, key: string): Promise<{ readonly close: () => void; readonly calls: () => number; readonly linked: Promise<string> }> {
  const address = new URL(`/link?device=${await sha256(key)}`, base);
  address.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  // Node's WebSocket takes request headers in its second argument (undici); a browser sets `Origin` itself.
  const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
  const ws = new Socket(address.href, { headers: { Origin: SITE_ORIGIN } });
  const workspace = fakeWorkspace();
  let calls = 0;
  let onLinked: (host: string) => void = () => undefined;
  const linked = new Promise<string>((resolve) => {
    onLinked = resolve;
  });
  const send = (message: AppUp): void => {
    ws.send(wrapFrame(message, PROTOCOL));
  };
  const take = async (message: RelayDown): Promise<void> => {
    if (message.t === "linked") onLinked(message.host);
    if (message.t !== "call") return;
    calls += 1;
    const result = await runTool(message.name, message.input, workspace);
    const data: unknown = "data" in result ? result.data : undefined;
    // Safe: a tool's data is plain JSON; the relay's reader checks the frame again.
    send({ t: "result", id: message.id, ok: result.ok, text: result.text, ...(data === undefined ? {} : { data: JSON.parse(JSON.stringify(data)) as Json }) });
  };
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => {
      send({ t: "hello", key, tools: TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema, hints: tool.hints })) });
    });
    ws.addEventListener("message", (event) => {
      const frame = typeof event.data === "string" ? readFrame(event.data, "relayDown", RELAY_FRAME_MAX_BYTES) : null;
      if (frame?.message.t === "welcome") resolve();
      if (frame !== null) void take(frame.message);
    });
    ws.addEventListener("close", (event) => {
      reject(new TryError(`the link closed: ${String(event.code)} ${event.reason}`));
    });
    ws.addEventListener("error", () => {
      reject(new TryError("the link could not be opened (is `pnpm agents:dev` running?)"));
    });
  });
  return { close: () => { ws.close(1000, "done"); }, calls: () => calls, linked };
}

async function askCode(base: URL, key: string): Promise<string> {
  const response = await fetch(new URL("/link/code", base), { method: "POST", headers: { Origin: SITE_ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ v: PROTOCOL, key }) });
  if (response.status !== 201) throw new TryError(`POST /link/code → ${String(response.status)}`);
  // Safe: the relay's own answer; a wrong shape fails the next step.
  return ((await response.json()) as { code: string }).code;
}

/** The person at the sign-in page: opens it, reads the form, types the code; returns what the redirect carries. */
async function typeCode(authorizeUrl: URL, code: string): Promise<{ readonly back: URLSearchParams; readonly page: string }> {
  const page = await fetch(authorizeUrl, { headers: { "Accept-Language": "en" } });
  const html = await page.text();
  if (page.status !== 200) throw new TryError(`GET /authorize → ${String(page.status)}`);
  const handle = must(/name="handle" value="([^"]*)"/.exec(html)?.[1], "the sign-in page has no form");
  const cookie = page.headers.getSetCookie().map((value) => value.split(";")[0] ?? "").join("; ");
  const posted = await fetch(authorizeUrl, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie }, body: new URLSearchParams({ handle, code, decision: "approve" }) });
  const location = posted.headers.get("Location");
  if (posted.status !== 302 || location === null) throw new TryError(`POST /authorize → ${String(posted.status)}`);
  const back = new URL(location).searchParams;
  if (back.get("code") === null || back.get("state") !== authorizeUrl.searchParams.get("state")) throw new TryError("the redirect carries no code, or another state");
  return { back, page: page.headers.get("Content-Security-Policy") ?? "" };
}

/** The assistant's memory of its sign-in, as the SDK asks for it; nothing leaves this process. */
class Memory implements OAuthClientProvider {
  authorizeUrl: URL | null = null;
  private client: OAuthClientInformationMixed | undefined;
  private kept: OAuthTokens | undefined;
  private verifier = "";
  private discovery: OAuthDiscoveryState | undefined;

  get redirectUrl(): string {
    return CALLBACK;
  }

  get clientMetadata(): OAuthClientMetadata {
    return { client_name: "Quizmage try-client", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
  }

  clientInformation(): OAuthClientInformationMixed | undefined {
    return this.client;
  }

  saveClientInformation(information: OAuthClientInformationMixed): void {
    this.client = information;
  }

  tokens(): OAuthTokens | undefined {
    return this.kept;
  }

  saveTokens(tokens: OAuthTokens): void {
    this.kept = tokens;
  }

  redirectToAuthorization(url: URL): void {
    this.authorizeUrl = url;
  }

  saveCodeVerifier(verifier: string): void {
    this.verifier = verifier;
  }

  codeVerifier(): string {
    return this.verifier;
  }

  saveDiscoveryState(state: OAuthDiscoveryState): void {
    this.discovery = state;
  }

  discoveryState(): OAuthDiscoveryState | undefined {
    return this.discovery;
  }
}

async function run(base: URL): Promise<void> {
  const key = must(deviceKeyFrom(crypto.getRandomValues(new Uint8Array(DEVICE_KEY_BYTES))), "no device key");
  const mcpUrl = new URL("/mcp", base);
  const memory = new Memory();
  const connect = async (mode: "legacy" | "auto"): Promise<Client> => {
    const client = new Client({ name: "quizmage-try-client", version: "0.1.0" }, { versionNegotiation: { mode } });
    await client.connect(new StreamableHTTPClientTransport(mcpUrl, { authProvider: memory }));
    return client;
  };

  // 1. An assistant that has not signed in is sent to the sign-in page.
  const first = new StreamableHTTPClientTransport(mcpUrl, { authProvider: memory });
  const refused = await new Client({ name: "quizmage-try-client", version: "0.1.0" }).connect(first).then(() => null, (error: unknown) => error);
  if (!(refused instanceof UnauthorizedError)) throw new TryError("an assistant without a token was not asked to sign in");
  const authorizeUrl = must(memory.authorizeUrl, "the SDK was given no sign-in address");
  say(`pass  discovery, registration → sign-in page at ${authorizeUrl.pathname}`);

  // 2. The person opens the app, gets a code and types it.
  const app = await openApp(base, key);
  say(`pass  app link → welcome (${String(TOOLS.length)} tools offered)`);
  const typed = await typeCode(authorizeUrl, await askCode(base, key));
  say(`pass  code typed → redirect with a code; page policy starts "${typed.page.slice(0, 18)}"`);
  await first.finishAuth(typed.back);
  say(`pass  token → the app heard: signed in from ${await app.linked}`);

  // 3. The assistant works.
  const client = await connect("legacy");
  const { tools } = await client.listTools();
  if (tools.length !== TOOLS.length + 1) throw new TryError(`tools/list → ${String(tools.length)} tools`);
  say(`pass  tools/list → ${String(tools.length)} tools (protocol ${client.getNegotiatedProtocolVersion() ?? "unknown"})`);
  const guide = await client.callTool({ name: "get_guide", arguments: {} });
  const list = await client.callTool({ name: "list_quizzes", arguments: {} });
  if (guide.isError === true || list.isError === true) throw new TryError("a read was refused");
  const wrong = await client.callTool({ name: "get_quiz", arguments: { quiz: "no-such-quiz" } });
  if (wrong.isError !== true) throw new TryError("a wrong id was not refused");
  say(`pass  tools/call → 2 answers, 1 refusal the assistant can read; the app ran ${String(app.calls())} calls`);

  // The same with the 2026-07-28 revision, which the SDK's client finds by asking the server first.
  const modern = await connect("auto");
  const again = await modern.listTools();
  const guideAgain = await modern.callTool({ name: "get_guide", arguments: {} });
  if (again.tools.length !== tools.length || guideAgain.isError === true) throw new TryError("the newer protocol revision answered differently");
  say(`pass  the same over protocol ${modern.getNegotiatedProtocolVersion() ?? "unknown"} → ${String(again.tools.length)} tools, 1 answer`);
  await modern.close();

  // 4. The app closes: one tool is left, and it says what to do.
  app.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const after = await client.listTools();
  const status = await client.callTool({ name: "quizmage_status", arguments: {} });
  if (after.tools.length !== 1) throw new TryError(`after the app closed: ${String(after.tools.length)} tools`);
  say(`pass  app closed → 1 tool; it says: ${JSON.stringify(status.content).slice(0, 80)}…`);

  // 5. Disconnect ends the sign-in.
  const forgotten = await fetch(new URL("/link/forget", base), { method: "POST", headers: { Origin: SITE_ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ v: PROTOCOL, key }) });
  const stale = await fetch(mcpUrl, { method: "POST", headers: { Authorization: `Bearer ${memory.tokens()?.access_token ?? ""}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  if (forgotten.status !== 200 || stale.status !== 401) throw new TryError(`forget → ${String(forgotten.status)}, then /mcp → ${String(stale.status)}`);
  say("pass  forget → 200, the old token → 401");
  await client.close();
}

const base = new URL(process.argv[2] ?? "http://localhost:8788");
const timer = setTimeout(() => {
  say(`FAIL  nothing finished in ${String(RUN_MS / 1000)} s`);
  process.exit(1);
}, RUN_MS);
let code = 1;
try {
  await run(base);
  say("try-client: a whole session passed.");
  code = 0;
} catch (error) {
  const other = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
  say(`FAIL  ${error instanceof TryError ? error.message : other}`);
}
clearTimeout(timer);
// Because a socket or a keep-alive connection left open would hold the process.
process.exit(code);
