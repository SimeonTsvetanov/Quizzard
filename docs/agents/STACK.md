# Agents — STACK

Read on **2026-12-23** from primary sources. Each page's own date is in brackets. Versions are from `npm view` on
2026-12-23. Nothing was installed, deployed or changed. "Not verified" items are listed at the end: check them again
before the task that depends on them.

## WebMCP (door A)
- **Status:** "Draft Community Group Report, 22 December 2026", Web Machine Learning Community Group; "not a W3C
  Standard nor on the W3C Standards Track". Editors from Microsoft and Google. [W1]
- **Chrome ships** `document.modelContext` (secure contexts): `registerTool(tool, { signal, exposedTo })` returning a
  Promise (151), `getTools()`, `executeTool()`, `waitForToolsUntil()` (160). Tool: `name`, `description`,
  `inputSchema` (JSON Schema), `outputSchema` (159), `execute(input, { signal })`, `annotations`: `readOnlyHint`,
  `untrustedContentHint` (149), `consequentialHint` (154), `debugging` (156). [W2, updated 2026-11-26]
- **Removed along the way:** `provideContext`/`clearContext` (147), `unregisterTool` → `AbortSignal` (148),
  `navigator.modelContext` deprecated 150, removed 152. Chrome 160 reaches Stable on 2027-01-05. [W3, 2026-12-14]
  The spec's README still shows `window.toolManager.registerTool()`; Chrome's changelog does not. Follow Chrome.
- **Declarative forms** (`toolname`, `tooldescription`, `toolautosubmit`, `SubmitEvent.agentInvoked`,
  `respondWith`): in Chrome, "not part of the specification at this time". Not used here. [W1, W4]
- **Availability:** Chrome origin trial from 149 (announced 2026-06-09) [W5]; local flag
  `chrome://flags/#enable-webmcp-testing`; Edge origin trial from 150 (per the group's implementation status; the
  Microsoft page was not reachable) [W6]. Opera: built-in AI calls page tools in Opera One, GX, Air and Neon since
  2026-12-10 [W7]. Mozilla `position: positive` 2026-12-16 [W8]; WebKit `position: oppose` 2026-06-11 [W9].
- **Rules:** cross-origin iframes need `allow="tools"`; default policy `self`. No tool-count limit; recommended
  budgets: description 500 characters, parameter description 150, names 30, output 1.5K. No `requestUserInteraction`
  in the shipped API: confirmation is the agent's or browser's job on `consequentialHint`. [W2, W10]
- **Testing:** DevTools → Application → WebMCP → pick a tool → "Run tool". [W11]
  Playwright's Chromium 158.0.8127.88 (tried 2026-12-23, AG-04): no API by default and none with
  `--enable-features=WebMCPTesting`; `--enable-features=WebMCP` (or `--enable-blink-features=WebMCP`) gives
  `document.modelContext` with `registerTool`, `getTools()`, `executeTool(tool, input)` and the events `toolchange`,
  `toolactivated`, `toolcancel`. A listed tool has `name`, `title`, `description`, `inputSchema`, `annotations`
  (with `debugging`), `window`, `origin`; a second tool of the same name is refused ("Duplicate tool name").
- **Open in the spec:** binary input and output, streaming, service-worker tools (a proposal). [W1, W12]
- **Bridge to desktop MCP clients:** `@mcp-b/webmcp-local-relay` (stdio MCP server, WebSocket on 127.0.0.1:9333, the
  tab must be open, default allows any page: restrict with `--widget-origin`). Not tried; not part of the plan. [W13]

## MCP (door B)
- **Revision 2026-07-28** (before it 2025-11-25): stateless; no `initialize`, no `Mcp-Session-Id`; one POST endpoint
  answering JSON or a per-request SSE stream; headers `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`; servers MUST
  validate `Origin`. Old HTTP+SSE transport and Dynamic Client Registration are deprecated. [M1, M2]
- **Tools:** annotations `title`, `readOnlyHint`, `destructiveHint` (default true), `idempotentHint`,
  `openWorldHint`; results: text, image, audio, resource link, `structuredContent` with optional `outputSchema`,
  `isError`. State across calls = a server-made handle passed as an argument. [M3]
- **Asking the person (elicitation):** the server returns `input_required`; `form` or `url` mode. Claude shows it on
  2026-07-28 connections only. [M4, C3]
- **Authorization is OPTIONAL.** With it: OAuth 2.1 + PKCE, protected resource metadata (RFC 9728), audience check,
  Client ID Metadata Documents preferred; "Access tokens MUST NOT be included in the URI query string". [M5]
