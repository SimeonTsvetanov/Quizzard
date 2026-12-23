# quizmage-agents — runbook

The relay of "Connect an assistant" (docs/agents/SPEC.md §4, PLAN AG-06): one Cloudflare Worker with the Durable
Objects `Device` (one per device: the open app's socket and its tool list) and `Desk` (one: pairing codes, the sign-in's
records, the day's counts). An assistant's MCP calls come in at `https://agents.quizmage.com/mcp` and go to the Quiz
creator that is open on the person's device; nothing of a quiz is stored or logged here. It has its own workflow,
`.github/workflows/agents.yml`, apart from the site's CI and Deploy and from the rooms' workflow.

**Nothing is deployed yet.** The first deploy is Moni's step (below).

## Routes
| Route | For | What |
|---|---|---|
| `GET /link?device=<SHA-256 of the device key>` | the site (`ORIGINS`) | the open app's WebSocket; the key itself travels in the `hello` frame |
| `POST /link/code` `{ v, key }` | the site | a pairing code: 8 characters, 10 minutes, one sign-in → `201 { code, until }` |
| `POST /link/forget` `{ v, key }` | the site | "Disconnect": ends every assistant's sign-in for the device, its code and its link |
| `GET /.well-known/oauth-protected-resource/mcp`, `GET /.well-known/oauth-authorization-server` | assistants | discovery (the sign-in library) |
| `POST /oauth/register`, `POST /oauth/token` | assistants | client registration (RFC 7591) and tokens, refresh included |
| `GET`/`POST /authorize` | a person's browser | our page: who asks, and a field for the code |
| `POST /mcp` | assistants, with a bearer token | MCP (Streamable HTTP, 2026-07-28 and 2025-era clients); `GET`/`DELETE` → 405; a browser `Origin` not in `MCP_ORIGINS` → 403 |

Anything else is 404; no route lists devices.

## What the workflow does
- **Every push** to `main` or `claude/**` that touches `services/agents/**`, `miniapps/quiz/packages/agent-link/**`,
  `services/rooms/wrangler.jsonc` (its caps are part of the shared day) or the workflow only **tests**: frozen-lockfile
  install, the config guard (`pnpm --filter quizmage-agents check-config`), ESLint, `pnpm agents:typecheck`,
  `pnpm agents:test` (workerd; then one session with every cap off; then the scripts in Node) and
  `wrangler deploy --dry-run` (builds the bundle, uploads nothing).
- **A deploy** runs only when asked for, after the tests, and only in `SimeonTsvetanov/Quizzard`: a push whose **head**
  commit message contains `[deploy agents]`, or Actions → Agents → Run workflow with **deploy** ticked. It runs in the
  GitHub environment `rooms` (the same reviewer and secrets as the room server: `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`), then the smoke test (`pnpm agents:smoke`) against `https://agents.quizmage.com`: discovery
  answers, `/mcp` refuses what it must, the sign-in page is ours. The smoke test writes nothing at the relay.

## The config guard (`scripts/check-config.ts`)
Fails the test job and the deploy job when:
- `routes` is not exactly the approved custom domain `agents.quizmage.com`, or any other `route`, `routes` or
  `custom_domain` key stands at any depth; `workers_dev` or `preview_urls` is not `false`; `vars.PUBLIC_URL` is not
  `https://agents.quizmage.com`; invocation logs are not off;
- a limit is missing, or neither a whole number nor "off";
- **both Workers' days together** pass the plan: it reads `services/rooms/wrangler.jsonc` too (and changes nothing
  there) and adds the rooms' reserved rows (`ROOMS_PER_DAY` × 1,007) to `ROWS_PER_DAY`, and a full day of rooms' requests
  to `LINKS_PER_DAY` × a link's cost + `CALLS_PER_DAY` × a call's cost, against `PLAN_DAILY_ROWS` and
  `PLAN_DAILY_REQUESTS`. The costs are in `scripts/cost.ts`, and `test/measure.test.ts` fails when a session costs more.

## Changing or removing a limit
All in `wrangler.jsonc` `vars`, read by `src/caps.ts`; each is a whole number from 0 up, or `"off"`.

