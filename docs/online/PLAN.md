# Play online — PLAN

Status: **draft for Moni** (2026-12-15). Spec: [SPEC.md](SPEC.md). Nothing starts before Moni answers SPEC §7.
Each task ends green (`pnpm verify`) and deployable; a game without "Play online" must look and play as before —
no existing e2e is edited to make it pass. One builder per task, a code review at each gate.

## 0. Before any code — Moni

- Answers to Q1–Q8 (SPEC §7), recorded in `docs/DECISIONS.md`.
- A Cloudflare API token for deploys, scoped to Workers of this account, added by Moni to the repo's GitHub
  Actions secrets (the agent never sees or writes it). Billing page: confirm the plan is Free.
- DNS: the agent shows the one record to add (`rooms.quizmage.com` → the Worker) before anything changes.

## 1. Tasks

| Task | What | Done when |
|---|---|---|
| **ON-01** stack check | Current versions and limits from the docs, recorded: wrangler, the Workers test pool for Vitest, Durable Objects (SQLite, Hibernation API, alarms), free-plan numbers incl. stored data, rate limiting on the free plan. `docs/online/STACK.md`. | A dated note; anything that contradicts SPEC §2 goes back to Moni. |
| **ON-02** protocol | `miniapps/quiz/packages/online-core` (pure, no DOM, no Worker API): message types host ↔ room ↔ phone, schemas, allowlist per role, the question as a phone sees it (no answer), PIN and token rules, room state machine (lobby → question open → locked → revealed → ended), limits. | Unit + property tests: no message carries a right answer before reveal; unknown or oversized messages are dropped; late answers are refused. |
| **ON-03** the room | `services/rooms`: Worker + Durable Object `Room` on ON-02 (Hibernation API, SQLite, alarm for expiry and delete, per-connection rate limit, daily cap). Local tests in the Workers runtime; deploy to a preview address by GitHub Actions. | Tests for join, reconnect with a token, host re-attach, expiry deletes everything, the cap; a script that plays 12 teams × 40 questions and reports requests and active seconds against the free allowance. |
| **ON-04** the game | Core + player game: the "answers on devices" flag apart from "one team"; answers, locks and marks per team; points per team from marks; solo keeps working through the same code. | The solo suites unchanged and green; new unit tests per team; saved games of 0.66 still open. |
| **ON-05** host | Teams screen: **Play online** → room, PIN and QR on the lobby, teams arriving with heroes, rename and remove; the stage sends each question (without answer) and the timer start; "connection lost" and "play on by hand" (O8). CSP `connect-src`. | e2e with a local room: lobby, a round, the fallback; no request in a normal game (asserted). |
| **ON-06** phone page | `/join`: PIN or QR, name, hero, an answer pad per answer kind (the pyramid's window reused), waiting / final / revealed states, reconnect. Own small page and budget; en, bg, de. | e2e phone profiles 320–430 px, light and dark; axe; first load measured and a budget proposed to Moni. |
| **ON-07** marking | Score screen for an online round: per question the different answers with their teams, ✓ / ✗ once per answer, proposals, "Next" waits; reveal to phones; the board. | e2e: 3 teams, same and different written answers, a pyramid; unit tests for grouping. |
| **ON-08** hard edges | Host reload mid-round, phone reload, two phones claiming one team, a team removed mid-question, the room at its cap, the room gone mid-game, clock skew of ±2 minutes on phones, slow network. | A test per case; a written list of what is not covered. |
| **ON-09** words and law | Privacy, Terms, AI notice check (`legal-reviewer`); quiz Help; user docs page "Play online" with generated pictures; the quiz-maker page's facts (re-read the six Kahoot! sources first, DECISIONS D6); llms.txt and FAQ lines; CHANGELOG. | `compliance-check`, `docs:check`, `seo-check` green; the lawyer list updated. |
| **ON-10** beta | DNS record on Moni's go; the feature behind a link only Moni has; one real evening with Moni's quiz; fixes. Then the release on his "пускай". | SPEC §8, measured use of the free allowance for that evening. |

## 1a. The building blocks first (SPEC §4a) — each ships alone, before the room

| Task | Block | What ships | Done when |
|---|---|---|---|
| **ON-B1** screens on paper | B1, B6 | Pictures (HTML mock-ups from the real tokens and components, phone and desktop, light and dark, bg) of: the teams screen with **Play online**, the lobby, the phone's join / answer / waiting / final / revealed screens, the stage with "who has answered", the host's marking in the panel and on one screen. No app code. | Moni has seen and corrected them; the corrections are in the SPEC. |
| **ON-B2** QR | B2 | The QR module with tests; nothing uses it yet. | Vectors pass; a phone camera reads it at 320 px and on a projector picture; size measured. |
| **ON-B3** points | B3 | = ON-04, with the "one book" rule and the by-hand rule per team written as tests first. | As ON-04. |
| **ON-B4** same picture | B4 | In ON-02: running numbers, whole-picture resync, the frozen set, the property test. | The property test over 10,000 random games. |
| **ON-B5** updates | B5 | The update hold for a room (host and phone) in the shell; the version rules in ON-02 / ON-03. | e2e: a new version arrives during a room → no reload until it ends; an old phone page joins a new room → reloads once, then joins. |
| **ON-B6** marking screen | B6 | The marking view built on playing alone first: the same rows, grouped answers and keys for one team — so it is used and tested by real games before teams exist. | The solo suites green with the new view; axe; Moni's look at it. |

Order: ON-01 → **ON-B1** (Moni's look) → ON-B2, ON-B6, ON-B5 → ON-02 (with B4) → ON-03 → ON-04 (= B3) → ON-05 …

Gates for Moni: after ON-B1 (the screens on paper), after ON-03 (the room works, numbers against the free plan), after ON-07 (a full game on his
phone against the preview), after ON-10.

## 2. Order and size

ON-01 → ON-02 → ON-03 and ON-04 (one after the other: one checkout) → ON-05 → ON-06 → ON-07 → ON-08 → ON-09 →
ON-10. An honest guess, not a promise: ten tasks of one to three working sessions each, plus Moni's three gates —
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
