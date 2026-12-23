// The assistant's side of `pnpm e2e:agents`: the official MCP client SDK with its own OAuth flow (discovery,
// registration, PKCE, tokens) against the local relay, and the person at the relay's sign-in page played by `fetch` —
// the parts of services/agents/scripts/try-client.ts a spec needs (`Memory`, `typeCode`), copied because that script
// runs a whole session of its own when it is imported. The app's side is the real app in the browser.
import { Client, type OAuthClientInformationMixed, type OAuthClientMetadata, type OAuthClientProvider, type OAuthDiscoveryState, type OAuthTokens, StreamableHTTPClientTransport, UnauthorizedError } from "@modelcontextprotocol/client";

/** Where the test assistant's sign-in goes back to: nothing listens there, the helper reads the redirect itself. */
const CALLBACK = "http://localhost:53682/callback";

/** The local relay (playwright.agents.config.ts sets the address for the run). */
export const RELAY = process.env["E2E_AGENTS_URL"] ?? "http://localhost:8789";

/** What a tool call came to, as the assistant reads it. */
export interface Answer {
  readonly isError: boolean;
  /** The text parts, joined: the app's sentence, then its data as JSON when it has any. */
  readonly text: string;
  /** The answer's data, when it has any. */
  readonly data: Readonly<Record<string, unknown>> | undefined;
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
    return { client_name: "Quizmage e2e assistant", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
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

/** The person at the sign-in page: opens it, reads the form, types the code; returns what the redirect carries. */
async function typeCode(authorizeUrl: URL, code: string): Promise<URLSearchParams> {
  const page = await fetch(authorizeUrl, { headers: { "Accept-Language": "en" } });
  const html = await page.text();
  if (page.status !== 200) throw new Error(`GET /authorize → ${String(page.status)}`);
  const handle = /name="handle" value="([^"]*)"/.exec(html)?.[1];
  if (handle === undefined) throw new Error("the sign-in page has no form");
  const cookie = page.headers.getSetCookie().map((value) => value.split(";")[0] ?? "").join("; ");
  const posted = await fetch(authorizeUrl, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie }, body: new URLSearchParams({ handle, code, decision: "approve" }) });
  const location = posted.headers.get("Location");
  if (posted.status !== 302 || location === null) throw new Error(`POST /authorize → ${String(posted.status)}`);
  const back = new URL(location).searchParams;
  if (back.get("code") === null || back.get("state") !== authorizeUrl.searchParams.get("state")) throw new Error("the redirect carries no code, or another state");
  return back;
}

/** A signed-in test assistant. */
export interface Assistant {
  /** The names of the tools the relay lists now. */
  tools(): Promise<string[]>;
  /** Calls a tool and reads its answer. */
  call(name: string, input?: Record<string, unknown>): Promise<Answer>;
  /** The status of a plain `tools/list` request with the token the assistant holds: 200 while signed in, 401 once the sign-in ended. */
  status(): Promise<number>;
  close(): Promise<void>;
}

/**
 * Signs a test assistant in at the relay with the code the app shows, the way an MCP client does: it is refused
 * first, sent to the sign-in page, the code is typed there, and the token is fetched.
 * @param code - the pairing code as the app shows it (`ABCD-EFGH`)
 * @throws when a step of the sign-in fails
 */
export async function signIn(code: string): Promise<Assistant> {
  const mcpUrl = new URL("/mcp", RELAY);
  const memory = new Memory();
  const first = new StreamableHTTPClientTransport(mcpUrl, { authProvider: memory });
  const refused = await new Client({ name: "quizmage-e2e", version: "0.1.0" }).connect(first).then(() => null, (error: unknown) => error);
  if (!(refused instanceof UnauthorizedError) || memory.authorizeUrl === null) throw new Error("an assistant without a token was not sent to the sign-in page");
  await first.finishAuth(await typeCode(memory.authorizeUrl, code));
  const client = new Client({ name: "quizmage-e2e", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(mcpUrl, { authProvider: memory }));
  return {
    async tools() {
      return (await client.listTools()).tools.map((tool) => tool.name);
    },
    async call(name, input = {}) {
      const result = await client.callTool({ name, arguments: input });
      const parts: unknown = result.content;
      const text = Array.isArray(parts) ? parts.map((part: unknown) => (typeof part === "object" && part !== null && typeof Reflect.get(part, "text") === "string" ? String(Reflect.get(part, "text")) : "")).join("\n") : "";
      const data: unknown = result.structuredContent;
      // Safe: `structuredContent` is a JSON object when the relay sends one.
      return { isError: result.isError === true, text, data: typeof data === "object" && data !== null ? (data as Readonly<Record<string, unknown>>) : undefined };
    },
    async status() {
      const response = await fetch(mcpUrl, { method: "POST", headers: { Authorization: `Bearer ${memory.tokens()?.access_token ?? ""}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
      await response.body?.cancel();
      return response.status;
    },
    close: () => client.close(),
  };
}
