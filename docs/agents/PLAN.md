# Agents — PLAN (step 1: an assistant makes and changes quizzes)

Status: **approved to start by Moni on 2026-12-23** (SPEC §7 answered "as recommended"; DECISIONS). Spec:
[SPEC.md](SPEC.md). Facts: [STACK.md](STACK.md). Steps 2 (media) and 3 (quizmaster) get plans of their own.
Each task ends green (`pnpm verify`) and deployable. One builder per task, a code review at each gate (G).

## 0. Moni's own steps
- **Approve each deploy of the relay** in GitHub (the same reviewer step as the rooms). The first one creates
  `agents.quizmage.com` (a Worker Custom Domain: Cloudflare makes that one DNS record and certificate itself; no
  existing record is touched). **No KV namespace** (AG-06, 2026-12-23): the sign-in's records live in the relay's own
  Durable Object, so there is nothing to create by hand and no new permission on the token; what a deploy creates is
  listed in `services/agents/README.md`. **Before the first deploy, in GitHub** (the security review of 2026-12-23;
  only the owner can): Settings → Environments → `rooms` → **Required reviewers** on (himself), and **Deployment
  branches and tags** = "Selected branches": `main` only. The workflow also deploys from `main` alone
  (`github.ref == 'refs/heads/main'`), but the environment is what holds the Cloudflare token: without these two
  settings any branch that can change a workflow file could ask for it.
- **Decide how the account is kept from a flood** (§4, "Anonymous floods"): one free rate-limiting rule on the
  `quizmage.com` zone, or the paid plan with a spending limit. Until then the relay shares the free plan's 100,000
  Worker requests a day with the rooms and has nothing in front of it.
- **After the first deploy, by hand** (no test can do it): add `https://agents.quizmage.com/mcp` as a custom connector
  in Claude (and ChatGPT) and sign in with a code from the app.
