# Play online — STACK (ON-01)

Read on **2026-12-15**. Every fact carries a source tag `[Sn]`; the URLs and each page's own "last updated" date are in
"Sources" at the end. Versions are from `npm view` on 2026-12-15. Nothing was installed, deployed or changed.

## Contradictions and risks (against SPEC §2, §4a and PLAN §0, ON-01, ON-03)
1. **SPEC §2 leaves out the tightest free limit: SQLite rows written, 100,000 a day** (rows read: 5 million a day). Every
   `put`/`INSERT`/`UPDATE`, every delete and every `setAlarm()` is a row written [S1]. One game writes about 1,700–3,400 rows
   (§8), so the day holds **about 29–59 games**, not the ~560 that requests alone would allow.
2. **Over a limit, more than "that call" fails.** Live page: "If you exceed any one of the free tier limits, further operations
   on your Durable Objects may fail with an error"; reset 00:00 UTC [S1]. Rooms already playing break too. Worker requests over
   100,000 a day return Error 1027 [S3]. "No bill" holds: the Free plan is not charged [S1][S29].
3. **O7 "everything is deleted" has two gaps.** (a) An alarm is retried only 6 times (2 s exponential backoff) [S9]; what a
   pending alarm does while the free allowance is exhausted is not documented — the delete must not depend on the alarm alone.
   (b) SQLite objects have point-in-time recovery "to any point in the past 30 days" [S11]; no page says `deleteAll()` purges
   that history. Privacy text (ON-09) cannot say "gone after ten hours" (the room's life since 2026-12-15) before this is answered.
4. **SPEC B5(c) is weaker than written.** Deferral is the default, but `max_delay` is 300 s (max 86,400 s); an object still
   active then is reset and its WebSockets dropped [S7][S5]. A room sleeps 10 s after the last message [S6], so it adopts new
   code **at its next message, mid-game** (sockets stay). A deploy during an evening changes running rooms: storage and
   protocol must stay compatible. Cloudflare's own runtime updates also end WebSockets (20-minute grace) [S3][S15].
5. **PLAN's "Workers test pool for Vitest" was renamed.** `@cloudflare/vitest-pool-workers` (0.23.0) is deprecated ("renamed to
   @cloudflare/vitest-plugin") and peers Vitest `^4.1.0` only — not the repo's Vitest 5.1.1. Use `@cloudflare/vitest-plugin`
   1.11.3 (`^4.1.0 || ^5.0.0`) [S27][S22]. V8 coverage is not supported in it (Istanbul only) [S22]; the repo's
   `coverage.provider: "v8"` cannot cover the Worker project.
6. **PLAN §0 token scope is too narrow.** A deploy that adds the Custom Domain needs *Zone › Workers Routes › Write* on
   `quizmage.com` as well; creating a Worker that does not exist yet needs product-level Workers `Admin` [S18].
7. **PLAN §0 "the one record to add" is not how it works.** A Custom Domain creates its own read-only **proxied** DNS record
   and certificate at deploy; it fails if `rooms` already has a CNAME [S12][S14]. Moni approves a deploy, not a record.
8. **The allowance is the account's.** Anyone hitting `rooms.quizmage.com` (bots, PIN guessers) spends the 100,000 Worker
   requests; Previews and `secret-santa-email` share it [S3][S25]. 100,000 requests = the day gone for everyone.
9. **`new_sqlite_classes` is now the legacy flow.** Current: `exports: { Room: { type: "durable-object", storage: "sqlite" } }`;
   a Worker uses one flow, not both [S10].
10. **Tooling moved.** Docs say "Use `cf` for new projects" (`cf` 1.1.0, `cloudflare.config.ts`); Wrangler stays supported
    and the Vitest plugin and wrangler-action read Wrangler config [S24][S22][S19]. Recommendation: Wrangler now, decision
    recorded. `unstable_dev` and `unstable_startWorker` are deprecated [S23].
11. **Repo policy**: `workerd` has a `postinstall` script; `allowBuilds` lists only esbuild and sharp; `services/*` is not in
    `pnpm-workspace.yaml` [S27, repo files]. Moni's decision before ON-03.
12. **SPEC §2's date is stale, the numbers are not**: Durable Objects pricing page now "Dec 11, 2026", Workers pricing
    2026-12-08; 100,000 / 100,000 / 13,000 GB-s / $5 unchanged [S1][S4]. "28 hours awake" is right (13,000 ÷ 0.128 GB).

## 1. Versions and tools
- `wrangler` **4.173.1** (2026-12-10), MIT OR Apache-2.0, Node ≥ 22.19.0; ships workerd 1.20261208.1, miniflare 5.20261208.1 [S27].
- `@cloudflare/vitest-plugin` **1.11.3** (2026-12-10), MIT; Vitest 5 needs plugin ≥ 1.4.0 [S27][S22]. Compatible with the repo.
- Types: `wrangler types` is recommended (writes `worker-configuration.d.ts` from compatibility date, flags and bindings; run
  it before `tsc`). `@cloudflare/workers-types` 5.20261214.1 stays for libraries; v5 dropped dated entrypoints [S21][S27].
- `compatibility_date`: set to the current date at project start, update now and then with the flags page open; old dates are
  supported forever [S20]. Dates that matter: `deleteAll()` also deletes the alarm from 2026-02-24 [S11]; automatic close
  handshake from 2026-04-07 [S8].
- GitHub Actions: `cloudflare/wrangler-action@v4` (4.1.3, Node 24 runtime; uses the project's Wrangler if installed, infers
  pnpm from the lockfile). Secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` [S19].
- Token, documented minimum [S18]: first deploy = Workers `Admin` (product scope) + Zone › Workers Routes › Write on
  quizmage.com; later code deploys = `Editor` on that Worker, "as long as the deployment does not add, update, or remove"
  the domain. Durable Objects need no permission of their own. The "Edit Cloudflare Workers" template also grants KV, R2, Tail,
  Account Settings Read, User Details/Memberships Read [S18] — more than needed. `Editor` also opens Data Studio (room data).
- Previews: `wrangler preview` (≥ 4.135.0), own URL and own Durable Object namespace per Preview, 100 per Worker on Free.
  Version URLs are not generated for Workers with a Durable Object [S25]. `workers.dev` hosts always run Browser Integrity Check [S30].

## 2. Durable Objects on the Free plan
- Only SQLite-backed classes exist on Free [S1]. Requests 100,000/day (HTTP, RPC sessions, WebSocket messages, alarm
  invocations); duration 13,000 GB-s/day [S1].
- Storage: 5 GB per account (1 GB = 10^9 bytes). Per object the page contradicts itself: table "10 GB", FAQ "1 GB on the Free
  plan" [S2]. Rows read 5 million/day, rows written 100,000/day [S1]. An empty database is about 12 KB [S1].
- Sizes: string, BLOB or row ≤ 8 MB; key + value ≤ 8 MB; SQL statement ≤ 100 KB; 100 bound parameters; 100 columns [S2].
  Read again on 2026-12-27 for the round's answer sheet (EARLIER-ANSWERS §2.3): unchanged; a row of over 2 MB passed in workerd.
- Alarms: no plan restriction on the alarms page; one alarm per object; at-least-once; 6 retries; handler wall time 15 min;
  each `setAlarm()` = 1 row written, each invocation = 1 request [S9][S1][S2]. A scheduled alarm is not among the conditions
  that block hibernation [S6].
- WebSocket billing [S1]: 1 request per connection; **incoming messages 20:1** (100 messages = 5 requests); outgoing messages
  free; incoming protocol pings free. Auto-responses (`setWebSocketAutoResponse`) "will not incur additional wall-clock
  time, and so they will not be charged" — written as a footnote to *duration*; see "Not verified".
- Duration [S1][S6]: billed while running JavaScript, or idle but unable to hibernate; "idle and eligible for hibernation
  are not billed … even before the runtime has hibernated them". Always billed as 128 MB. Hibernation needs: no
  `setTimeout`/`setInterval`, no unfinished I/O or `waitUntil`, no standard WebSocket API (`ws.accept()`), no request running.
- Removing a room: `deleteAll()` (atomic on SQLite) + `deleteAlarm()`; dropping tables is not enough [S11].

## 3. `rooms.quizmage.com`
- Use a **Custom Domain** (`routes: [{ pattern: "rooms.quizmage.com", custom_domain: true }]`): the Worker is the origin,
  Cloudflare creates the DNS record and an Advanced Certificate (no ACM subscription), exact hostname only [S12].
  `wrangler deploy` applies it [S12][S18]. A Route instead needs a proxied DNS record made by hand first [S13].
- The record is "read-only proxied"; proxy status is a per-record setting [S14]. No page read says a Custom Domain changes
  other records (apex, `www`, MX). Deleting the domain leaves the certificate behind [S12].
- WebSockets are "supported on all Cloudflare plans", proxied without configuration. The upgrade request passes the zone's
  WAF, custom and rate limiting rules; messages after the 101 are not inspected [S15].

## 4. Rate limiting on Free
- **Workers Rate Limiting binding**: GA since 2025-09-19 [S16]. `ratelimits: [{ name, namespace_id, simple: { limit, period } }]`,
  period 10 or 60 s only; `env.X.limit({ key })` → `{ success }`. Counts are per Cloudflare location, approximate, eventually
  consistent — "requests can exceed your configured limit"; for a strict limit the docs say use a Durable Object [S16].
  Simulated locally in tests [S22]. IP keys are discouraged (a pub's Wi-Fi is one IP: 12 phones join from it).
- **WAF rate limiting rule** on a Free zone: 1 rule, expression on Path only, counted per IP, period 10 s, block for 10 s [S17].
- **Slow PIN guessing, realistically**: 10^6 PINs. At 10 tries a minute per IP (binding) one IP makes 600 tries an hour: with
  10 open rooms a 0.6 % chance an hour. Many IPs are bounded only by the 100,000 daily requests — spending them all finds one
  of 10 rooms with 63 % chance and takes the service down for the day. So: rate-limit in the Worker before a room object is
  called (each guess that reaches an object is a billed request; "validate requests in your Worker" [S5]), count wrong
  tokens strictly inside the room, and treat the PIN as low-value (a stranger can only add a team the host removes).

## 5. Limits that matter
- CPU: Free = 10 ms per Worker invocation [S3][S4]. Durable Objects table: 30 s per request or message, no plan column [S2].
- Memory 128 MB per isolate; subrequests 50 per request on Free (1,000 to internal services); Worker size 64 MiB; start-up 1 s [S3].
- WebSocket: received message ≤ 32 MiB, else close 1009 [S2][S29]; 32,768 hibernatable sockets per object; ≤ 10 tags of
  ≤ 256 characters; attachment ≤ 16,384 bytes (lost when the socket closes); auto-response pair ≤ 2,048 characters each [S8][S5].
  Read again on 2026-12-27: unchanged; the 32 MiB is "only for received messages", no limit is stated for sent ones.
- One object: soft limit 1,000 requests/s [S2]. Hibernates after 10 s idle; the constructor runs again on wake [S6].
- Idle: "Cloudflare will close a WebSocket connection when no data is transmitted in either direction for a period of time";
  advice: client heartbeat [S15]. Browsers cannot send protocol pings, so an application `ping` answered by
  `setWebSocketAutoResponse` is the way; it does not wake the object [S8].
- Alarm delay: `setAlarm(timestamp)` "at any time in the future"; no maximum stated [S9].

## 6. Local testing
- Unit/integration in workerd: `cloudflareTest({ wrangler: { configPath } })` in a Vitest project of its own [S22].
  From `cloudflare:test`: `runInDurableObject(stub, (instance, state) => …)`, `runDurableObjectAlarm(stub)` (runs and removes the
  alarm now), `evictDurableObject(stub, { webSockets: "hibernate" | "close" })` (tests wake-from-hibernation),
  `listDurableObjectIds`, `reset()`, `abortAllDurableObjects()`. From `cloudflare:workers`: `env`, `exports` [S22].
- Storage is isolated per test **file**, shared between tests in a file; `isolatedStorage` no longer exists [S22].
- Known issues: fake timers do not fire alarms (use `runDurableObjectAlarm`); no dynamic `import()` inside Durable Object
  handlers; Istanbul coverage only; PITR is not available locally [S22][S11].
- A WebSocket in a test: `fetch` with `Upgrade: websocket`, then `resp.webSocket.accept()` [S5 → Workers WebSockets page].
- Playwright: simplest is a second `webServer` entry, `wrangler dev --port <n>` (flags `--port`, `--persist-to`) [S23];
  or `createTestHarness({ workers: [{ configPath }] })` from `wrangler` in a fixture (`listen()` returns the URL; docs show a
  Playwright fixture) [S23]. `@cloudflare/test-server` 0.1.8 is the `cf` equivalent, "experimental" [S23][S27].

## 7. QR code (text of 32 bytes: `https://quizmage.com/join#123456`)
Byte mode fits version 3 at level M (42 bytes; 29×29 modules) — `#` rules out alphanumeric mode [S28].
Sizes measured here: esbuild 0.28.2, minified ESM, `gzip -9`, only the named function imported.

| Package | Licence | min / gzip | Released | Types | SVG | Deps | Provenance |
|---|---|---|---|---|---|---|---|
| `lean-qr` 2.7.4 `generate` (+ `toSvgSource`) | MIT | 6.8 / 3.6 kB (7.7 / 4.2) | 2026-09-07 | yes | yes | 0 | none, 1 maintainer |
| `lean-qr/nano` (UTF-8 + ECI only) | MIT | 3.7 / 2.1 kB | same | yes | via extras | 0 | same |
| `uqr` 0.1.3 `encode` (`renderSVG`) | MIT | 10.2 / 3.9 kB (10.8 / 4.2) | 2026-04-03 | yes | yes | 0 | none |
| `qr` 0.7.2 `encodeQR(…, "svg")` | MIT OR Apache-2.0 | 14.7 / 6.6 kB | 2026-09-28 | yes | yes | 0 | SLSA attestation |
| `qrcode-generator` 2.0.4 | MIT | 20.9 / 7.6 kB | 2025-08-07 | yes | `createSvgTag` | 0 | none |

- Own encoder, byte mode, versions 1–6, level M (no version-information blocks, at most one alignment pattern): GF(256) and
  Reed–Solomon ~40 lines, data and padding ~25, block table and interleaving ~25, function patterns ~70, placement ~25, eight
  masks with the four penalty rules ~60, format bits ~20, SVG path ~20 — **about 250–350 lines** plus ~150 of tests. Estimate.
- **Recommendation: own module**, with `qr` as a dev-only oracle in a property test (same matrix for random texts) and
  the published vectors B2 asks for. Reasons: the scope is one mode and six versions; B2 wants our own SVG from tokens anyway
  (a library would give only the matrix); no new runtime dependency under the repo's supply-chain rules (`lean-qr`, the
  smallest, has one maintainer and no provenance). Size does not decide: the code loads only after "Play online".
  Fallback if ON-B2 overruns one session: `lean-qr` `generate` (3.6 kB gzip) under our own SVG.
