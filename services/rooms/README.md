# quizmage-rooms — runbook

The room server of "Play online" (docs/online/ARCHITECTURE.md §5): one Cloudflare Worker with the Durable Objects
`Room` and `Gate`. It has its own workflow, `.github/workflows/rooms.yml`, apart from the site's CI and Deploy:
neither starts, waits for or blocks the other (online PLAN §0a fence 5).

## What the workflow does
- **Every push** to `main` or `claude/**` that touches `services/rooms/**`, `miniapps/quiz/packages/online-core/**` or
  the workflow only **tests**: frozen-lockfile install, the config guard (`pnpm --filter quizmage-rooms check-config`,
  `scripts/check-config.ts`: `routes` at the top level is exactly the approved custom domain `rooms.quizmage.com` and no
  other `route`, `routes` or `custom_domain` key stands at any depth of `wrangler.jsonc`, read with wrangler's own JSONC
  reader, and `ROOMS_PER_DAY` × (`ROOM_ROWS_MAX` + 7) under 100,000 rows), ESLint,
  `pnpm rooms:typecheck`, `pnpm rooms:test` (workerd, then the scripts in Node) and `wrangler deploy --dry-run` (builds
  the bundle, uploads nothing).
- **A deploy** runs only when asked for, after the tests, and only in `SimeonTsvetanov/Quizzard` (never a fork, never a
  pull request): a push whose **head** commit message contains `[deploy rooms]` (the push must touch one of the paths
  above), or, once the file is on `main`, Actions → Rooms → Run workflow with **deploy** ticked. Deploys never overlap.
- **(Until 2026-12-24; the required reviewer was removed by Moni that day, DECISIONS — a marked commit on `main` now deploys after its tests.)** A person approves every deploy. The deploy job runs in the GitHub environment `rooms`, which GitHub creates on the
  job's first run. Once Moni has set it up — Settings → Environments → `rooms`: himself as **required reviewer**, and
  **deployment branches** limited to `main` (and `claude/**` if a branch should deploy) — every deploy waits in the run's
  page until he approves it. Until he has, the environment has no rule and the deploy does not wait: set it up before the
  first `[deploy rooms]`. Agents cannot change repository settings and never do.
- The deploy runs the pinned `wrangler deploy` with the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (on
  that one step only). They may stay repository secrets or move into the `rooms` environment's secrets (then only a job in
  that environment can read them); the workflow reads them the same way either way. then the **smoke game** (`pnpm rooms:smoke`, `scripts/smoke.ts`)
  against the `*.workers.dev` address wrangler reported (its `WRANGLER_OUTPUT_FILE_PATH` "deploy" line), or the
  repository variable `ROOMS_URL` when there is none. It prints step names, statuses and counts — never a PIN, key or
  token. `create → 201` shows that the `CREATE` rate limit binding works on this plan; `429 rate` or `500` says it does not.
  A second smoke game then runs against `https://rooms.quizmage.com`, the address the site calls (three tries: a new
  custom domain needs its DNS record and certificate first).