- **Chrome's WebMCP origin trial** (before AG-09 is released, not before): sign in at
  developer.chrome.com/origintrials with his Google account → "WebMCP" → Register → origin `https://quizmage.com` →
  copy the token to the chat (it is public, it goes into the page's HTML). To be renewed when the trial is extended.
- **Try it** on his computer and phone when AG-10 is on the site (SPEC §8), with his own Claude.
- Nothing to buy. Nothing to do before AG-06.

## 0a. The fences
1. **Own folders:** `miniapps/quiz/packages/agent-tools`, `miniapps/quiz/packages/agent-link` (the frames between
   app and relay), `miniapps/quiz/packages/miniapp/src/agent/`, `services/agents`. Existing files change only by
   adding: the creator's mount (one hook), the CSP, `app.config.ts`, legal texts, the workspace lists.
2. **A switch that is off** (`#/quiz?agent=on`, kept per device). With it off: no tool registered, no request to
   the relay, no new byte in the quiz's first open. An e2e asserts all three through a whole normal session.
3. **No existing test edited to pass, no lint rule weakened, no budget raised.** The one test changed on purpose:
   `scripts/seo.test.ts` (llms.txt may now name the MCP door), recorded in DECISIONS with the release.
4. **The rooms are not touched:** no change to `services/rooms`, its workflow or its daily rows. The relay has its
   own workflow, its own `[deploy agents]` marker and its own budget; `check-config` of both services adds up the
   account's day and fails when the sum passes the free plan.
5. **Nothing of a quiz is stored or logged on the server** — except a new quiz waiting in the inbox, sealed to the
   device, at most 7 days (SPEC §4d; Moni, 2026-12-23). A test sends a marked quiz text through the relay and
   searches the Durable Object's storage and the logs for the mark; a second one keeps a marked quiz for a closed
   app and finds only sealed bytes in storage — no mark, plain or base64 — and none in the logs.
6. **Evening rule and markers** as for the rooms: deploys only on purpose, never in the evening.

## 1. Tasks
| Task | What | Done when |
|---|---|---|
| **AG-01** | `agent-tools`: the catalogue of SPEC §4c over a `Workspace` interface; reasons in sentences (R4); hints; JSON Schemas; a fake workspace. Reuses `draft/` for create/add and its problem list. | Unit tests for every tool: the happy path, each refusal, each limit; 90 % lines. |
| **AG-02** | The creator's real `Workspace` (`miniapp/src/agent/`): open quiz through `app.change` + `app.draw`, others through the store (`put` always with media), never a redraw on Play, update hold, `open_in_app`, "ask the person" with today's confirm sheet, Undo toasts. Hook in `mountCreator`, lazy. | e2e: a test page calls tools directly; the change is on screen and survives a reload; typing in a field while a tool runs loses nothing. |
| **AG-03** | The switch and the screen: "Connect an assistant (Beta)" in the creator's menu → a sheet with the two doors, the code, "Disconnect", and the list of what the assistant did. en/bg/de. | e2e and a11y green; with the switch off nothing shows (fence 2). `ux-reviewer` pass. |
| **G1** | Code review of AG-01–03 (`code-reviewer`, `test-analyzer`). | Findings fixed. |
| **AG-04** | Door A: the WebMCP adapter (`document.modelContext`, feature-detected, `AbortSignal`, hints mapped). | Unit test with a fake `modelContext` in today's shape; e2e in Chromium with `--enable-features` or the testing flag if the runner's Chromium has it, else a manual check written down. |
| **AG-05** | `agent-link`: the frames app ⇄ relay (call, result, hello, bye, version), size and rate limits, guards. | Unit and property tests, as `online-core`. |
| **AG-06** | `services/agents`: Worker with `/mcp` (`createMcpHandler`), the pairing Durable Object (hibernating WebSocket, call ⇄ answer by id, 30 s limit), sign-in with a code (`workers-oauth-provider`: our `/authorize` page, the code checked against the waiting app, token bound to the device id), Origin allowlist, rate limits, caps module with "off", `check-config`, workflow `agents.yml` with dry-run. Versions checked again that day. | workerd tests: pairing, a call through, app absent, wrong code, expired code, disconnect ends the token, fence 5; dry-run bundle builds. |
| **AG-07** | The app's side of door B: socket while connected, quiet reconnect, version mismatch, the code on the sheet, CSP. After G2: the app allows each sign-in (SPEC §4b — the question, the row while one waits, the list of assistants with "Disconnect" for one, `bye silent`). | e2e against the local relay (as `e2e:online`): an MCP client script connects with the code and makes a quiz in the open app. |
| **G2** | Reviews: `code-reviewer`, `security-auditor` (the relay and the sign-in), `silent-failure-hunter`. | Findings fixed: the relay's 15 (DECISIONS 2026-12-23) and the app's side of the first — the allow step, played end to end by `pnpm e2e:agents` (the person presses "Let it in"; Refuse ends the token; one of two assistants dropped leaves the other working; before the yes only `quizmage_status`). |
| **AG-08** | Legal and public texts: `privacy.md`, `ai-notice.md`, FAQ, `llms.txt`, `service.json`, the SEO test; `legal-reviewer`; lawyer list. | `compliance-check` and `docs:check` green. |
| **AG-09** | User docs: "Connect an assistant" how-to (Claude, ChatGPT, Opera/Chrome), pictures; Help in the app. | `docs-writer`; `docs:images` green. |
| **AG-10** | Release as beta behind the switch: first deploy of the relay (Moni approves), site release, smoke with a real MCP client script against the live relay. | SPEC §8 except Moni's own try. |
| **AG-11** | After Moni's try: fixes, then the origin-trial token and the decision to switch it on for everyone. | Moni says so. |

## 2. Order and size
AG-01 → AG-02 → AG-03 → G1 → AG-04 (door A can be released alone here, behind the switch) → AG-05 → AG-06 → AG-07
→ G2 → AG-08 → AG-09 → AG-10 → AG-11. AG-05/06 can start beside AG-02/03 (other folders).
Size: AG-01–04 about three working days; AG-05–07 about four; reviews, texts and release about two.

## 3. The day's budget (measured again after the security review, 2026-12-23, in workerd: `pnpm agents:measure`)
| | Worker requests | Durable Object requests | Rows written |
|---|---|---|---|
| The app's link (socket, `hello`) | 1 | 2 | 9 (the day's count 1, the address's and the device's 2, an allowance of 6 for the device's own: tools, counts, the alarm) |
| A pairing code | 1 | 1 | 4 |
| An assistant's sign-in, with the person's `allow` in the app | 4 (+ 2 discovery) | 15 | 23 (an allowance of 4 for the device's own in it) |
| One call or tool list | 1 | 2.09 | 0.04 |
| A token refresh (hourly while in use) | 1 | 5 | 6 |
| A quiz kept for a closed app (§4d; measured 1 / 3 / 5: the sealed quiz, the list, the alarm, 2 at the desk) | 1 | 4 | 5, and 3 more on a later day when it is taken or its 7 days are over |
| A quiz refused closed, or a tool that needs the app | 1 | 2 | 0 |

Rows went up with the review's first finding: every record with an end (a code, a client, a grant, a token) is now
two rows, the record and its entry in an index on `expires` — the price of clearing what is over, and of listing a
device's grants, without reading the whole table (before: a full scan on every write; 4,003 rows read for one write
beside 2,000 records, now at most 8). A whole session is 36 rows (was 21); `check-config` counts 40.

A call is **two** Durable Object requests, not one: the token's record is read from the desk, then the device is
asked (plus the app's answer at 1/20 and a block of calls at 1/25). A session of 60 calls is about 70 Worker and 145
Durable Object requests and about 40 rows; 50 such people a day about 3,500 / 7,300 / 2,000.
The first caps of this plan (300 connections × 2,000 calls) did **not** fit the free plan beside the rooms: 600,000
calls a day. The caps as built (`services/agents/wrangler.jsonc`, each a number or "off"):
`ROWS_PER_DAY` 7,200 (a hard budget kept in the desk: the rooms reserve 90,630 of 100,000, and 1,802 stand beside it
for what devices write when they end by themselves on a later day; at 38 to 40 rows a session it is
reached after about 180 whole sessions, before `LINKS_PER_DAY`; 9,000 and 36 rows until records ended by themselves) · `LINKS_PER_DAY` 300 (an app that reconnects
within ten minutes of a counted link is not counted again, up to 20 times; its rows are) · `CALLS_PER_DAY` 10,000 for
everyone · `CALLS_PER_LINK` 2,000 per device · `CODE_TRIES` 5 — and since the review: `LINKS_PER_ADDRESS` 30 and
`LINKS_PER_DEVICE` 30 a day · `WAIT_SECONDS_PER_DAY` 20,000 (the time calls may keep devices awake waiting for the
app, everyone together; charged when a call is admitted, given back for what it did not use) ·
`REGISTRATIONS_PER_DAY` 200 · `WRONG_CODES_PER_DAY` 500 · since the inbox: `INBOX_PER_DAY` 80 (quizzes kept for
closed apps in a day, everyone together; their 6 rows each come out of `ROWS_PER_DAY`, counted at the desk, and 4
more stand beside it for the day each one goes; 91 would be the most that fits, and no other cap was lowered; 100, 5
and 3 until the review of 2026-12-23 gave a device its own share, `INBOX_PER_DEVICE` 10, whose count is one more row). Each a number or "off"; `check-config` refuses `CODE_TRIES`
or `RATE_LIMITS` "off" and any other `ORIGINS`/`MCP_ORIGINS` in the deployed config.
`check-config` adds both Workers' days: rows 90,630 + 7,200 + 1,800 (300 devices' own ends × 6) + 320 (80 kept
quizzes' ends × 4) + 2 (the desk's alarm) = 99,952; Worker requests 8,190 (90 games × 91) + 2,400
+ 10,000 + 80 = 20,670; Durable Object requests 36,990 (90 × 411) + 8,400 (300 × 28) + 22,000 + 3,000 (the devices' alarms)
+ 320 (80 kept quizzes × 4) + 2 = 70,712 — each under 100,000; and
Durable Object duration 990 (90 games × 11 GB-s, the rooms' own estimate at 50 ms a handler, docs/online/STACK.md) +
2,560 (20,000 s of waiting × 0.128 GB) + 216 (the relay's 33,722 object requests × 50 ms × 0.128, an estimate) +
11 (80 kept quizzes × 1 s of checking and sealing × 0.128, an estimate) =
3,777 GB-s, under 13,000. (Before the inbox: 99,632 rows, 20,590 and 70,392 requests, 3,764 GB-s.) It fails when a cap of either service moves a sum past the plan. Not in any cap, as for the
rooms: requests refused at the door (a made-up token costs one look at the desk); per-minute rate limits slow them
(§4, "Anonymous floods").
**A waiting call keeps its timer** (not an alarm): the Worker's request to the device is itself in flight until the
answer, and an object with a request in flight cannot hibernate whatever the timer is made of. So the wait is capped
instead of hidden: `WAIT_SECONDS_PER_DAY`, a link that lets three calls in a row time out is closed, and a socket
that says no `hello` in ten seconds is closed by an alarm (it holds nothing awake meanwhile).

## 4. Risks
- **Sign-in differences between clients** (Claude, ChatGPT; client registration by CIMD or DCR): tested in AG-06 and
  AG-07 with the official MCP client SDK's own OAuth flow (registration, PKCE, tokens — not the MCP inspector) and
  in AG-10 with real Claude; the code-as-argument fallback stays possible (SPEC §4b).
- **WebMCP changes again:** one adapter file, a test in the shape of the day; a broken door A never breaks the app.
- **An assistant floods the app with calls:** per-connection rate limit in `agent-link`, the app applies calls one
  at a time.
- **Prompt injection through quiz text** (a quiz file from someone else): user text is marked untrusted; removing
  things asks the person; tools cannot reach anything outside the Quiz creator.
- **Free plan shared with the rooms:** fence 4; the relay's cap is cut first, never the rooms'.
- **Anonymous floods can end the account's day — Moni's decision, not yet taken.** Every request that reaches the
  Worker counts against the account's 100,000 Worker requests a day, also one the relay refuses at once (no token, a
  stranger's origin, over a per-minute limit: the limit is asked *inside* the Worker). The caps bound rows, Durable
  Object requests and awake time; nothing in the code can bound requests that only hit the Worker. 100,000 requests are
  about 70 a minute for a day, or a few minutes of a script; when they are used up the rooms' Worker stops answering
  too (Cloudflare error 1027) until 00:00 UTC. The rooms have the same exposure today. Two ways out:
  1. **One free rate-limiting rule on the `quizmage.com` zone** (Security → Security rules → Rate limiting rules): by
     IP, for `agents.quizmage.com` (and the rooms' host), block for the plan's 10 seconds when an address passes N
     requests in 10 seconds. Cloudflare's free plan has exactly **one** such rule, a 10 s period and a 10 s block
     [F7]. Checked 2026-12-23: Workers pricing says "Only requests that hit a Worker will count against your limits and
     your bill" [F8], and the WAF's custom and rate-limiting phases are evaluated before a request is handed on
     [F9]; that a request **blocked** by such a rule does not count as a Worker request is what those two say
     together — Cloudflare's pages do not say it in one sentence, so it is to be confirmed on the first day by
     comparing Security Events with the Worker's request count. It stops one address, not many.
  2. **Workers Paid ($5 a month) with a spending limit**: no daily stop (10 million requests a month included), and
     the limit keeps a flood from becoming a bill [F10]. `PLAN_DAILY_*` then go to "off" or to the new numbers.
  Until one is chosen the risk is accepted as it is for the rooms.
- **A typed code is not the last word** (the security review, finding 5): someone who talks a person into typing
  their code on the attacker's own sign-in page gets a token that reaches nothing until the person also presses
  Allow in the app, which shows the host the sign-in went back to and says when a name was not checked. What is left
  is a person who allows a host they do not know; the question's words are in SPEC §4b (the legal texts follow in
  AG-08).
