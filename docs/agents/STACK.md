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

## Not verified
- Gemini in Chrome calling WebMCP tools for ordinary users; WebMCP in Chrome on Android and in an installed PWA.
- The Chrome origin trial's last version and end date, and whether a meta-tag token is enough.
- Edge's versions and dates on Microsoft's own page.
- ChatGPT custom MCP on Free/Plus/Pro, its limits, and whether it speaks 2026-07-28.
- Whether Claude's phone apps can add a connector or only use one added on the web.
- Tool-count limits in Claude and ChatGPT; any message size limit in the MCP spec.
- That a Durable Object awaiting the app's answer stays awake, and what that costs; the exact
  `@modelcontextprotocol/server` version `agents` 0.38.1 wants (docs say pin 2.3.1, the peer range says ^2.4.0).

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