- **Security:** never accept a token not issued for this server; a handle is not authentication once authorization
  exists; validate inputs, rate-limit, sanitize outputs. [M6]

## Clients
- **Claude:** custom connector by URL on Free (one), Pro, Max, Ultra, Team, Enterprise; sign-in OAuth, API key or
  "No sign-in"; calls come from Anthropic's cloud for every client, so the server is public HTTPS on 443; secrets in
  the URL are discouraged; OAuth callback `https://claude.ai/api/mcp/auth_callback`. Limits: result about 150,000
  characters, tool timeout 240 s. Directory listing: every tool needs `title` and `readOnlyHint` or
  `destructiveHint`. [C1, C2, C3]
- **Claude Code:** `claude mcp add --transport http <name> <url>`; result 25,000 tokens by default. [C4]
- **ChatGPT:** "Add custom MCP server" on the web; OAuth, no authentication or both; tools without `readOnlyHint` are
  writes and ask for confirmation; the help page names Business and Enterprise/Edu. [O1, O2]
- **Others:** Gemini CLI and VS Code accept Streamable HTTP without OAuth [G1, V1]. n8n's MCP Client Tool node lists
  an SSE endpoint only [N1].

## Cloudflare
- **Build:** `createMcpHandler` from `agents/mcp/server` with `@modelcontextprotocol/server`; stateless; serves
  2026-07-28 and older stateless clients on `/mcp`; set `allowedHostnames` and `allowedOriginHostnames` for a custom
  domain. `McpAgent` is feature-frozen. [F1, 2026-10-27]
- **Versions:** `agents` 0.38.1 · `@modelcontextprotocol/server` 2.6.0 · `@cloudflare/workers-oauth-provider` 1.5.0 ·
  `wrangler` 4.177.0.
- **OAuth library:** `/authorize` is our own page; `completeAuthorization({ userId, props })` takes any value, so a
  pairing id can be the "user"; refresh grant 30 days by default; storage in KV. [F2]
- **Free plan (whole account, shared with `quizmage-rooms`):** Workers 100,000 requests a day, 10 ms CPU a request;
  Durable Objects (SQLite only) 100,000 requests a day (incoming WebSocket messages count 20:1), 13,000 GB-s a day,
  100,000 rows written a day; WebSocket message up to 32 MiB. The rooms reserve 90,630 rows a day. [F3, F4]
- **Hibernating WebSockets:** `ctx.acceptWebSocket()`; memory is lost on hibernation, per-socket data in
  `serializeAttachment`. [F5]

## The relay as built (AG-05/AG-06, checked 2026-12-23)
What was checked on the day the relay was written; where it differs from "Cloudflare" above, this is what the code does.
- **Versions (`npm view`, 2026-12-23):** `@modelcontextprotocol/server` 2.6.0 and `@modelcontextprotocol/client` 2.6.0
  (published 2026-12-17) · `@cloudflare/workers-oauth-provider` 1.5.0 (2026-12-17, no runtime dependencies) · `agents`
  0.38.1 (2026-12-22) · `wrangler` 4.177.0 and `@cloudflare/vitest-plugin` 1.13.2 are the newest; the relay pins the
  room server's 4.173.1 and 1.11.3, so the two Workers build with one toolchain. `@modelcontextprotocol/sdk` 1.32.3 is
  the old one-package line; not used.
