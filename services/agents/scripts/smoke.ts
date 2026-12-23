// The relay's smoke test after a deploy (.github/workflows/agents.yml; `pnpm agents:smoke` with `AGENTS_URL`, locally
// `http://localhost:8788` beside `pnpm agents:dev`): what an assistant finds before it signs in, and that the sign-in
// page is ours. It writes nothing at the relay — no client is registered, no code asked — and needs no secret.
// Prints step names and statuses only. Exit code 0 or 1.

/** A freshly attached custom domain can answer with Cloudflare's own page for a little while: tries, and the pause. */
const TRIES = 6;
const PAUSE_MS = 5_000;
const RUN_MS = 120_000;
const USER_AGENT = "quizmage-agents-smoke";

/** A step that failed, with what to print. */
class SmokeError extends Error {}

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

function check(isRight: boolean, step: string, got: string): void {
  if (!isRight) throw new SmokeError(`${step} → ${got}`);
  say(`pass  ${step} → ${got}`);
}

function readBase(text: string | undefined): URL | null {
  if (text === undefined || !URL.canParse(text)) return null;
  const url = new URL(text);
  return (url.protocol === "https:" || url.protocol === "http:") && url.pathname === "/" ? url : null;
}

function ask(base: URL, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(new URL(path, base), { redirect: "manual", ...init, headers: { "User-Agent": USER_AGENT, ...(init.headers as Record<string, string> | undefined) } });
}

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? Reflect.get(body, name) : undefined;
}

async function jsonOf(response: Response): Promise<unknown> {
  // Because a body that is not JSON is a failed step, reported by the check that reads a field of it.
  return response.json().catch(() => null);
}

const RPC = { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) };

/** The first answer of the Worker itself: a 401 from /mcp, waited for while the domain settles. */
async function firstAnswer(base: URL): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await ask(base, "/mcp", RPC).catch(() => null);
    if (response?.status === 401) return response;
    if (attempt >= TRIES) throw new SmokeError(`POST /mcp without a token → ${response === null ? "no answer" : String(response.status)}, not 401`);
    say(`wait  POST /mcp → ${response === null ? "no answer" : String(response.status)}; try ${String(attempt + 1)} of ${String(TRIES)}`);
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

async function run(base: URL): Promise<void> {
  const origin = base.origin;
  const challenge = (await firstAnswer(base)).headers.get("WWW-Authenticate") ?? "";
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge)?.[1] ?? "";
  check(challenge.startsWith("Bearer ") && metadataUrl === `${origin}/.well-known/oauth-protected-resource/mcp`, "POST /mcp without a token", "401 with resource_metadata on this origin");

  const resource = await ask(base, "/.well-known/oauth-protected-resource/mcp");
  const resourceBody = await jsonOf(resource);
  const servers = field(resourceBody, "authorization_servers");
  check(resource.status === 200 && field(resourceBody, "resource") === `${origin}/mcp` && Array.isArray(servers) && servers[0] === origin, "resource metadata", `${String(resource.status)}, resource = this origin + /mcp`);

  const server = await ask(base, "/.well-known/oauth-authorization-server");
  const serverBody = await jsonOf(server);
  const methods = field(serverBody, "code_challenge_methods_supported");
  const auth = field(serverBody, "token_endpoint_auth_methods_supported");
  const isWhole =
    server.status === 200 && field(serverBody, "issuer") === origin && field(serverBody, "authorization_endpoint") === `${origin}/authorize` && field(serverBody, "token_endpoint") === `${origin}/oauth/token` &&
    field(serverBody, "registration_endpoint") === `${origin}/oauth/register` && Array.isArray(methods) && methods.includes("S256") && Array.isArray(auth) && auth.includes("none") && field(serverBody, "client_id_metadata_document_supported") === true;
  check(isWhole, "authorization server metadata", `${String(server.status)}, endpoints on this origin, S256, public clients, registration and client-id metadata documents`);

  const get = await ask(base, "/mcp");
  check(get.status === 405, "GET /mcp", String(get.status));
  const beside = await ask(base, "/mcp/anything", RPC);
  check(beside.status === 404, "POST /mcp/anything (only /mcp is the endpoint)", String(beside.status));
  // Where the relay lives at https, every answer tells the browser to keep to it. (Locally it lives at http.)
  if (base.protocol === "https:") check((get.headers.get("Strict-Transport-Security") ?? "").startsWith("max-age="), "Strict-Transport-Security", "on the answer");
  const stranger = await ask(base, "/mcp", { ...RPC, headers: { ...RPC.headers, Origin: "https://example.com" } });
  check(stranger.status === 403, "POST /mcp from a page that is not listed", String(stranger.status));

  // A request with a client nobody registered: our page answers, redirects nowhere, and carries its policy.
  const page = await ask(base, `/authorize?${new URLSearchParams({ response_type: "code", client_id: "smoke-no-such-client", redirect_uri: "https://example.com/callback", code_challenge: "x".repeat(43), code_challenge_method: "S256", state: "smoke" }).toString()}`, { headers: { "Accept-Language": "en" } });
  const html = await page.text();
  const policy = page.headers.get("Content-Security-Policy") ?? "";
  check(page.status === 400 && page.headers.get("Location") === null && html.includes("<title>This sign-in request cannot be used</title>") && policy.startsWith("default-src 'none'") && policy.includes("frame-ancestors 'none'") && !/<script/i.test(html), "GET /authorize for an unknown client", `${String(page.status)}, our page under its policy, no redirect`);

  // A form posted from another site is refused before anything is read of it: no code is looked at, nothing counted.
  const crossed = await ask(base, "/authorize", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "Sec-Fetch-Site": "cross-site" }, body: "handle=smoke&code=AAAAAAAA&decision=approve" });
  check(crossed.status === 403 && crossed.headers.get("Location") === null, "POST /authorize from another site", String(crossed.status));

  const link = await ask(base, `/link?device=${"A".repeat(43)}`, { headers: { Origin: "https://example.com" } });
  check(link.status === 403, "GET /link from a page that is not listed", String(link.status));
  const code = await ask(base, "/link/code", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  check(code.status === 403, "POST /link/code without an origin", String(code.status));
}

const base = readBase(process.env["AGENTS_URL"]);
const timer = setTimeout(() => {
  say(`FAIL  nothing finished in ${String(RUN_MS / 1000)} s`);
  process.exit(1);
}, RUN_MS);
let exitCode = 1;
try {
  if (base === null) throw new SmokeError("AGENTS_URL must be the relay's origin, like https://agents.quizmage.com");
  await run(base);
  say("smoke: the relay answers.");
  exitCode = 0;
} catch (error) {
  // Only a step's own words or an error's kind: a message of the runtime's could repeat an address.
  const name = error instanceof Error ? error.name : "unknown error";
  say(`FAIL  ${error instanceof SmokeError ? error.message : name}`);
}
clearTimeout(timer);
process.exit(exitCode);
