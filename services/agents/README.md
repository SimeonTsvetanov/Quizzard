# quizmage-agents — runbook

The relay of "Connect an assistant" (docs/agents/SPEC.md §4, PLAN AG-06): one Cloudflare Worker with the Durable
Objects `Device` (one per device: the open app's socket, its tool list and the sign-ins the person allowed) and `Desk`
(one: pairing codes, the sign-in's records, the day's counts). An assistant's MCP calls come in at `https://agents.quizmage.com/mcp` and go to the Quiz
creator that is open on the person's device; nothing of a quiz is stored or logged here — except, since 2026-12-23, a
new quiz made while the app is closed, kept sealed to the device for at most 7 days ("What is kept" below). It has its own workflow,
`.github/workflows/agents.yml`, apart from the site's CI and Deploy and from the rooms' workflow.

**Deployed since 2026-12-23** at `agents.quizmage.com`. Until 2026-12-24 every deploy waited for Moni's Approve in the `rooms` environment; that day he removed the required reviewer (DECISIONS), so a `[deploy agents]` commit on `main` deploys as soon as the test job passes. Where the text below says "Approve", read "the deploy job".

## Routes
| Route | For | What |
|---|---|---|
| `GET /link?device=<SHA-256 of the device key>` | the site (`ORIGINS`) | the open app's WebSocket; the key itself travels in the `hello` frame, which must come within 10 seconds |
| `POST /link/code` `{ v, key }` | the site | a pairing code: 8 characters, 10 minutes, one sign-in → `201 { code, until }` |
| `POST /link/forget` `{ v, key }` | the site | "Disconnect": ends every assistant's sign-in for the device, its code and its link; works for a key whose app is gone, and twice |
| `GET /.well-known/oauth-protected-resource/mcp`, `GET /.well-known/oauth-authorization-server` | assistants | discovery (the sign-in library) |
| `POST /oauth/register`, `POST /oauth/token` | assistants | client registration (RFC 7591; a body up to 8 KB, a name up to 200 characters, kept 1 day unless a sign-in is completed with it, then 180 days) and tokens, refresh included (a body up to 24 KB) |
| `GET`/`POST /authorize` | a person's browser | our page: the host the sign-in goes back to, what the assistant calls itself, and a field for the code. A form posted from another site (`Sec-Fetch-Site: cross-site`) → 403 |
| `POST /mcp` | assistants, with a bearer token | MCP (Streamable HTTP, 2026-07-28 and 2025-era clients); `GET`/`DELETE` → 405; a browser `Origin` not in `MCP_ORIGINS` → 403 |

Anything else is 404 — `/mcp/…` too; no route lists devices. Every answer carries `Strict-Transport-Security`, and a
request over plain http is refused (403).

## A typed code is not enough: the app allows each sign-in
Since the security review of 2026-12-23. A code typed at `/authorize` makes a sign-in with a random id (`link`), kept
by the device as *waiting*. The relay asks the app — at once when it is open, else at its next `hello` — with the frame
`asking { link, host, name, verified }`: the host the sign-in went back to, the name the assistant gave itself (made
showable: 60 characters, no control or direction characters) and whether that name was read from the assistant's own
web address. Until the app answers `allow { link }` no call is passed on: every call answers, as a tool error, that
the connection is waiting for the person to allow it in Quizmage and to ask them to press "Let it in", and
`quizmage_status` says the same. `refuse { link }` ends the
sign-in's grant; nobody answering ends it after 10 minutes. After `allow` the relay says `linked { host }` and
`links [{ link, host, name, verified, since }]` — the list of allowed sign-ins, sent after every `welcome` and whenever
it changes; `drop { link }` ends one of them. A device keeps at most 8 sign-ins. A token whose sign-in the device does
not know is answered 401 and its grant is ended on sight — which is why "Disconnect" (the device forgets its list
first) cannot lose to a token refresh that is in flight.

## The tool list is the same at every moment
Since the first real try (2026-12-23): an assistant's client asks for `tools/list` once, right after its sign-in — so
before the person pressed "Let it in" — and keeps the answer; `/mcp` is stateless HTTP with one JSON answer per request,
so no `notifications/tools/list_changed` can reach it, and the handshake declares `tools.listChanged: false`. So a
token the device knows is always listed `quizmage_status` and the tools of the app's last `hello` (the device's `tools`
record, which it kept already: no new row) — while the sign-in waits and while the app is closed too. Only a device
whose app never said `hello` lists `quizmage_status` alone. The list is the app's fixed catalogue (names, descriptions,
schemas; sizes checked by `agent-link`), never a quiz. What is gated is `tools/call`:

