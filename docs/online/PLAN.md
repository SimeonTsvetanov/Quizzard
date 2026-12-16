# Play online — PLAN

Status: **approved to start by Moni on 2026-12-15** (DECISIONS; SPEC §7 answered "as recommended"). Spec: [SPEC.md](SPEC.md).
Each task ends green (`pnpm verify`) and deployable; a game without "Play online" must look and play as before —
no existing e2e is edited to make it pass. One builder per task, a code review at each gate.

## 0. Moni's own steps

- ~~Answers to Q1–Q8 (SPEC §7)~~ — done 2026-12-15, in `docs/DECISIONS.md`.
- Before ON-03's deploy (not before the first tasks): a Cloudflare API token for deploys (the "Edit Cloudflare
  Workers" template, limited to his account and the zone `quizmage.com`: Workers Scripts and, for the address,
  Workers Routes), added by Moni to the repo's GitHub Actions secrets as `CLOUDFLARE_API_TOKEN`, with
  `CLOUDFLARE_ACCOUNT_ID` (the agent never sees or writes them). The steps were given to him on 2026-12-15.
  ~~Billing page~~ — done 2026-12-15: his screenshot of Billing → Subscriptions shows **Workers Free, Active** and
  nothing else subscribed.
- **Done 2026-12-16 on Moni's "Да, и двете стъпки":** the room deployed to workers.dev (run 49757330010, smoke game
  passed), then the custom domain added by the deploy that names it (DECISIONS 2026-12-16). As planned before:
  `rooms.quizmage.com` is a Worker Custom Domain — Cloudflare makes its DNS record (proxied, for
  that name only) and certificate itself when the deploy that names the address runs (STACK §3). So Moni's yes is
  for that one deploy, shown to him first; he said yes in advance on 2026-12-15 and still sees it before it
  runs. Until then the room runs at a `workers.dev` / preview address.
- Only if ON-03a's install fails with `allowBuilds` untouched: his yes to allowing `workerd`'s install script
  (one line; STACK, contradiction 11; ARCHITECTURE D2).

## 0a. The fences — nothing else breaks (Moni, 2026-12-15: "по начин по който нищо друго не би се прецакало")

Every task is checked against these; a task that cannot keep one stops and goes back to Moni.

1. **Own folders.** New code lives in `miniapps/quiz/packages/online-core`, `miniapps/quiz/packages/online`,
   `services/rooms` and the phone page's own entry. Existing files change only where [ARCHITECTURE.md](ARCHITECTURE.md)
   §1–§2 names them (shared configuration, the player's seam, the Play chunk's switch, the CSP), and there only
   by adding.
2. **A switch that is off.** (Until 2026-12-16; since 0.68.0 it is on for everyone, and a game not played online still requests nothing.) Until ON-10 the feature is behind a beta switch that is off for everyone. With it
   off the app draws, stores and requests exactly what it does today: a test asserts no "Play online" in the
   page and no request to the room's address through a whole normal game and a whole game alone.
