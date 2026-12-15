# Play online (teams answer on their phones) — SPEC

Status: **draft for Moni, nothing approved, no code** (2026-12-15). Plan: [PLAN.md](PLAN.md).
Source: Moni, 2026-12-15 (voice, then "направи плана за всичко това"): a quiz started with "Play online" opens a
room with a PIN; teams join from their phones, pick a team name and one of our heroes, write their answers on the
phone; after each round the quizmaster decides the points for written answers ("Буш" for "Джордж Буш" cannot be
judged by a machine); the room lives about five hours and removes itself.
Earlier notes: [VISION.md](../VISION.md) part 5, [RESEARCH-second-screen.md](../quiz-creator/RESEARCH-second-screen.md)
(idea 15: "later, if a backend is ever allowed"), [SOLO-SPEC.md](../quiz-creator/SOLO-SPEC.md) (answers on the slide).

## 1. What it is

The host plays a quiz exactly as today — the stage on the big screen, the same rounds, timers, heroes and board. The
new part: each team has a phone that is its **answer pad**. The app collects the answers, scores the tapped ones,
and shows the written ones to the host to mark. A game without "Play online" plays as today, with no network.

## 2. Facts checked on 2026-12-15

- **Cloudflare account** (read-only look): zone `quizmage.com` on the Free plan; the domain is registered there
  (2026-12-07, paid until 2028-12-07, auto-renew); DNS points at GitHub Pages, not proxied; one old Worker
  (`secret-santa-email`, 2025-12-09); no Durable Objects, D1, KV or Pages project. Billing could not be read (403),
  so a Workers Paid plan cannot be ruled out; nothing suggests one.
- **Price** (Cloudflare docs, pricing pages updated 2026-11-13): Durable Objects with SQLite storage are in the
  Workers Free plan. Free per day: 100,000 Worker requests; 100,000 Durable Object requests (WebSocket messages
  count); 13,000 GB-s of active time (about 28 hours of one room awake; a room asleep between messages costs none
  with the WebSocket Hibernation API). Over a limit the calls fail until 00:00 UTC — no bill. Workers Paid is $5 a
  month if it is ever needed. Not verified: the free plan's stored-data cap (rooms delete themselves, so it is small).
- **Code** (survey of 0.66.0): the game is a pure reducer with typed actions and JSON state; the host is the only
  authority and already syncs a second window through a `Transport` interface; answers, cleaning of untrusted
  answers, judging and the marking screen exist for one person (`solo`). Missing: a server, a phone page, answers
  per team, a team identity that survives a reload, per-role views (today the audience window receives the right
  answers), a clock the phones cannot cheat.

## 3. Rules (proposed)

- **O1 · Start.** The teams screen gets **Play online** next to "Play alone". It opens a room and shows a **PIN of
  6 digits** and a **QR code** (`quizmage.com/join#<PIN>`). No account, for the host or for a team.