- **Built (ON-B2, 2026-12-15):** own module `packages/core/src/qr` (`encodeQr` → `qrToSvg`), not imported yet; `encodeQr` +
  `qrToSvg` alone **5.1 kB min / 2.3 kB gzip** (rolldown 1.2.19 minify, `gzip -9`). Oracle `qr` **0.7.2** (dev-only, core):
  same version and, at the same mask, the same matrix for random texts; masks differ for about half of all texts because
  `qr` scores masks with format cells light (python-qrcode's "test form"), we score the complete symbol (ISO §7.8.3.1, as
  Nayuki and ZXing). Read back by `qr`'s decoder: every random text, PNGs of `https://quizmage.com/join#482913` at 324,
  244, 120, 74 and 60 CSS px (1× and 2×) and the H2a/H2b mock-ups (desktop, phone, light, dark). A phone camera: not tried.

## 8. One game against the daily allowance
12 phones + host = 13 sockets, 40 questions, 3 hours, pings by auto-response. Assumptions of mine are marked (a).

- Incoming messages: 12 × 40 × 3 = 1,440 + 40 × 6 = 240 → **1,680 → 84 requests** at 20:1. Connections 13. Alarms 2 (a).
  **Base: 99 Durable Object requests, 13 Worker requests.**
- With one "create room", 12 PIN checks that reach the room and 5 reconnects per device (a): **177 DO, 91 Worker requests.**
- If auto-response pings counted as messages (one per 30 s (a): 13 × 360 = 4,680 → 234): **411 DO requests.**
- Duration: about 1,770 handler runs × 10 ms (Cloudflare's own example figure [S1]) × 0.128 GB = **2.3 GB-s**; at 50 ms, 11 GB-s.
  A room that never hibernates: 10,800 s × 0.128 = **1,382 GB-s** (5 hours: 2,304).
- Rows written: one per state-changing message 1,680 + 13 joins + 2 alarms ≈ **1,700**; two per message ≈ **3,400**.

| Limit a day | Per game | Games a day |
|---|---|---|
| Durable Object requests 100,000 | 99 / 177 / 411 | 1,010 / 564 / 243 |
| Worker requests 100,000 | 91 | 1,098 (minus every other hit on the host) |
| Duration 13,000 GB-s | 2.3 (11 at 50 ms) | 5,700 (1,150); **9 if rooms never sleep** |
| **Rows written 100,000** | 1,700–3,400 | **59–29** |
| Rows read 5,000,000 | schema-dependent; ~47,000 if each reconnect reads ~500 rows (a) | ~105 in that case |

Consequences for ON-02/ON-03: one row per team (not per answer or keystroke), write on submit not on typing, no secondary
indexes, resync from few rows; the measuring script must report rows written and read, not only requests and seconds.
The day turns at 00:00 UTC = 02:00 in Sofia (winter), so an evening is one day.

## Not verified
- Whether `setWebSocketAutoResponse` replies count as incoming messages for *request* billing (the footnote covers duration).
- CPU per message for a Durable Object on **Free**: 30 s (DO table) or 10 ms (Workers Free)? Measure in ON-03.
- What pending alarms and open sockets do while the Free daily allowance is exhausted (documented only for paid spending limits [S26]).
- Free per-object storage: 1 GB or 10 GB (the page says both). Whether `deleteAll()` removes the 30-day PITR history; how `deleteAll()` is counted in rows written; index writes as extra rows.
- The type of the DNS record a Custom Domain creates; the WebSocket idle timeout in seconds; a maximum alarm delay.
- A runtime way to read the remaining daily allowance (none found; O9's "nearly used" needs our own counter or an analytics token).
- Rate Limiting binding: no plan restriction or price is stated on its page — Free availability is inferred, not stated.
  Whether requests blocked by a WAF rate limiting rule still count as Worker requests.
- The exact smallest legacy-permission set for the deploy token (not tested); `wrangler types` output under TypeScript 7 / `tsc -b`.
- Whether `workerd` runs without its `postinstall`; local behaviour when `compatibility_date` is newer than the bundled workerd.
- Own-encoder line count and size are estimates; no QR was scanned with a phone here (ON-B2).
- wrangler-action's GitHub release page (blocked here); major taken from its `package.json`, CHANGELOG and README on `main`.
  The account's billing page (Free or Paid): still unread, as in SPEC §2.

## Sources (all read 2026-12-15; date in brackets = the page's own last update)
- S1 https://developers.cloudflare.com/durable-objects/platform/pricing/ (2026-12-11) · S2 https://developers.cloudflare.com/durable-objects/platform/limits/ (2026-11-13) · S3 https://developers.cloudflare.com/workers/platform/limits/ (2026-11-25)
- S4 https://developers.cloudflare.com/workers/platform/pricing/ (2026-12-08) · S5 https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (2026-11-18); https://developers.cloudflare.com/workers/runtime-apis/websockets/ (2026-11-18)
- S6 https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/ (2026-10-30) · S7 https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/ (2026-10-30)
- S8 https://developers.cloudflare.com/durable-objects/api/state/ (2026-09-30) · S9 https://developers.cloudflare.com/durable-objects/api/alarms/ (2026-11-18); https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/
- S10 https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/ (2026-09-28)
- S11 https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ (2026-12-08); https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/ (2026-11-18)
- S12 https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ (2026-11-12) · S13 https://developers.cloudflare.com/workers/configuration/routing/routes/ (2026-10-18)
- S14 https://developers.cloudflare.com/dns/proxy-status/enforce-dns-only/ ; https://developers.cloudflare.com/fundamentals/manage-domains/add-site/
- S15 https://developers.cloudflare.com/network/websockets/ (2026-08-14) · S16 https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ (2026-11-12); https://developers.cloudflare.com/changelog/post/2025-09-19-ratelimit-workers-ga/
- S17 https://developers.cloudflare.com/waf/rate-limiting-rules/ (2026-08-25)
- S18 https://developers.cloudflare.com/workers/authorization/workers/ (2026-11-25); https://developers.cloudflare.com/workers/authorization/durable-objects/ (2026-09-15); https://developers.cloudflare.com/fundamentals/api/reference/template/
- S19 https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/ (2026-10-18); https://github.com/cloudflare/wrangler-action (`main`: package.json 4.1.3, action.yml, README)
- S20 https://developers.cloudflare.com/workers/configuration/compatibility-dates/ (2026-04-23) · S21 https://developers.cloudflare.com/workers/languages/typescript/ (2026-11-18)
- S22 https://developers.cloudflare.com/workers/testing/vitest-integration/ (2026-12-02) and its pages write-your-first-test/ (2026-11-27), test-apis/, known-issues/, isolation-and-concurrency/ (2026-11-30)
- S23 https://developers.cloudflare.com/workers/testing/test-server/ and integrations/ (2026-12-02); https://developers.cloudflare.com/workers/wrangler/api/ (2026-12-02); https://developers.cloudflare.com/workers/wrangler/commands/workers/ (2026-11-30)
- S24 https://developers.cloudflare.com/cf/ (2026-12-09); https://developers.cloudflare.com/cf/wrangler/ (2026-12-08); https://developers.cloudflare.com/cf/ci/ (2026-12-09)
- S25 https://developers.cloudflare.com/workers/previews/ (2026-11-30); https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/ (2026-11-19)
- S26 https://developers.cloudflare.com/durable-objects/platform/spend-management/ (2026-11-13) · S27 npm registry: `npm view <pkg> version license time peerDependencies scripts dist.attestations`; repo `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `vitest.config.ts`
- S28 https://www.thonky.com/qr-code-tutorial/character-capacities ; https://bundlephobia.com/api/size?package=lean-qr (and uqr, qr, qrcode-generator); https://qr.davidje13.com/docs/ ; package READMEs
- S29 https://developers.cloudflare.com/changelog/post/2025-10-31-increased-websocket-message-size-limit/ ; https://developers.cloudflare.com/changelog/post/2025-12-12-durable-objects-sqlite-storage-billing/ · S30 https://developers.cloudflare.com/workers/configuration/routing/workers-dev/