3. **No existing test is edited to pass**, no lint rule weakened, no budget raised: Home 65 KB, the quiz's first
   open 75, the player template 150, the exported page's limit. Online code is loaded only after "Play online"
   is tapped; the exported one-file quiz contains none of it (asserted by a search of the built template at every
   build, `P/build.ts`, and by today's e2e size limit).
4. **Saved things keep opening.** Every new field of a game or a quiz is optional; the saved games and quiz
   files of 0.66 are fixtures that must open and play unchanged.
5. **Own deploy.** The room is deployed by its own workflow, apart from the site's Deploy: a broken server
   release cannot stop or change a site release, and the site never waits for the server.
6. **Cloudflare: only adding.** No existing DNS record, the e-mail routing or the old Worker is touched; the one
   new record is shown to Moni first; the token is his and stays in secrets.
7. **Nothing public before the legal texts** (ON-09). The building blocks that ship earlier (QR module, the
   marking view for playing alone, update holds) send nothing off the device.
8. **Small steps, the usual release.** One task per commit series, each green (`pnpm verify`) and revertable by
   itself; whatever reaches `main` goes through the normal flow (Chromium CI, Moni's "пускай").
10. **Everything follows the present design** (Moni, 2026-12-15: "Искам всичко да е съобразено спрямо сегашния
    дизайн"): the real tokens, the player's own components, bar, dialogs and heroes; the pictures of
    `docs/online/screens` are the reference, and a new look for something the product already has is a defect.
9. **One builder per checkout.** While another task runs in the main checkout, online work is done in its own
   worktree and joins the branch only when both are green together.

## 1. Tasks

| Task | What | Done when |
|---|---|---|
| ~~**ON-01** stack check~~ done 2026-12-15 | [STACK.md](STACK.md): versions (wrangler 4.173.1, `@cloudflare/vitest-plugin` 1.11.3 — the old pool package does not fit Vitest 5), limits, the address, rate limiting, local testing, QR, one game against the allowance, and what is not verified. | Done; its twelve contradictions are in SPEC §2, §4a B5 and §0 here, and told to Moni. |
| **ON-02** protocol | `miniapps/quiz/packages/online-core` (pure, no DOM, no Worker API): message types host ↔ room ↔ phone, schemas, allowlist per role, the question as a phone sees it (no answer), PIN and token rules, room state machine (lobby → question open → locked → revealed → ended), limits. | Unit + property tests: no message carries a right answer before reveal; unknown or oversized messages are dropped; late answers are refused. |
| **ON-03** the room | `services/rooms`: Worker + Durable Object `Room` on ON-02 (Hibernation API, SQLite, alarm for expiry and delete, per-connection rate limit, daily cap). Local tests in the Workers runtime; deploy to a preview address by GitHub Actions. | Tests for join, reconnect with a token, host re-attach, expiry deletes everything, the cap; a script that plays 12 teams × 40 questions and reports requests and active seconds against the free allowance. |
| **ON-04** the game | Core + player game: the "answers on devices" flag apart from "one team"; answers, locks and marks per team; points per team from marks; solo keeps working through the same code. | The solo suites unchanged and green; new unit tests per team; saved games of 0.66 still open. |
| **ON-05** host | Teams screen: **Play online** → room, PIN and QR on the lobby, teams arriving with heroes, rename and remove; the stage sends each question (without answer) and the timer start; "connection lost" and "play on by hand" (O8). CSP `connect-src`. | e2e with a local room: lobby, a round, the fallback; no request in a normal game (asserted). |
| **ON-06** phone page | `/join`: PIN or QR, name, hero, an answer pad per answer kind (the pyramid's window reused), waiting / final / revealed states, reconnect. Own small page and budget; en, bg, de. | e2e phone profiles 320–430 px, light and dark; axe; first load measured and a budget proposed to Moni. |
| **ON-07** marking | Score screen for an online round: per question the different answers with their teams, ✓ / ✗ once per answer, proposals, "Next" waits; reveal to phones; the board. | e2e: 3 teams, same and different written answers, a pyramid; unit tests for grouping. |
| **ON-08** hard edges | Host reload mid-round, phone reload, two phones claiming one team, a team removed mid-question, the room at its cap, the room gone mid-game, clock skew of ±2 minutes on phones, slow network. | A test per case; a written list of what is not covered. |
| **ON-08c** join from the app (Moni, 2026-12-16) | The app's menu gets **Join a game**: it opens the phone page `/join`, where the room's code is typed. Shown with the public switch of ON-10, not before (fence 2). A scanned QR code of a room opens the installed app where the system does that by itself: check on a real Android phone (an installed app takes links of its scope) and on an iPhone (a Home Screen app does not take links: the QR opens Safari — say so in Help). No change to the manifest unless the phone check asks for one. | An e2e test for the menu entry (switch on: present and leads to `/join`; switch off: absent); the two phone checks written down with the phone and browser versions. |
| **ON-08d** the stage on the phone (Moni, 2026-12-16) | From Moni's first game on the live site: a team may play away from the big screen and must know what happens. The phone mirrors every screen of the stage: a round's opening (name, kind, rules), the question with a "Paused" line while its time stands still, the closed question's answer until the next screen, "Pens down", each answer with the team's result as the host marks it, the round's points (each result with ✓ or ✗, the right answer, the team's own, the points; the round's points, total and place; what comes next), the leaderboard, a break with its countdown, the black screen, a task, the tiebreak, the end with the team's place. The lobby says the questions come to the phone. A written answer saves itself after a pause in typing (800 ms), when its field is left, when the page goes to the background and when the clock reaches 0 — never an empty or refused one; the pyramid's fields after a pause too. Additive within protocol 1: the room is deployed before the site. | Unit tests for every new show (guards, room, phone model, `showOf`, each phone screen, autosave); `tests/online/stage-screens.spec.ts` plays a game through the screens with the host's page and a real phone page. |
| **ON-09** words and law — done 2026-12-16 but for pictures in the docs and a lawyer's reading | Privacy, Terms, AI notice check (`legal-reviewer`); quiz Help; user docs page "Play online" with generated pictures; the quiz-maker page's facts (re-read the six Kahoot! sources first, DECISIONS D6); llms.txt and FAQ lines; CHANGELOG. | `compliance-check`, `docs:check`, `seo-check` green; the lawyer list updated. |
| **ON-10** beta — public since 0.68.0 (2026-12-16, Moni's "пускай"), without the evening with several teams first | DNS record on Moni's go; the feature behind a link only Moni has; one real evening with Moni's quiz; fixes. Then the release on his "пускай". | SPEC §8, measured use of the free allowance for that evening. |

## 1a. The building blocks first (SPEC §4a) — each ships alone, before the room

| Task | Block | What ships | Done when |
|---|---|---|---|
| ~~**ON-B1** screens on paper~~ done 2026-12-15 ([screens/README.md](screens/README.md)) | B1, B6 | Pictures (HTML mock-ups from the real tokens and components, phone and desktop, light and dark, bg) of: the teams screen with **Play online**, the lobby, the phone's join / answer / waiting / final / revealed screens, the stage with "who has answered", the host's marking in the panel and on one screen. No app code. | Moni has seen and corrected them; the corrections are in the SPEC. |
| **ON-B2** QR | B2 | The QR module with tests; nothing uses it yet. | Vectors pass; a phone camera reads it at 320 px and on a projector picture; size measured. |
| **ON-B3** points | B3 | = ON-04, with the "one book" rule and the by-hand rule per team written as tests first. | As ON-04. |
| **ON-B4** same picture | B4 | In ON-02: running numbers, whole-picture resync, the frozen set, the property test. | The property test over 10,000 random games. |
| **ON-B5** updates | B5 | The update hold for a room (host and phone) in the shell; the version rules in ON-02 / ON-03. | e2e: a new version arrives during a room → no reload until it ends; an old phone page joins a new room → reloads once, then joins. |
| **ON-B6** marking screen | B6 | The marking view built on playing alone first: the same rows, grouped answers and keys for one team — so it is used and tested by real games before teams exist. | The solo suites green with the new view; axe; Moni's look at it. |

Order: superseded on 2026-12-15 by §1b (ARCHITECTURE §9). ON-01, ON-B1 and ON-B2 are done.

Gates for Moni (changed by him on 2026-12-15, DECISIONS: "като си готов, ми кажи да го прегледам"): ON-B1 is
passed — the screens and their ten choices stand as recommended; ON-03 is a report, not a stop (the room works,
numbers against the free plan); **the stop is after ON-07: a full game on his phone against the preview**; then ON-10.

## 1b. The tasks as they are built (ARCHITECTURE.md §9, adopted 2026-12-15)

The rows of §1 and §1a say what each part is for; [ARCHITECTURE.md](ARCHITECTURE.md) says how it sits in this
repo, and its §9 table (creates, touches, done when) is the task list that is built. Each task is one session,
ends with `pnpm verify` green and does nothing with the switch off.

1 **ON-02a** protocol types, guards, limits → 2 **ON-02b** the phone's question, grouping, PIN ∥ 3 **ON-04a** the
player's seam → 4 **ON-02c** room machine (= B4) ∥ 5 **ON-04b** the online game (= B3) → 6 **ON-03a** Worker, `Gate`,
config → 7 **ON-03b** the `Room` object ∥ 8 **ON-05a** link, switch, "online off" spec → 9 **ON-03c** preview
deploy workflow → 10 **ON-05b** lobby and stage ∥ 11 **ON-06a** phone page → 12 **ON-06b** answer pads ∥
13 **ON-07a** marking view (= B6) → 14 **ON-B5** updates → 15 **ON-07b** marking in the game — **the stop for
Moni** → 16 **ON-08a**, 17 **ON-08b** → ON-09 → ON-10. "∥" = two worktrees, no file in common.

What changed against §1 / §1a (DECISIONS 2026-12-15):
- **ON-B6 is its own view on a plain `MarkingModel`, after the phone page** — not built on playing alone first:
  solo's score screen is pinned by its e2e (fence 3) and the exported file would grow. Offered to playing alone
  once Moni has seen it.
- **ON-B5 moves after ON-06a**: before a room and a phone page exist there is nothing to hold.
- **ON-04 is "the player's seam + the online package"**: the quiz core's model does not change, no `GameAction`
  is added, `SAVE_VERSION` stays 1; its first half comes before ON-03.
- **The room's tests and the online e2e run in their own workflows**, outside `pnpm verify` and the site's
  Deploy (fence 5); the daily cap is 90 rooms, each with a budget of 1,000 rows written (DECISIONS 2026-12-16).
- **`/join` is one address** in the room's language (a recorded exception to the languages rule); its budget is
  set by Moni after ON-06a measures it (proposal: 40 KB first-load JS gzip).

## 2. Order and size

The order is §1b. An honest guess, not a promise: ten tasks of one to three working sessions each, plus Moni's three gates —
three to five weeks of calendar time.

## 3. After the first version (each its own spec)

1. **The remote stage**: the quiz published for the room's life so teams anywhere see questions, pictures and
   clips on their own screen (file storage with expiry; cost and limits to check first).
2. Several phones per team; a team's answers agreed between them.
3. Team profiles and saved stats (VISION 3, 4).

## 4. Risks

- **The free allowance** is per day and per account: one busy evening of many rooms can use it up; ON-03 measures a
  game and ON-05 shows the "full for today" state. The old `secret-santa-email` Worker shares the same allowance.
- **A quiz night depends on the pub's Wi-Fi.** O8's "play on by hand" is not optional.
- **Team names are other people's words on a public screen**: the host's rename and remove are in the first version.
- **Size**: the player template and the quiz's first open are near their budgets; online code loads only after
  "Play online" is tapped.
- **Law**: the first feature where data leaves the device; nothing ships before ON-09.
