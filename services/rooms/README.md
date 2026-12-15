# quizmage-rooms — runbook

The room server of "Play online" (docs/online/ARCHITECTURE.md §5): one Cloudflare Worker with the Durable Objects
`Room` and `Gate`. It has its own workflow, `.github/workflows/rooms.yml`, apart from the site's CI and Deploy:
neither starts, waits for or blocks the other (online PLAN §0a fence 5).

## What the workflow does
- **Every push** to `main` or `claude/**` that touches `services/rooms/**`, `miniapps/quiz/packages/online-core/**` or
  the workflow only **tests**: frozen-lockfile install, a check that `wrangler.jsonc` names no route, ESLint,
  `pnpm rooms:typecheck`, `pnpm rooms:test` (workerd) and `wrangler deploy --dry-run` (builds the bundle, uploads nothing).
- **A deploy** runs only when asked for, after the tests, and only in `SimeonTsvetanov/Quizzard` (never a fork, never a
  pull request): a push whose **head** commit message contains `[deploy rooms]` (the push must touch one of the paths
  above), or, once the file is on `main`, Actions → Rooms → Run workflow with **deploy** ticked. Deploys never overlap.
- The deploy runs the pinned `wrangler deploy` with the Actions secrets `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` (on that one step only), then the **smoke game** (`pnpm rooms:smoke`, `scripts/smoke.ts`)
  against the `*.workers.dev` address wrangler reported (its `WRANGLER_OUTPUT_FILE_PATH` "deploy" line), or the
  repository variable `ROOMS_URL` when there is none. It prints step names, statuses and counts — never a PIN, key or
  token. `create → 201` shows that the `CREATE` rate limit binding works on this plan; `429 rate` or `500` says it does not.

## What the first deploy creates — and what it does not touch
Creates, in Moni's account: one Worker `quizmage-rooms`; two Durable Object classes `Room` and `Gate` (SQLite storage);
two rate-limit namespaces (`1001` CREATE, `1002` JOIN, part of the Worker's settings); the address
`https://quizmage-rooms.<account subdomain>.workers.dev` (`workers_dev: true`, `preview_urls: false`).
Does **not** touch: any DNS record, the zone `quizmage.com`, e-mail routing, any other Worker (fence 6). There is no
`routes` key, so no domain is attached. A smoke run leaves one ended room, wiped by its alarm 30 minutes later, and
counts 1 of the 120 rooms a day.

## Roll back, delete
- Roll back: `pnpm --filter quizmage-rooms exec wrangler rollback [version-id] --message "<why>"` (versions: `wrangler
  versions list`; each version's message is `rooms.yml <commit>`), or push the previous commit's code with the marker.
  Cloudflare keeps the 100 latest versions; a rollback is refused across a Durable Object class change (`exports`).
- Delete everything: `pnpm --filter quizmage-rooms exec wrangler delete` (the Worker and its Durable Objects with every
  stored room), then check Workers & Pages in the dashboard that nothing named `quizmage-rooms` is left.
- These two run from a machine with Moni's own login (`wrangler login`), never from an agent's session.

## Releasing without breaking a game
A room adopts new code at its next message, mid-game (STACK contradiction 4). So every release keeps the stored rows
(`room`, `seats`) readable and speaks the previous protocol version too (`SPOKEN_VERSIONS`); a schema change adds,
never renames or drops. No deploy in the evening hours, when quizzes are played.

## Later: rooms.quizmage.com (ON-10, Moni's yes first)
`wrangler.jsonc` shows, in a marked comment, the one line ON-10 adds:
`"routes": [{ "pattern": "rooms.quizmage.com", "custom_domain": true }]`. The deploy carrying it creates one new proxied
DNS record and a certificate for that host only. Careful: run without a terminal (CI), wrangler 4.173.1 does not ask —
it sets `override_existing_dns_record` and `override_existing_origin` — so a `rooms` record or another Worker's domain on
that host would be **replaced**: check the zone has none first. The workflow refuses to deploy while a `routes` key is
set, so that change also edits `rooms.yml`, shown to Moni before it runs. The token then also needs Zone › Workers
Routes › Write on `quizmage.com` (STACK contradiction 6).

## Local
`pnpm rooms:dev` (port 8787; `ORIGINS` already allows `https://quizmage.com`), then
`ROOMS_URL=http://localhost:8787 pnpm rooms:smoke`.
