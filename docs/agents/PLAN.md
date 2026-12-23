# Agents — PLAN (step 1: an assistant makes and changes quizzes)

Status: **approved to start by Moni on 2026-12-23** (SPEC §7 answered "as recommended"; DECISIONS). Spec:
[SPEC.md](SPEC.md). Facts: [STACK.md](STACK.md). Steps 2 (media) and 3 (quizmaster) get plans of their own.
Each task ends green (`pnpm verify`) and deployable. One builder per task, a code review at each gate (G).

## 0. Moni's own steps
- **Approve each deploy of the relay** in GitHub (the same reviewer step as the rooms). The first one creates
  `agents.quizmage.com` (a Worker Custom Domain: Cloudflare makes that one DNS record and certificate itself; no
  existing record is touched). **No KV namespace** (AG-06, 2026-12-23): the sign-in's records live in the relay's own
  Durable Object, so there is nothing to create by hand and no new permission on the token; what a deploy creates is
  listed in `services/agents/README.md`. Before the first deploy the `rooms` environment's reviewer rule must be on.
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
5. **Nothing of a quiz is stored or logged on the server.** A test sends a marked quiz text through the relay and
   searches the Durable Object's storage and the logs for the mark.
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
| **AG-07** | The app's side of door B: socket while connected, quiet reconnect, version mismatch, the code on the sheet, CSP. | e2e against the local relay (as `e2e:online`): an MCP client script connects with the code and makes a quiz in the open app. |
| **G2** | Reviews: `code-reviewer`, `security-auditor` (the relay and the sign-in), `silent-failure-hunter`. | Findings fixed. |
| **AG-08** | Legal and public texts: `privacy.md`, `ai-notice.md`, FAQ, `llms.txt`, `service.json`, the SEO test; `legal-reviewer`; lawyer list. | `compliance-check` and `docs:check` green. |
| **AG-09** | User docs: "Connect an assistant" how-to (Claude, ChatGPT, Opera/Chrome), pictures; Help in the app. | `docs-writer`; `docs:images` green. |
| **AG-10** | Release as beta behind the switch: first deploy of the relay (Moni approves), site release, smoke with a real MCP client script against the live relay. | SPEC §8 except Moni's own try. |
| **AG-11** | After Moni's try: fixes, then the origin-trial token and the decision to switch it on for everyone. | Moni says so. |

## 2. Order and size
AG-01 → AG-02 → AG-03 → G1 → AG-04 (door A can be released alone here, behind the switch) → AG-05 → AG-06 → AG-07
→ G2 → AG-08 → AG-09 → AG-10 → AG-11. AG-05/06 can start beside AG-02/03 (other folders).
Size: AG-01–04 about three working days; AG-05–07 about four; reviews, texts and release about two.

## 3. The day's budget (measured in AG-06 on 2026-12-23, in workerd: `pnpm agents:measure`)
| | Worker requests | Durable Object requests | Rows written |
|---|---|---|---|
| The app's link (socket, `hello`) | 1 | 2 | 5 (1 + an allowance of 4 for the device's own) |
| A pairing code | 1 | 1 | 2 |
| An assistant's sign-in | 4 (+ 2 discovery) | 14 | 14 |
| One call or tool list | 1 | 2.09 | 0.04 |
| A token refresh (hourly while in use) | 1 | 4 | 4 |

A call is **two** Durable Object requests, not one: the token's record is read from the desk, then the device is
asked (plus the app's answer at 1/20 and a block of calls at 1/25). A session of 60 calls is about 70 Worker and 145
Durable Object requests and about 25 rows; 50 such people a day about 3,500 / 7,300 / 1,250.
The first caps of this plan (300 connections × 2,000 calls) did **not** fit the free plan beside the rooms: 600,000
calls a day. The caps as built (`services/agents/wrangler.jsonc`, each a number or "off"):
`ROWS_PER_DAY` 9,000 (a hard budget kept in the desk: the rooms reserve 90,630 of 100,000) · `LINKS_PER_DAY` 300 ·
`CALLS_PER_DAY` 10,000 for everyone · `CALLS_PER_LINK` 2,000 per device · `CODE_TRIES` 5.
`check-config` adds both Workers' days: rows 90,630 + 9,000 = 99,630; Worker requests 8,190 (90 games × 91) + 2,400
+ 10,000 = 20,590; Durable Object requests 36,990 (90 × 411) + 7,200 + 22,000 = 66,190 — each under 100,000. It fails
when a cap of either service moves the sum past the plan. Not in any cap, as for the rooms: requests refused at the
door (a made-up token costs one look at the desk); per-minute rate limits slow them.

## 4. Risks
- **Sign-in differences between clients** (Claude, ChatGPT; client registration by CIMD or DCR): tested in AG-06
  with the MCP inspector and in AG-10 with real Claude; the code-as-argument fallback stays possible (SPEC §4b).
- **WebMCP changes again:** one adapter file, a test in the shape of the day; a broken door A never breaks the app.
- **An assistant floods the app with calls:** per-connection rate limit in `agent-link`, the app applies calls one
  at a time.
- **Prompt injection through quiz text** (a quiz file from someone else): user text is marked untrusted; removing
  things asks the person; tools cannot reach anything outside the Quiz creator.
- **Free plan shared with the rooms:** fence 4; the relay's cap is cut first, never the rooms'.