- **O2 · Join.** On `/join` a team enters the PIN (or scans), writes a **team name** (40 characters, as today) and
  picks a **hero** not taken yet. It appears on the host's lobby with its hero. 1–12 teams (`MAX_TEAMS`). The host
  can rename or remove a team. One phone per team in the first version; the same phone gets back in after a reload
  or a lost connection (a token kept on the phone for the room's life).
- **O3 · Answering.** When a question is on the stage, the phone shows the question's text and the answer in its
  kind: options to tap (`choice`, `trueFalse`), a text or number field (`open`, `number`), a digit (`digit`, the
  Safe), one field per answer (`list`, the Golden pyramid — the window of SOLO-SPEC §8). The answer can change until
  the time runs out or the host moves on; then it is final. No answer is a wrong answer. Pictures, audio and video
  stay on the big screen.
- **O4 · The right answers never reach a phone before the reveal.** The room gets a question without its answer;
  the host's device keeps the quiz. After the host shows the answer, the phone shows it too, with the team's own.
- **O5 · The clock is the room's.** The host starts the timer; the room stamps the deadline; phones only count down
  to it and an answer that arrives late is refused by the room, whatever the phone's clock says.
- **O6 · Scoring.** Tapped answers are scored by the app (as SOLO-SPEC S3). Written answers are the host's to mark
  (S4): the score screen lists, per question, **the different answers given, each once with the teams that gave
  it**, ✓ / ✗; a perfect match is proposed as right. One tap marks every team with that answer. "Next" waits until
  every written answer is marked (S6). Points go to the board as today. Laugh and Task rounds, bonus points and the
  tiebreak stay by hand.
- **O7 · The room ends** five hours after it was opened, or thirty minutes after the final, whichever is first;
  everything in it (team names, answers, tokens) is deleted then. A room is never listed anywhere.
- **O8 · If something breaks.** A phone that loses the network reconnects by itself and gets the current question.
  A host who reloads gets the game back from the device (as today) and the room back with its teams and answers.
  With the room unreachable, the host can turn the game into a normal one (points by hand) without losing points.
- **O9 · Limits.** New rooms stop for the day when the free allowance is nearly used ("Online play is full for
  today — play with points by hand"); joins and answers are rate-limited per connection; a PIN is random and guessing
  is slowed. No chat, no free text other than team names and answers.
- **O10 · Texts** in en, bg, de from the first version; the phone page reads well at 320 px, in light and dark,
  and with a screen reader.

## 4. How it is built (proposed)

- **The site stays on GitHub Pages.** One small server is added on Cloudflare: a Worker with one Durable Object
  class `Room` (SQLite storage, WebSocket Hibernation API, an alarm for O7) at `rooms.quizmage.com`. It holds, per
  room: the PIN, the teams (name, hero, token), the question on show without its answer, the deadline, the answers.
  It does not hold the quiz, media, or the game.
- **The host's device stays the game**: the existing reducer and stage. A new `Transport` over a WebSocket carries
  a narrow set of messages; every message is checked against an allowlist and a schema on both ends.
- **The game model** gets "answers are given on devices" as its own flag (today: `teams.length === 1`), and
  answers, marks and locks per team.
- **The phone page** is its own small page (like `/mascots`): no app shell, no quiz player, a first load small
  enough for mobile data.
- **Secrets**: the deploy token lives only in GitHub Actions secrets and Cloudflare; never in the repo.

## 5. Not in the first version

Teams that are not in front of the host's screen (a remote stage with the quiz's media published for a few hours —
Moni's "the quiz as a page that lives five hours"; it needs file storage and its own spec; until then a remote
game shares the host's screen in a video call). Several phones per team. Saved stats and team profiles (VISION 3,
4). Accounts, payments, public rooms, chat.

## 6. What changes in what Quizmage promises

- DECISIONS 2026-12-07 "no accounts, no server" becomes "no accounts; one server, only for online play". Moni's
  recorded decision first.
- **Privacy and Terms** are rewritten for online play (`legal-reviewer`): team names, answers and IP addresses
  pass through Cloudflare as processor and are deleted with the room; a normal game still sends nothing.
- The strict CSP gains one `connect-src` address.

## 7. Moni decides (recommendation first)

| # | Question | Recommendation |
|---|---|---|
| Q1 | Where are the teams? | First version: in front of the host's screen (a room, or a shared screen in a call). The remote stage is the next big step (§5). |
| Q2 | Phones per team | One. More later. |
| Q3 | Room life | 5 hours, or 30 minutes after the final. |
| Q4 | Join | PIN of 6 digits and a QR code; no account. |
| Q5 | When the free allowance is used up | New rooms wait for the next day; no paid plan until real use asks for it. |
| Q6 | What a phone shows after the reveal | The right answer, the team's answer and its points; the standings stay on the big screen. |
| Q7 | The name | "Play online" / „Играй онлайн“ / "Online spielen". |
| Q8 | The server rule (§6) | Yes, for online play only. |

## 8. Done when

A quiz with every answer kind and a Golden pyramid is played by three phones and a host on a real evening: join by
QR, answers arrive, tapped ones score themselves, written ones are marked once per different answer, the board
shows the sums; a phone and the host each lose the network and come back; the room is gone afterwards; a game
without "Play online" makes no network request; the day's use stays inside the free allowance by measurement.