- **MCP implementation: the SDK's own handler, not `agents`.** `@modelcontextprotocol/server` 2.6.0 exports
  `createMcpHandler(factory, options)` itself: fetch-shaped, a server built per request (the factory gets the request's
  auth), 2026-07-28 plus 2025-era clients statelessly on one route, GET/DELETE answered 405, a body limit, and
  `originValidationResponse()` for the `Origin` rule. The relay uses that with `McpServer.server.setRequestHandler`
  for `tools/list` and `tools/call` (the tool list is one device's, read at that moment; inputs are checked by the app,
  not by a copy of the schemas). The `agents` package is not installed: it adds nothing the relay needs (16 MB, a large
  peer set, `McpAgent` frozen). So the question "which SDK version does `agents` want" no longer matters.
  Bundle: 1,897 KiB, 370 KiB gzip (`wrangler deploy --dry-run`, 2026-12-23; 1,067 / 224 KiB before the inbox: the
  tool catalogue and the quiz core's draft reader with zod came in, SPEC §4d); no `nodejs_compat` needed. The free
  plan's limit for a Worker is 3 MB gzip.
- **The inbox's storage and crypto (checked 2026-12-23).** Limits of a SQLite-backed Durable Object
  (https://developers.cloudflare.com/durable-objects/platform/limits/, read 2026-12-23): a key and its value
  together at most 8 MB with the synchronous KV API (`ctx.storage.kv`); the largest string, BLOB or row 8 MB; a
  WebSocket message at most 32 MiB; CPU 30 s per request to an object, counted anew for each request or WebSocket
  message. A sealed quiz is at most 349,651 base64url characters (a call's input of at most 262,144 bytes of JSON —
  `CALL_INPUT_MAX_BYTES`; the tools refuse more than 200,000 characters — plus 94 bytes of seal): **one value, no
  chunks**. Billing: a KV `put` or `delete` is a row written, `setAlarm` is one row (the same page and the pricing
  page). WebCrypto in workerd does ECDH P-256 (`generateKey`, `deriveBits`, raw import and export), HKDF-SHA-256 and
  AES-256-GCM: `test/inbox.test.ts` seals in workerd and opens with a pair made in the test; the app opens the same
  format in Chromium (`tests/agents/inbox.spec.ts`) and in Node (`miniapp/test/agent-inbox.test.ts`). workerd's types
  name the `public` field of `deriveBits`' algorithm `$public`; the runtime reads `public` (a cast in `seal.ts`).
  zod runs in workerd as it is (no `eval` setting needed): the same tests read drafts with it.
- **Tried with the official client SDK** (`services/agents/scripts/try-client.ts` against `wrangler dev`): discovery,
  dynamic registration, PKCE, token, `tools/list`, `tools/call`, over 2025-11-25 (the client's default) and over
  2026-07-28 (`versionNegotiation: auto`). A 2025-era request is answered as a one-message event stream, a 2026-07-28
  one as JSON. The MCP inspector (2.20.0) and `@modelcontextprotocol/conformance` (0.2.0) were **not** run: the first
  is a browser tool, the second's server suite expects its own fixture tools.
- **Sign-in records: no KV.** The OAuth library reads and writes `env.OAUTH_KV`, and of that interface only `get`
  (text or JSON), `put` (a text, with `expiration`/`expirationTtl` and `metadata`), `delete` and `list` (prefix, limit,
  cursor). The relay hands it an object with those four methods backed by its `Desk` Durable Object (SQLite): no KV
  namespace to create, no id in the config, no extra permission on the token, a used code or revoked token is gone at
  once, and every row counts against the relay's own day. The whole sign-in runs through it in the tests. This rests
  on the library's use of KV as of 1.5.0: an upgrade must run `test/oauth.test.ts` first.
  For the record, the alternative: wrangler's "automatic provisioning" creates a KV namespace at `wrangler deploy`
  when a binding has no id and writes the id back into the config file — which a CI run would throw away; the page
  does not say whether it is beta or which token permission it needs [F6]. KV's free plan allows 1,000 writes a day.
- **OAuth library facts used [F2, its packaged docs]:** combined `OAuthProvider` (`apiRoute` `/mcp`, our
  `/authorize`); discovery at `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/mcp`;
  401 with `WWW-Authenticate: Bearer … resource_metadata="…"`; dynamic registration (RFC 7591) and client-id metadata
  documents (`clientIdMetadataDocumentEnabled`, which needs the compatibility flag `global_fetch_strictly_public`);
  PKCE S256 only; access token 1 hour, refresh 30 days, a registered client 90 days; consent helpers
  (`beginConsent`/`approveConsent`/`denyConsent`: a one-time handle bound to the browser by a `__Host-` cookie);
  `listUserGrants`/`revokeGrant` for "Disconnect". A client-id metadata document is tested with a mocked `fetch`
  only: the real outbound fetch was not exercised.
- **What Claude needs [C2, read 2026-12-23]:** the 401 challenge with `resource_metadata`; `resource` equal to the
  address the person entered; the first `authorization_servers` entry; a client-id metadata document when the server's
  metadata says `client_id_metadata_document_supported: true` and lists `none` among the token endpoint's auth methods,
  else dynamic registration; PKCE S256; callback `https://claude.ai/api/mcp/auth_callback` (Claude Code: a loopback
  port); refresh with rotation and `invalid_grant`. All of these are in the relay's metadata and tests; **a real Claude
  sign-in has not been done** (nothing is deployed).
- **What ChatGPT needs [O3, read 2026-12-23]:** a client-id metadata document preferred, dynamic registration as the
  alternative; S256 advertised; `resource` sent; public client. Same status: in the metadata, not tried for real.
- **Durable Objects in workerd (tests):** `getByName`, hibernating sockets with `serializeAttachment` (the day's
  call count rides on the app's socket, so a call writes no row), `setWebSocketAutoResponse` for keep-alives,
  `evictDurableObject` — after an eviction the tool list (storage), the socket and the count are all there, and a call
  still reaches the app. A call waits inside the object for the app's answer (at most 30 s); that this keeps the
  object awake and billed for the wait on real Cloudflare is expected but **not measured**.
- **`wrangler dev` with a custom domain in `routes`** hands the Worker requests for that host; the sign-in's issuer
  then points at the real domain. `pnpm agents:dev` passes `--local-upstream localhost:8788` and `PUBLIC_URL`.
- **Measured in workerd (`pnpm agents:measure`):** PLAN §3.

## After the security review (2026-12-23)
- **Rows read are bounded (measured in workerd with the SQL cursor's `rowsRead`):** a write beside 2,000 live records
  reads at most 8 rows (was 4,003: the sweep of ended records had no index), and a list of one device's grants reads
  what it returns (was the whole table: `substr`). The price is in rows written: a record with an end is two rows, the
  record and its entry in the partial index on `expires`. A session went from 21 rows to 36; `scripts/cost.ts` says 40.
- **Duration (GB-s) is now counted, not only "expected".** Cloudflare bills a Durable Object for wall-clock time while
  it runs or is idle but cannot hibernate; an object that is idle and may hibernate is not billed, also before it is
  put to sleep [F11]. A request still being processed prevents hibernation, as does a `setTimeout` [F12]. So a call
  that waits for the app is billed for its whole wait (128 MB: 0.128 GB-s a second), whatever it waits with — the
  relay keeps the timer and caps the waiting: `WAIT_SECONDS_PER_DAY` 20,000 = 2,560 GB-s a day at most, of 13,000.
  A socket waiting for its `hello` and a sign-in waiting for the person hold no timer: one alarm ends them.
  An alarm run is one Durable Object request and setting one is one row written — assumed from the pricing page's
  list ("alarm invocations"), not measured.
- **The sign-in library already caches client-id metadata documents** (Cache API, `workers-oauth-provider:cimd:v2`,
  by the document's own `Cache-Control`): the relay adds no cache of its own. A token request that names its client
  by a web address has its own, lower, per-minute limit (`TOKEN_URL`), because a miss is an outbound fetch.
- **The library reads a registration body up to 1 MiB and its default client life is 90 days**: the Worker refuses a
  body over 8 KB (and a token request over 24 KB) before the library sees it, a `client_name` over 200 characters is
  refused, and a registered client lives 180 days — the refresh token's life (30 until 2026-12-23); the library renews
  a client that is used at half its life. The library puts no upper bound on `refreshTokenTTL`, `refreshTokenIdleTTL`
  or `clientRegistrationTTL` (read in its 1.5.0 `dist`, 2026-12-23).
- **The library's own `console.warn` lines quote a `client_id` address.** From the Worker's start `console.warn` is
  one fixed line (`library-warning`, `src/log.ts`).
- **`approveConsent` uses the page's handle up**, also when the code typed with it is then wrong: the page shown
  again carries a new handle (`beginConsent` with the request the library returned). What it buys: a form is checked
  (this browser's cookie, a page still good) before a code is looked at or a wrong try counted.
- **Seven rate-limit namespaces** now (2001–2007); that the free plan takes that many `ratelimits` bindings is still
  not verified (below).
- **Free plan, rate limiting rules:** 1 rule, counting period 10 s, block 10 s, by IP [F7]. Whether a request such a
  rule blocks counts as a Worker request: PLAN §4.

## Not verified
- Gemini in Chrome calling WebMCP tools for ordinary users; WebMCP in Chrome on Android and in an installed PWA.
- The Chrome origin trial's last version and end date, and whether a meta-tag token is enough.
- Edge's versions and dates on Microsoft's own page.
- ChatGPT custom MCP on Free/Plus/Pro, its limits, and whether it speaks 2026-07-28.
- Whether Claude's phone apps can add a connector or only use one added on the web.
- Tool-count limits in Claude and ChatGPT; any message size limit in the MCP spec.
- What a waiting call really costs in GB-s on Cloudflare: the rule is read [F11][F12] and the wait is capped, the bill
  itself is not measured (workerd has none). The 50 ms a handler in `check-config`'s sum is an estimate.
- That a request blocked by a zone's rate-limiting rule is not counted as a Worker request (PLAN §4): read from two
  pages together, not said in one, not tried.
- A real sign-in from Claude and from ChatGPT against the deployed relay (their callback addresses, their client-id
  metadata documents fetched from the Worker, their refresh behaviour); the `ratelimits` bindings on this plan for
  seven namespaces; how rows are billed for the device's key-value writes (the relay counts an allowance of 4 a link).
- The inbox on the deployed Worker (SPEC §4d): the CPU time of checking a large quiz (200,000 characters) and
  sealing it inside the device object — the limits page gives an object 30 s of CPU a request, but the Workers page
  gives a free plan's HTTP request 10 ms, and which of the two bounds an RPC into an object on the free plan is
  not said in one place and cannot be measured in workerd; the Worker's start-up time with the larger bundle (the
  deploy itself refuses a Worker that starts too slowly); Safari's and Firefox's storing of a non-extractable ECDH
  key in IndexedDB (tried in Chromium and in Node only; a browser that cannot simply has no inbox).
- Whether a browser other than Chrome applies `form-action` to the redirect after the sign-in form (the page allows
  the assistant's callback origin there; without it Chrome blocks the redirect).

## Sources
- [W1] https://webmachinelearning.github.io/webmcp/ · https://github.com/webmachinelearning/webmcp
- [W2] https://developer.chrome.com/docs/ai/webmcp/imperative-api
- [W3] https://developer.chrome.com/docs/ai/webmcp/updates
- [W4] https://developer.chrome.com/docs/ai/webmcp/declarative-api
- [W5] https://developer.chrome.com/blog/ai-webmcp-origin-trial
- [W6] https://github.com/webmachinelearning/webmcp/blob/main/implementation-status.md
- [W7] https://blogs.opera.com/news/2026/12/opera-is-the-first-browser-company-to-let-its-built-in-ai-work-with-websites-ai-tools-through-webmcp/
- [W8] https://github.com/mozilla/standards-positions/issues/1412
- [W9] https://github.com/WebKit/standards-positions/issues/670
- [W10] https://developer.chrome.com/docs/ai/webmcp/best-practices · https://developer.chrome.com/docs/ai/webmcp/secure-tools
- [W11] https://developer.chrome.com/docs/devtools/application/webmcp
- [W12] https://github.com/webmachinelearning/webmcp/blob/main/docs/service-workers.md
- [W13] https://github.com/WebMCP-org/npm-packages
- [M1] https://modelcontextprotocol.io/specification/2026-07-28/changelog
- [M2] https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- [M3] https://modelcontextprotocol.io/specification/2026-07-28/server/tools
- [M4] https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation
- [M5] https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- [M6] https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices
- [C1] https://claude.com/docs/connectors/custom/remote-mcp · https://support.claude.com/en/articles/11175166
- [C2] https://claude.com/docs/connectors/building/authentication · https://claude.com/docs/connectors/building/submission
- [C3] https://claude.com/docs/connectors/building · https://claude.com/docs/connectors/building/elicitation
- [C4] https://code.claude.com/docs/en/mcp
- [O1] https://developers.openai.com/api/docs/guides/developer-mode
- [O2] https://help.openai.com/en/articles/12584461
- [G1] https://geminicli.com/docs/tools/mcp-server/
- [V1] https://code.visualstudio.com/docs/agents/reference/mcp-configuration
- [N1] https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.toolmcp/
- [F1] https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/
- [F2] https://github.com/cloudflare/workers-oauth-provider
- [F3] https://developers.cloudflare.com/workers/platform/limits/
- [F4] https://developers.cloudflare.com/durable-objects/platform/pricing/
- [F5] https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- [F6] https://developers.cloudflare.com/workers/wrangler/configuration/ ("Automatic provisioning")
- [F7] https://developers.cloudflare.com/waf/rate-limiting-rules/ ("Availability": Free — 1 rule, 10 s period, 10 s mitigation; read 2026-12-23)
- [F8] https://developers.cloudflare.com/workers/platform/pricing/ ("Fine Print": "Only requests that hit a Worker will count against your limits and your bill."; read 2026-12-23)
- [F9] https://developers.cloudflare.com/waf/reference/phases/ (custom rules, then rate limiting rules, then managed rules; the page does not name Workers; read 2026-12-23)
- [F10] https://developers.cloudflare.com/workers/platform/spend-management/ (read 2026-12-23)
- [F11] https://developers.cloudflare.com/durable-objects/platform/pricing/ ("Compute billing"; "When does a Durable Object incur duration charges?"; read 2026-12-23)
- [F12] https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/ (the conditions for hibernation; read 2026-12-23)
- [O3] https://developers.openai.com/apps-sdk/build/auth