## What a deploy creates — and what it does not touch
In Moni's account (first deploy 2026-12-16, run 49757330010, to workers.dev only): one Worker `quizmage-rooms`; two
Durable Object classes `Room` and `Gate` (SQLite storage); three rate-limit namespaces (`1001` CREATE, `1002` JOIN, `1003` VISIT, part
of the Worker's settings); since 0.86.0 the Analytics Engine dataset `quizmage_visits`; the address `https://quizmage-rooms.thefollowers.workers.dev` (`workers_dev: true`,
`preview_urls: false`). Since the deploy that carries `routes` (Moni's yes of 2026-12-16): the Worker Custom Domain
`rooms.quizmage.com` — one new proxied DNS record `rooms` in the zone `quizmage.com` and a certificate for that host,
both made by Cloudflare.
Does **not** touch: any other DNS record, e-mail routing, any other Worker (fence 6). A smoke run leaves one ended room
per address, wiped by its alarm 30 minutes later; each counts 1 of the 90 rooms a day.

## Roll back, delete
- Roll back: `pnpm --filter quizmage-rooms exec wrangler rollback [version-id] --message "<why>"` (versions: `wrangler
  versions list`; each version's message is `rooms.yml <commit>`), or push the previous commit's code with the marker.
  Cloudflare keeps the 100 latest versions; a rollback is refused across a Durable Object class change (`exports`).
- Delete everything: `pnpm --filter quizmage-rooms exec wrangler delete` (the Worker and its Durable Objects with every
  stored room), then check Workers & Pages in the dashboard that nothing named `quizmage-rooms` is left.
- These two run from a machine with Moni's own login (`wrangler login`), never from an agent's session.

## What one room, one address and one day may cost
- **Rows, the tight limit** (STACK contradiction 1: 100,000 a day for the whole account; over it every room breaks until
  00:00 UTC). A room counts every row it writes into the rows it writes anyway (online-core `room-budget.ts`) and may
  write `ROOM_ROWS_MAX` = 1,000 in its life, its deletion included. A step that would pass it is not applied: every phone
  hears `bye ended`, the host `bye expired`, everything is deleted and one `room-over-budget` line is logged (rows, seats).
  `pnpm rooms:measure`: 224 / 264 / 744 rows for 13 teams × 40 questions with no phone, one phone, every phone dropping
  inside each question (2026-12-19; 222 / 262 / 702 for 12 teams). `ROOMS_PER_DAY` = 90 × (1,000 + 7 outside the count: two tables, the gate's counts) = 90,630 rows a day.
- **Cheap writes are bounded**: the host's socket 120 frames per 10 s (a phone's 20); a name or hero changes at most 10
  times a seat, and a change to the same value writes nothing; a room takes 52 joins in its life, and a seat left in the
  lobby is taken again by the next join instead of piling up; an answer that would make a phone's attachment larger than
  16,384 bytes is refused (`size`).
- **Per address**: `CREATE` 5 and `JOIN` 60 a minute (a full room is 13 phones and the host behind one pub address), keyed by the IPv4 address or the IPv6 /64 (`src/address.ts`), and
  `ROOMS_PER_ADDRESS` = 10 new rooms a UTC day. The gate keeps a SHA-256 of the address with a random salt of that day;
  both are deleted at the first room of a later day. Past it the host reads the same "full for today". Phones that join are not
  counted. People behind one address (a pub, a mobile network) share the ten.

### Changing or removing a limit (for example on a paid plan)
Every limit that follows the Cloudflare plan is one line of `wrangler.jsonc`, read by one module (`src/caps.ts`). A value
is a whole number from 0 up, or `"off"` for no limit. No code changes; push with `[deploy rooms]` in the commit message.

| What | Where in `wrangler.jsonc` | Now | To remove it |
|---|---|---|---|
| Rows the plan allows a day (only the deploy's guard reads it) | `vars.PLAN_DAILY_ROWS` | `"100000"` (Workers Free) | `"off"` on a paid plan |
| New rooms a day, everyone together | `vars.ROOMS_PER_DAY` | `"90"` | `"off"` (the guard lets it through only with `PLAN_DAILY_ROWS` `"off"`) |
| New rooms a day from one address | `vars.ROOMS_PER_ADDRESS` | `"10"` | `"off"` |
| The owner's e-mail at a count | `vars.ROOMS_ALERT_AT` | `"70"` | `"off"` (the e-mail at the day's last room stays while `ROOMS_PER_DAY` is a number) |
| Tries to open a room, per address | `ratelimits` → `CREATE` → `limit` | 5 in 60 s | `vars.RATE_LIMITS` `"off"` (every rate limit) |
| Tries to join, per address | `ratelimits` → `JOIN` → `limit` | 60 in 60 s | the same switch |
| Opened pages counted, per address | `ratelimits` → `VISIT` → `limit` | 60 in 60 s | the same switch |

On a paid plan the usual change is two lines: `PLAN_DAILY_ROWS` `"off"`, and `ROOMS_PER_DAY` a higher number (or `"off"`).
A number that the plan cannot carry stops the deploy (`pnpm -F quizmage-rooms check-config`), never a running game.

After a change of a number people read, change the texts too — `scripts/limit-texts.test.ts` fails until they say the
same: the quiz Help (en, bg, de), the site README, Terms, Support, `docs/reference/limits.md`, `docs/how-to/play-online.md`.

The limits of ONE room are the game's own, not the plan's, and live in `miniapps/quiz/packages/online-core/src/limits.ts`
(13 teams, 40 characters, 52 joins, `ROOM_ROWS_MAX` 1,000 rows, 10 hours): the phone, the host and the Worker read the same
constants, so a change there is a site release and a room deploy together.

### The e-mail to the owner
At `ROOMS_ALERT_AT` = 70 rooms and at the day's last one the Worker mails the owner the count (`src/alert.ts`), through the
`send_email` binding `ALERT`, from `rooms@quizmage.com`: free to a verified destination address of the account. The address
is the Worker's secret `ALERT_TO` (dashboard: quizmage-rooms → Settings → Variables and Secrets; or `wrangler secret put
ALERT_TO`), never in this repository; without it nothing is sent. Logs: `alert-sent` / `alert-failed`. To follow the count
by hand: the dashboard's Logs, `room-opened` with `roomsToday`.

### After the public launch (0.68.0)
- Someone with many addresses can still take a day's rooms: Cloudflare Turnstile on `POST /rooms` is the next step if
  the logs show it.
- A seated phone that reconnects and answers again inside an open question writes a row each time (bounded by `JOIN`
  and the room's rows, so it can end that room, not the day): watch `room-over-budget` in the logs after launch.

## The visit count (`POST /visit`)
The site's own count of opened pages (docs/DECISIONS.md 2026-12-31; `src/visit.ts`, sent by the site's `visits.js`). One row
per opened page in the Workers Analytics Engine dataset `quizmage_visits`: `blob1` page, `blob2` country (`XX` = unknown),
`blob3` the host the person came from (empty = none), and Cloudflare's `timestamp`. No address, browser or id. Kept three
months by Cloudflare; 100,000 rows a day on Workers Free, apart from the Durable Objects' rows, so it takes nothing from the
rooms' day. One address may send 60 a minute (`ratelimits` → `VISIT`); robots that say so are not counted. A count is of
openings, not of people.

Read it with Cloudflare's SQL API or in the dashboard (Workers & Pages → quizmage-rooms → Metrics → Edit → Add panel → Build
panel). `_sample_interval` is how many real rows a kept row stands for:

```sql
SELECT toDate(timestamp) AS day, blob1 AS page, blob2 AS country, blob3 AS came_from, SUM(_sample_interval) AS opened
FROM quizmage_visits WHERE timestamp > NOW() - INTERVAL '30' DAY
GROUP BY day, page, country, came_from ORDER BY day DESC, opened DESC
```

To switch it off: `analytics.visits` `""` in the site's `app.config.ts` and a site release.

## Releasing without breaking a game
A room adopts new code at its next message, mid-game (STACK contradiction 4). So every release keeps the stored rows
(`room`, `seats`) readable and speaks the previous protocol version too (`SPOKEN_VERSIONS`); a schema change adds,
never renames or drops. No deploy in the evening hours, when quizzes are played.

## rooms.quizmage.com (Moni's yes: 2026-12-16)
`wrangler.jsonc` carries `"routes": [{ "pattern": "rooms.quizmage.com", "custom_domain": true }]`. Before it was added
the zone was read: no `rooms` record, no other Worker domain (2026-12-16). Careful with any later change of that line:
run without a terminal (CI), wrangler 4.173.1 does not ask — it sets `override_existing_dns_record` and
`override_existing_origin` — so a record or another Worker's domain on a named host would be **replaced**. The guard
(`scripts/check-config.ts`, `APPROVED_ROUTES`) passes this one entry only; another host, a zone route or a second entry
stops the workflow, and changing the guard needs Moni's yes first. The token needs Zone › Workers Routes › Write on
`quizmage.com` (STACK contradiction 6). To take the domain away: remove the `routes` line and the guard's entry, deploy,
then look in the dashboard (Workers & Pages → quizmage-rooms → Settings → Domains & Routes) and delete the custom domain
there if it still stands (whether a deploy without the line removes it was not tried).

## Local
`pnpm rooms:dev` (port 8787; `ORIGINS` already allows `https://quizmage.com`), then
`ROOMS_URL=http://localhost:8787 pnpm rooms:smoke`.