| The sign-in / the app | `tools/list` | `tools/call` |
|---|---|---|
| waits for the person's yes | status + catalogue | tool error "waiting for the person to allow it … press "Let it in"", nothing sent to the app |
| allowed, app open | status + catalogue | passed to the app |
| allowed, app closed, the device has an inbox key | status + the last catalogue | `get_guide`: the guide · `create_quiz`: checked, sealed, kept ("Saved. It is waiting …") or its problems (also: more than 40 pictures or 20 free clips, `audio`/`video` for an app whose last `hello` offered no `set_media`, five waiting, this device's 10 of the day) · `list_quizzes`: "not open" and how many wait · any other: "This needs Quizmage open …" |
| allowed, app closed, no inbox key (an app before 2026-12-23, a browser that cannot keep the key) | status + the last catalogue | `get_guide`: the guide · any other: tool error "Quizmage is not open on the connected device. …" |
| refused, dropped, timed out, "Disconnect" | 401 | 401 |

## What the workflow does
- **Every push** to `main` or `claude/**` that touches `services/agents/**`, `miniapps/quiz/packages/agent-link/**`,
  `services/rooms/wrangler.jsonc` (its caps are part of the shared day) or the workflow only **tests**: frozen-lockfile
  install, the config guard (`pnpm --filter quizmage-agents check-config`), ESLint, `pnpm agents:typecheck`,
  `pnpm agents:test` (workerd; then one session with every cap off; then the scripts in Node) and
  `wrangler deploy --dry-run` (builds the bundle, uploads nothing).
- **A deploy** runs only when asked for, after the tests, only in `SimeonTsvetanov/Quizzard` and only from `main`: a
  push to `main` whose **head** commit message contains `[deploy agents]`, or Actions → Agents → Run workflow on `main`
  with **deploy** ticked. It runs in the
  GitHub environment `rooms` (the same reviewer and secrets as the room server: `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`), then the smoke test (`pnpm agents:smoke`) against `https://agents.quizmage.com`: discovery
  answers, `/mcp` refuses what it must (and `/mcp/…` is 404), the sign-in page is ours and refuses a form from another
  site, answers carry HSTS. The smoke test writes nothing at the relay.

## The config guard (`scripts/check-config.ts`)
Fails the test job and the deploy job when:
- `routes` is not exactly the approved custom domain `agents.quizmage.com`, or any other `route`, `routes` or
  `custom_domain` key stands at any depth; `workers_dev` or `preview_urls` is not `false`; `vars.PUBLIC_URL` is not
  `https://agents.quizmage.com`; invocation logs are not off;
- a limit is missing, or neither a whole number nor "off"; `CODE_TRIES` is "off" or `RATE_LIMITS` is not "on" (both
  may be off only in the measuring tests); `ORIGINS` is not exactly `https://quizmage.com` or `MCP_ORIGINS` not empty
  (another page that may reach the relay needs the owner's yes and a change to the guard);
- **both Workers' days together** pass the plan: it reads `services/rooms/wrangler.jsonc` too (and changes nothing
  there) and adds the rooms' reserved rows (`ROOMS_PER_DAY` × 1,007) to `ROWS_PER_DAY` and to the rows the desk does not
  count on the day — what devices write when their own alarms end them on a later day (`LINKS_PER_DAY` × 6) and the
  desk's alarm (2), and what a quiz kept for a closed app writes on the day it goes (`INBOX_PER_DAY` × 4): 90,630 + 7,200 + 1,800 + 320 + 2 = 99,952 today — and a full day of rooms' requests
  to `LINKS_PER_DAY` × a link's cost + `CALLS_PER_DAY` × a call's cost + the alarms' own runs, against `PLAN_DAILY_ROWS` and
  `PLAN_DAILY_REQUESTS` (Durable Object requests today: 36,990 + 8,400 + 22,000 + 3,000 + 320 for the kept quizzes + 2 = 70,712); and the time Durable Objects are awake — `WAIT_SECONDS_PER_DAY` × 0.128 GB, the relay's
  handlers at an estimated 50 ms each, and the rooms' own estimate of 11 GB-s a game — against
  `PLAN_DAILY_GB_SECONDS` (13,000). Today: 3,764 GB-s. The costs are in `scripts/cost.ts`, and `test/measure.test.ts`
  fails when a session costs more requests or rows.

## Changing or removing a limit
All in `wrangler.jsonc` `vars`, read by `src/caps.ts`; each is a whole number from 0 up, or `"off"`.

| Variable | Now | What it bounds |
|---|---|---|
| `ROWS_PER_DAY` | 7200 | every SQLite row the relay writes a UTC day and the desk counts (9000 until devices ended by themselves: 1,802 rows now stand beside it, see the guard above); past it no new sign-in, code or link (open links and signed-in assistants go on). The rooms reserve 90,630 of the account's 100,000 |
| `LINKS_PER_DAY` | 300 | app sockets taken a day, all devices. A device's sockets within 10 minutes of a counted one are not counted again (an app that reconnects), up to 20; the same holds for the two limits below |
| `CALLS_PER_DAY` | 10000 | calls and tool lists passed to open apps a day, all devices |
| `CALLS_PER_LINK` | 2000 | the same for one device |
| `LINKS_PER_ADDRESS` | 30 | app sockets one connecting address may take a day (counted under a salted hash) |
| `LINKS_PER_DEVICE` | 30 | links one device may open a day (counted at its `hello`, where the key is shown) |
| `WAIT_SECONDS_PER_DAY` | 20000 | seconds calls may keep devices awake waiting for the app, all devices; charged when a call is admitted (a block of four full waits at a time), given back for what was not used. Past it calls answer "the day's calls are used up" |
| `REGISTRATIONS_PER_DAY` | 200 | clients that may register themselves a day; past it `/oauth/register` → 503 (Claude and ChatGPT name themselves by a web address and never register) |
| `CODE_TRIES` | 5 | wrong codes one address may type in 10 minutes. The guard refuses "off" |
| `WRONG_CODES_PER_DAY` | 500 | wrong codes everyone together may type a day; past it no code is looked at until 00:00 UTC |
| `INBOX_PER_DAY` | 80 | new quizzes kept for closed apps a day, everyone together (SPEC §4d); past it `create_quiz` with the app closed answers that today's free limit is reached. Only a quiz that is kept is counted. Each also takes 6 of `ROWS_PER_DAY`. 91 is the most the guard accepts beside today's other caps (100 until a device had its own share: its count is one more row a quiz) |
| `INBOX_PER_DEVICE` | 10 | one device's share of them a day, so that no device uses up everyone's day; past it the assistant is told to open Quizmage or try tomorrow |
| `RATE_LIMITS` | on | the per-minute `ratelimits` bindings (LINK, CODE, AUTHORIZE, REGISTER 10, MCP, TOKEN 60, TOKEN_URL 20 — the last for token requests that name their client by a web address). The guard refuses "off" |
| `PLAN_DAILY_ROWS`, `PLAN_DAILY_REQUESTS`, `PLAN_DAILY_GB_SECONDS` | 100000, 100000, 13000 | what the plan allows; only the guard reads them. `"off"` on a paid plan |

Not a variable: a link that sends more frames than it was asked for and 20 more is closed (4002), as is one that lets
three calls in a row time out (`bye silent`).

On a paid plan: set the three `PLAN_*` to `"off"`, then raise or switch off the others. Raising `ROOMS_PER_DAY` in
`services/rooms/wrangler.jsonc` leaves the relay fewer rows: the guard then fails here until `ROWS_PER_DAY` is lowered.

Not in any cap (as for the rooms): requests refused at the door — a made-up token (one look at the desk each), a
stranger's page, a rate limit. The per-minute limits slow them; they cannot bound a day, and each still counts as one
of the account's 100,000 Worker requests. What to put in front of the Worker is Moni's decision: docs/agents/PLAN.md §4,
"Anonymous floods".

## What a link, a sign-in and a call cost (measured in workerd, 2026-12-23 after the review: `pnpm agents:measure`)
| | Worker requests | Durable Object requests | Rows |
|---|---|---|---|
| The app's link (socket + `hello`) | 1 | 2 (+ 1/20 per frame; + a list and one record per allowed sign-in when the app connects again: 2 for one) | 10 (3 counted + an allowance of 7 for the device's own) |
| A pairing code | 1 | 1 | 4 |
| An assistant's sign-in (register, page, code, token) and the app's `allow` | 4 (+ 2 discovery) | 15 | 24 (an allowance of 5 for the device's own in it) |
| One call or tool list | 1 | 2.09 | 0.04 (one row per block of 25) |
| A token refresh (hourly while in use) | 1 | 5 | 6 |
| A quiz kept for a closed app (measured: 1 / 3 / 5) | 1 | 4 | 5 (the sealed quiz, the list, the alarm, 2 at the desk); 3 more on the day it is taken or expires |
| A quiz refused, or another tool, with the app closed | 1 | 2 | 0 |

A record with an end is two rows: itself and its entry in the index on `expires`, which is what keeps a write from
reading the whole table. Not in the table, because it happens on a later day: a device's alarm that looks at its own
record (about once in 180 days) is 1 Durable Object request, a list and one record per allowed sign-in, and up to 6
rows when it deletes the record (`scripts/cost.ts` `deviceEndRows`, an estimate: workerd has no bill).

## The first deploy — Moni's steps
1. Nothing to create by hand: no KV namespace, no secret. The sign-in library's records live in the `Desk` Durable
   Object (`src/kv.ts`). The existing `CLOUDFLARE_API_TOKEN` needs what the room server's deploy needs (Workers Scripts:
   Edit; and, for the custom domain, the zone's Workers Routes: Edit — the same as for `rooms.quizmage.com`).
   **In GitHub first** (Settings → Environments → `rooms`): Required reviewers on, Deployment branches = `main` only.
2. Push a commit that touches `services/agents/**` with `[deploy agents]` in its message (or run the workflow with
   **deploy** ticked), on `main`, and approve it in the `rooms` environment.
3. Cloudflare then makes: the Worker `quizmage-agents`; the Durable Object classes `Device` and `Desk` (SQLite); seven
   rate-limit namespaces (`2001`–`2007`); the Worker Custom Domain `agents.quizmage.com` — one new proxied DNS record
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
and over 2026-07-28. The browser is played by the script, and the person in the app: it checks that before the app
allows the sign-in the token is listed all the tools and can call none (the app runs nothing), then allows it; and
that the list stays whole when the app closes; then, with the app closed, that the guide is served, a wrong quiz gets
its problems, a good one is kept and counted by the status tool, and that the app — opened again with the same key and
the same inbox pair (`scripts/try-inbox.ts`) — is handed the sealed quiz, opens it, reads it again and answers `took`. `runSession(base, { decide })` is exported so that a test
can answer otherwise (`"refuse"`: the token must then be 401).

## Order of a release with a new frame field
The deployed relay reads frames strictly: a `hello` with a field it does not know is refused. The inbox added
`inboxKey` to `hello`, so **the relay is deployed before the site** that sends it (an app of before sends no key, is
answered as before and gets no `inbox` frame; it also ignores a relay frame it does not know). The same order holds
for any later field the app sends. A field the RELAY adds goes the other way round: since the review of 2026-12-23
an `inbox` item also carries `link` and `host`, and an app reads frames as strictly — so **the site that knows
them is deployed before the relay that sends them** (an app built before them would refuse the whole `inbox` frame;
the quiz would wait, and be added by the first newer app within its 7 days). No app and no relay with an inbox was ever
deployed without them (live until 0.79.0: a relay and an app with no inbox at all), so for 0.79.0 the first rule decides:
**the relay first**, then the site. (A `[deploy agents]` commit starts the workflow only when it touches one of the workflow's `paths` — the relay, `agent-link`, the quiz core, `agent-tools`; a marker on a docs-only commit starts nothing, as on 2026-12-25: then run the workflow by hand on `main` with **deploy** ticked.) One push to `main` starts both, and the site does not wait for the relay's Approve:
until the Approve, door B of the new site cannot link (the old relay refuses its `hello`).

## Order of a release that teaches clips (audio and video)
No frame changed, so neither side refuses the other. With the app closed the relay goes by the tool list of that
device's last `hello`, which it kept already: only an app that offered `set_media` is taught `audio` and `video` and has
them taken (`src/closed.ts` `takesClips`). Either order is safe:
- **Relay first, or an app that updates late:** the closed `get_guide` names no clips and `quizmage_status` neither; a
  closed `create_quiz` with `audio` or `video` is refused with `CLIPS_NEED_NEWER` (open Quizmage once, or leave them
  out), nothing is kept and nothing lost. A quiz without them is kept as before. The updated app's next `hello`
  switches it on. With the app open its own guide and reader answer, as always.
- **Site first:** the old relay teaches no clips, but its reader passes over `audio` and `video` without a word and
  seals the input whole, so right ones arrive and work. It knows no limit of 20 free clips: the app holds it itself
  (the rest become files to add). A wrong one would have made the new app drop the quiz: the app now reads such a quiz
  again with each clip asked for in plain words (`miniapp/src/agent/inbox-read.ts`), so the quiz is added.
- **Free video (media PLAN MD-11):** only sentences changed (the bundled guide names `free` in `video`; "free sounds" are
  "free clips"). Prefer the site first: an app of 0.80–0.81 takes such a quiz from a newer relay, but asks the person for
  every free film as a file of their own. A free film that reaches the older relay is taken already.
- **What is left:** two tabs of one browser on different versions share the inbox. A quiz with clips made while the
  newer one was the last to say `hello`, and handed to the older one, is added as text questions.

## Roll back, delete
As the room server (services/rooms/README.md), with `--filter quizmage-agents`: `wrangler rollback`, `wrangler delete`
— from a machine with Moni's own login, never from an agent's session. Deleting the Worker deletes every sign-in: each
assistant must connect again.

## What is kept, and for how long
Everything has an end that needs nobody to come back (storage limitation); each object has one alarm for it.
- `Desk`: pairing codes as SHA-256 with their end (10 minutes; deleted when used or replaced); wrong tries under a
  salted hash of the address (10 minutes; the salt changes daily), and the day's links per address and per device the same way;
  the sign-in library's records — clients (a registered one 1 day until somebody completes a sign-in with it — `UNUSED_CLIENT_SECONDS`, the desk
  writes that end in the place of the library's — then 180 days, renewed by
  the library while it is used), grants and tokens, hashed or encrypted by the library (access 1 hour; a grant and its
  refresh token 180 days from the code's exchange and then **180 days from each refresh**, `refreshTokenIdleTTL`; 30 until 2026-12-23 — and never past 365 days from the sign-in, `SIGN_IN_MAX_SECONDS`: the token callback hands each refresh the smaller of the two and refuses one after the year); the day's counts, and how many quizzes were kept for closed apps that day, in all and for each device under a salted hash (numbers).
  **The desk's alarm** rings at the start of each UTC day while a day's count is kept (and else when the next record
  ends): it deletes the ended day's counts, address hashes and wrong tries, and every code and sign-in record whose
  time is up — at most 500 records a run, then again a minute later. A day's first step does the same, as before.
- `Device`: the tool list of the app's last `hello` (names, descriptions, schemas — never a quiz; kept while the app is closed, because it is what a signed-in assistant is listed), the day's count of calls and of links,
  and the sign-ins (an id, the host it went back to, the name the assistant gave itself, whether that was checked, when;
  a waiting one for 10 minutes; an allowed one until the person drops it, "Disconnect", or **its grant has ended** —
  180 days without a refresh, or revoked: the device compares its list with the library's grants at every `hello` and
  when its alarm rings, and takes out what has no grant; a token the library accepts proves its own grant alive, so a
  call needs no such look). "Disconnect" deletes all of it and every grant of the device. **Without "Disconnect" the
  record ends by itself** (`src/idle.ts`, `DEVICE_IDLE_DAYS` = 180): the device's alarm is never set further away than
  180 days; with an app connected it only sifts the sign-ins; with no socket it waits for the last grant's end; and a
  device with no socket and no sign-in whose app has not connected for 180 days is deleted (`deleteAll`), so the object
  is gone. That is at most 180 days after the app was last connected or, if later, when the last sign-in's grant ended.
  Nothing new is stored for it: the moments are read from the day's count of links and from the app's socket.
- `Device`, the inbox (`src/inbox.ts`, SPEC §4d — the one place where something of a quiz is stored): the public
  inbox key of the app's last `hello` (inside the day's count of links: no row of its own); `inbox`, the list of what
  waits (an id, a moment and the sign-in that made it each); and `inbox:<id>`, one **sealed** quiz each — the `create_quiz` input (text only: files are
  named or described in it, never inside) encrypted to
  that public key (`src/seal.ts`), which nothing on the server can open. At most 5 per device; each is deleted when
  the app answers `took` or `dropped`, 7 days after it was made (the device's alarm), when a `hello` brings another
  key, when the sign-in that made it leaves the device's list (`drop`, `refuse`, pushed out, its grant over), at
  "Disconnect" and with the record. One quiz is kept at a time, the desk is asked last (`takeInbox`: the day's and
  this device's count; given back by `returnInbox` when the sign-in or the key ended meanwhile), and what is over
  is deleted before the list is read (`test/inbox-guard.test.ts`). `test/fence.test.ts` searches storage and logs for a marked quiz and
  finds only sealed bytes.
- Logs: event names and numbers only (`src/log.ts`: for the inbox `inbox-kept`, `-refused`, `-full`, `-day-full`,
  `-device-full`, `-ended`, `-taken`, `-unreadable`, `-expired` and a count); no invocation logs.