| Variable | Now | What it bounds |
|---|---|---|
| `ROWS_PER_DAY` | 9000 | every SQLite row the relay writes a UTC day; past it no new sign-in, code or link (open links and signed-in assistants go on). The rooms reserve 90,630 of the account's 100,000 |
| `LINKS_PER_DAY` | 300 | app sockets taken a day, all devices |
| `CALLS_PER_DAY` | 10000 | calls and tool lists passed to open apps a day, all devices |
| `CALLS_PER_LINK` | 2000 | the same for one device |
| `CODE_TRIES` | 5 | wrong codes one address may type in 10 minutes |
| `RATE_LIMITS` | on | the per-minute `ratelimits` bindings (LINK, CODE, AUTHORIZE, REGISTER, MCP) |
| `PLAN_DAILY_ROWS`, `PLAN_DAILY_REQUESTS` | 100000 | what the plan allows; only the guard reads them. `"off"` on a paid plan |

On a paid plan: set the two `PLAN_*` to `"off"`, then raise or switch off the others. Raising `ROOMS_PER_DAY` in
`services/rooms/wrangler.jsonc` leaves the relay fewer rows: the guard then fails here until `ROWS_PER_DAY` is lowered.

Not in any cap (as for the rooms): requests refused at the door — a made-up token (one look at the desk each), a
stranger's page, a rate limit. The per-minute limits slow them; they cannot bound a day.

## What a link, a sign-in and a call cost (measured in workerd, 2026-12-23: `pnpm agents:measure`)
| | Worker requests | Durable Object requests | Rows |
|---|---|---|---|
| The app's link (socket + `hello`) | 1 | 2 (+ 1/20 per frame) | 5 (1 counted + an allowance of 4 for the device's own) |
| A pairing code | 1 | 1 | 2 |
| An assistant's sign-in (register, page, code, token) | 4 (+ 2 discovery) | 14 | 14 |
| One call or tool list | 1 | 2.09 | 0.04 (one row per block of 25) |
| A token refresh (hourly while in use) | 1 | 4 | 4 |

## The first deploy — Moni's steps
1. Nothing to create by hand: no KV namespace, no secret. The sign-in library's records live in the `Desk` Durable
   Object (`src/kv.ts`). The existing `CLOUDFLARE_API_TOKEN` needs what the room server's deploy needs (Workers Scripts:
   Edit; and, for the custom domain, the zone's Workers Routes: Edit — the same as for `rooms.quizmage.com`).
2. Push a commit that touches `services/agents/**` with `[deploy agents]` in its message (or run the workflow with
   **deploy** ticked) and approve it in the `rooms` environment.
3. Cloudflare then makes: the Worker `quizmage-agents`; the Durable Object classes `Device` and `Desk` (SQLite); five
   rate-limit namespaces (`2001`–`2005`); the Worker Custom Domain `agents.quizmage.com` — one new proxied DNS record
   `agents` in the zone `quizmage.com` and its certificate. Nothing else is touched.
4. Then, by hand, the two things no test here can do: add `https://agents.quizmage.com/mcp` as a custom connector in
   Claude and in ChatGPT and sign in with a code from the app (docs/agents/STACK.md "Not verified").

## Trying it locally
```
pnpm agents:dev                               # wrangler dev on http://localhost:8788; its storage under $TMPDIR
node services/agents/scripts/try-client.ts    # a whole session: the official MCP client SDK ↔ the relay ↔ the real tools
AGENTS_URL=http://localhost:8788 pnpm agents:smoke
```
`agents:dev` tells wrangler that the Worker is reached at `localhost:8788` (`--local-upstream`, `PUBLIC_URL`): with a
custom domain in `routes` wrangler would otherwise hand the Worker requests for `agents.quizmage.com`, and the sign-in's
addresses would point there. `try-client.ts` plays both ends: the app's side is the real catalogue (`agent-tools`) over its fake workspace behind a
real socket; the assistant's side is `@modelcontextprotocol/client` with its own OAuth flow, over the 2025-era protocol
and over 2026-07-28. Only the browser is played by the script.

## Roll back, delete
As the room server (services/rooms/README.md), with `--filter quizmage-agents`: `wrangler rollback`, `wrangler delete`
— from a machine with Moni's own login, never from an agent's session. Deleting the Worker deletes every sign-in: each
assistant must connect again.

## What is kept, and for how long
- `Desk`: pairing codes as SHA-256 with their end (10 minutes; deleted when used or replaced); wrong tries under a
  salted hash of the address (10 minutes; the salt changes daily); the sign-in library's records — clients (90 days for
  a registered one), grants and tokens, hashed or encrypted by the library (access 1 hour, refresh 30 days; expired ones
  are deleted a few at a time as new ones are written); the day's counts.
- `Device`: the app's tool list (names, descriptions, schemas — never a quiz) and the day's count of calls. "Disconnect"
  deletes both and every grant of the device.
- Logs: event names and numbers only (`src/log.ts`); no invocation logs.
