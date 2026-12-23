// A whole session against a running relay (`pnpm agents:dev`; README "Trying it locally"), as both ends really are:
// the app's side is the real tool catalogue over agent-tools' fake workspace, behind a real socket; the assistant's side
// is the official MCP client SDK with its own OAuth flow (discovery, registration, PKCE, tokens) — only the browser is
// played by this script: it opens the sign-in page, reads the form and types the code — and the person in the app, who
// is asked about the sign-in and allows it ({@link SessionOptions.decide}: a test can answer otherwise).
//   node scripts/try-client.ts [base address]      (default http://localhost:8788)
// Prints step names and counts only — never the key, the code or a token. Exit code 0 or 1.
import { fileURLToPath } from "node:url";
import { Client, type OAuthClientInformationMixed, type OAuthClientMetadata, type OAuthClientProvider, type OAuthDiscoveryState, type OAuthTokens, StreamableHTTPClientTransport, UnauthorizedError } from "@modelcontextprotocol/client";
import { type AllowedLink, type AppUp, DEVICE_KEY_BYTES, type InboxItem, type Json, type LinkAsk, PROTOCOL, RELAY_FRAME_MAX_BYTES, type RelayDown, base64url, deviceKeyFrom, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { TOOLS, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import { fakeWorkspace } from "@simeonts/quizzard-quiz-agent-tools/fake";
import { type InboxPair, inboxPair } from "./try-inbox.ts";

/** The page the app's requests come from; in the relay's `ORIGINS`. */
const SITE_ORIGIN = "https://quizmage.com";
/** Where the test assistant's sign-in goes back to: nothing listens there, the script reads the redirect itself. */
const CALLBACK = "http://localhost:53682/callback";
const RUN_MS = 60_000;

function sayOut(line: string): void {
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

/** What the person in the app answers when the relay asks about a sign-in. */
export type Decision = "allow" | "refuse";

/** How a session is played. */
export interface SessionOptions {
  /**
   * The person in the app: called with the relay's question (`asking`: the sign-in's id, the host it went back to, the
   * name the assistant gave itself and whether that name was read from its own web address). Allows when left out.
   */
  readonly decide?: (ask: LinkAsk) => Decision | Promise<Decision>;
  /** Where the steps are written; the process's output when left out. */
  readonly say?: (line: string) => void;
}

/** The app's side of a session. */
interface AppSide {
  readonly close: () => void;
  readonly calls: () => number;
  /** The relay's question about the sign-in, when it comes. */
  readonly asked: Promise<LinkAsk>;
  /** The relay's word that a sign-in was allowed: the host it went back to. */
  readonly linked: Promise<string>;
  /** The sign-ins the relay last listed as allowed. */
  readonly links: () => readonly AllowedLink[];
  /** Answers the relay's question. */
  readonly answer: (decision: Decision, link: string) => void;
  /** The quizzes the relay kept while the app was closed, once this link has added them: how many, and how many it could not open. */
  readonly arrived: Promise<Arrived>;
}

/** How many waiting quizzes a link added, and how many it could not open. */
interface Arrived {
  readonly taken: number;
  readonly dropped: number;
}

/** The app's side: a socket that says hello with the real catalogue and answers calls with the real tools. */
async function openApp(base: URL, key: string, inbox: InboxPair): Promise<AppSide> {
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
  let onAsked: (ask: LinkAsk) => void = () => undefined;
  const asked = new Promise<LinkAsk>((resolve) => {
    onAsked = resolve;
  });
  let links: readonly AllowedLink[] = [];
  let onArrived: (counts: Arrived) => void = () => undefined;
  const arrived = new Promise<Arrived>((resolve) => { onArrived = resolve; });
  /** Each waiting quiz is opened, read again by the real `create_quiz` and kept; the relay is told what became of it. */
  const takeInbox = async (items: readonly InboxItem[]): Promise<void> => {
    let taken = 0;
    for (const item of items) {
      const made = await inbox.open(item).then((input) => runTool("create_quiz", input, workspace), () => null);
      if (made?.ok === true) taken += 1;
      send({ t: made?.ok === true ? "took" : "dropped", id: item.id });
    }
    onArrived({ taken, dropped: items.length - taken });
  };
  const send = (message: AppUp): void => {
    ws.send(wrapFrame(message, PROTOCOL));
  };
  const take = async (message: RelayDown): Promise<void> => {
    if (message.t === "linked") onLinked(message.host);
    if (message.t === "links") ({ links } = message);
    if (message.t === "asking") onAsked({ link: message.link, host: message.host, name: message.name, verified: message.verified });
    if (message.t === "inbox") await takeInbox(message.items);
    if (message.t !== "call") return;
    calls += 1;
    const result = await runTool(message.name, message.input, workspace);
    const data: unknown = "data" in result ? result.data : undefined;
    // Safe: a tool's data is plain JSON; the relay's reader checks the frame again.
    send({ t: "result", id: message.id, ok: result.ok, text: result.text, ...(data === undefined ? {} : { data: JSON.parse(JSON.stringify(data)) as Json }) });
  };
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => {
      send({ t: "hello", key, inboxKey: inbox.publicKey, tools: TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema, hints: tool.hints })) });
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
  return { close: () => { ws.close(1000, "done"); }, calls: () => calls, asked, linked, links: () => links, answer: (decision, link) => { send({ t: decision, link }); }, arrived };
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

const RPC_HEADERS = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };

/** A bare tools/list with a token, outside the SDK: only its status is of interest. */
async function statusWith(mcpUrl: URL, token: string | undefined): Promise<number> {
  return (await fetch(mcpUrl, { method: "POST", headers: { ...RPC_HEADERS, Authorization: `Bearer ${token ?? ""}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).status;
}

/** One session's ends: the app, the assistant's memory and how it connects. */
interface Session {
  readonly base: URL;
  readonly mcpUrl: URL;
  readonly key: string;
  readonly memory: Memory;
  readonly app: AppSide;
  /** Opens the app again on the same device. */
  readonly reopen: () => Promise<AppSide>;
  readonly say: (line: string) => void;
  readonly connect: (mode: "legacy" | "auto") => Promise<Client>;
}

/**
 * A typed code is not enough: until the person allows the sign-in in the app, its token is shown the tool list (a
 * client asks for it once and keeps it) and can call none of it: the relay's own tool says that it waits. Then the
 * person answers.
 * @returns whether the sign-in was allowed
 */
async function answerInApp(session: Session, client: Client, ask: LinkAsk, decide: NonNullable<SessionOptions["decide"]>): Promise<boolean> {
  const { app, say } = session;
  const waiting = await client.listTools();
  const told = JSON.stringify((await client.callTool({ name: "quizmage_status", arguments: {} })).content);
  const early = await client.callTool({ name: "get_guide", arguments: {} });
  if (waiting.tools.length !== TOOLS.length + 1) throw new TryError(`before the app allows: tools/list → ${String(waiting.tools.length)} tools, not the whole list a client keeps`);
  if (!told.includes("waiting for the person to allow") || !told.includes('press \\"Let it in\\" in Quizmage') || early.isError !== true || !JSON.stringify(early.content).includes("waiting for the person to allow") || app.calls() !== 0) throw new TryError("a sign-in the app has not allowed reached the app's tools");
  say(`pass  before the app allows → ${String(waiting.tools.length)} tools listed, the status tool says it is waiting; a call is refused and the app ran nothing`);
  const decision = await decide(ask);
  app.answer(decision, ask.link);
  if (decision === "refuse") {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const ended = await statusWith(session.mcpUrl, session.memory.tokens()?.access_token);
    if (ended !== 401) throw new TryError(`refused in the app, then /mcp → ${String(ended)}`);
    say("pass  refused in the app → the token → 401");
    return false;
  }
  const host = await app.linked;
  await new Promise((resolve) => setTimeout(resolve, 100));
  if (app.links().length !== 1 || app.links()[0]?.link !== ask.link) throw new TryError("the relay did not list the allowed sign-in");
  say(`pass  allowed in the app → the app heard: signed in from ${host}; 1 sign-in listed`);
  return true;
}

/** The assistant works, over both protocol generations; then the app closes and "Disconnect" ends the sign-in. */
async function work(session: Session, client: Client): Promise<void> {
  const { app, say, mcpUrl, memory } = session;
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
  const modern = await session.connect("auto");
  const again = await modern.listTools();
  const guideAgain = await modern.callTool({ name: "get_guide", arguments: {} });
  if (again.tools.length !== tools.length || guideAgain.isError === true) throw new TryError("the newer protocol revision answered differently");
  say(`pass  the same over protocol ${modern.getNegotiatedProtocolVersion() ?? "unknown"} → ${String(again.tools.length)} tools, 1 answer`);
  await modern.close();

  // The app closes: the list stays as it was, the guide is still served, a new quiz is checked and kept sealed for the
  // device, and everything else says that it needs Quizmage open.
  app.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const after = await client.listTools();
  const text = async (name: string, input: Record<string, unknown> = {}): Promise<{ readonly isError: boolean; readonly text: string }> => {
    const answer = await client.callTool({ name, arguments: input });
    return { isError: answer.isError === true, text: JSON.stringify(answer.content) };
  };
  const status = await text("quizmage_status");
  const closedGuide = await text("get_guide");
  const closedList = await text("list_quizzes");
  const closedRead = await text("get_quiz", { quizId: "none" });
  if (after.tools.length !== tools.length) throw new TryError(`after the app closed: ${String(after.tools.length)} tools`);
  if (!status.text.includes("Quizmage is not open") || !status.text.includes("create_quiz for a NEW quiz") || closedGuide.isError) throw new TryError("with the app closed the status tool or the guide answered otherwise");
  if (!closedList.isError || !closedList.text.includes("Quizmage is not open") || !closedRead.isError || !closedRead.text.includes("needs Quizmage open")) throw new TryError("a call that needs the app was not answered so with the app closed");
  say(`pass  app closed → the same ${String(after.tools.length)} tools, the guide is served, list and read say what they need; the status tool says: ${status.text.slice(0, 80)}…`);
  const wrongDraft = await text("create_quiz", { quiz: { name: "Wrong", rounds: [{ type: "no-such-type", name: "R", questions: [] }] } });
  const kept = await text("create_quiz", { quiz: { name: "Made while closed", language: "en", rounds: [{ name: "One", questions: [{ q: "2 + 2?", a: "4" }, { q: "Whose flag?", a: "Japan", picture: { flag: "jp" } }] }] } });
  const waiting = await text("quizmage_status");
  if (!wrongDraft.isError || !wrongDraft.text.includes("create_quiz again") || kept.isError || !kept.text.includes("Saved. It is waiting") || !waiting.text.includes("1 new quiz is waiting")) throw new TryError("create_quiz with the app closed was not checked and kept");
  say("pass  app closed → a wrong quiz gets its problems, a good one is kept; the status tool counts 1 waiting");

  // The app opens again: the relay hands the sealed quiz over, the app opens it, reads it again and keeps it.
  const reopened = await session.reopen();
  const counts = await reopened.arrived;
  await new Promise((resolve) => setTimeout(resolve, 300));
  const open = await text("quizmage_status");
  const listed = await text("list_quizzes");
  if (counts.taken !== 1 || counts.dropped !== 0 || open.text.includes("waiting to be added") || listed.isError || !listed.text.includes("Made while closed")) throw new TryError(`the inbox: ${String(counts.taken)} taken, ${String(counts.dropped)} dropped; the list ${listed.isError ? "failed" : "does not name the quiz"}`);
  say("pass  app opened again → 1 sealed quiz handed over, opened with the device's key, read again and added; nothing waits");
  reopened.close();

  // Disconnect ends the sign-in.
  const forgotten = await fetch(new URL("/link/forget", session.base), { method: "POST", headers: { Origin: SITE_ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ v: PROTOCOL, key: session.key }) });
  const stale = await statusWith(mcpUrl, memory.tokens()?.access_token);
  if (forgotten.status !== 200 || stale !== 401) throw new TryError(`forget → ${String(forgotten.status)}, then /mcp → ${String(stale)}`);
  say("pass  forget → 200, the old token → 401");
}

/**
 * Plays a whole session against a running relay.
 * @param base - the relay's address
 * @param options - who plays the person in the app, and where the steps are written
 * @throws when a step fails, with the step in the message
 */
export async function runSession(base: URL, options: SessionOptions = {}): Promise<void> {
  const say = options.say ?? sayOut;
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

  // 2. The person opens the app, gets a code and types it; the app is asked about the sign-in.
  const inbox = await inboxPair();
  const app = await openApp(base, key, inbox);
  say(`pass  app link → welcome (${String(TOOLS.length)} tools offered)`);
  const typed = await typeCode(authorizeUrl, await askCode(base, key));
  say(`pass  code typed → redirect with a code; page policy starts "${typed.page.slice(0, 18)}"`);
  await first.finishAuth(typed.back);
  const ask = await app.asked;
  say(`pass  token → the app is asked: allow ${ask.host}? (name ${ask.verified ? "read from its address" : "not checked"})`);

  // 3. The person answers in the app; 4. the assistant works.
  const session: Session = { base, mcpUrl, key, memory, app, reopen: () => openApp(base, key, inbox), say, connect };
  const client = await connect("legacy");
  if (await answerInApp(session, client, ask, options.decide ?? ((): Decision => "allow"))) await work(session, client);
  else app.close();
  await client.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = new URL(process.argv[2] ?? "http://localhost:8788");
  const timer = setTimeout(() => {
    sayOut(`FAIL  nothing finished in ${String(RUN_MS / 1000)} s`);
    process.exit(1);
  }, RUN_MS);
  let code = 1;
  try {
    await runSession(base);
    sayOut("try-client: a whole session passed.");
    code = 0;
  } catch (error) {
    const other = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
    sayOut(`FAIL  ${error instanceof TryError ? error.message : other}`);
  }
  clearTimeout(timer);
  // Because a socket or a keep-alive connection left open would hold the process.
  process.exit(code);
}
