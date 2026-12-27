# Play online (teams answer on their phones) — SPEC

Status: **approved to start by Moni on 2026-12-15**; §7 answered "as recommended" (DECISIONS). **Built; public since 0.68.0 (Beta)**. Plan: [PLAN.md](PLAN.md).
Source: Moni, 2026-12-15 (voice, then "направи плана за всичко това"): a quiz started with "Play online" opens a
room with a PIN; teams join from their phones, pick a team name and one of our heroes, write their answers on the
phone; after each round the quizmaster decides the points for written answers ("Буш" for "Джордж Буш" cannot be
judged by a machine); the room lives at most ten hours and removes itself.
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
- **Price** (Cloudflare docs, re-read for [STACK.md](STACK.md) on 2026-12-15; pricing pages dated 2026-12-08 and
  2026-12-11): Durable Objects with SQLite storage are in the Workers Free plan. Free per day: 100,000 Worker
  requests; 100,000 Durable Object requests (incoming WebSocket messages count 20 to 1, outgoing ones are free);
  13,000 GB-s of active time (about 28 hours of one room awake; a room asleep between messages costs none with the
  WebSocket Hibernation API); **100,000 rows written** and 5 million rows read; 5 GB stored per account. Over any
  one limit, operations on every room may fail until 00:00 UTC (02:00 in Sofia) — rooms already playing too; no
  bill. Workers Paid is $5 a month if it is ever needed.
- **What a day holds** (STACK §8, one game = 12 phones, 40 questions, 3 hours): requests and active time allow
  several hundred games; **rows written are the tight limit: 29–59 games a day** if every answer is a row. So the
  room writes little (ARCHITECTURE §4: about 190 rows a game, 622 at worst, by keeping confirmed answers in the
  connection until the lock — to be measured in ON-03b; the day's cap is 90 rooms, each with a budget of 1,000 rows written — DECISIONS 2026-12-16), and the measuring script
  reports rows, not only requests.
- **Open after the stack check** (STACK "Not verified"): whether a deleted room's data stays in Cloudflare's
  30-day point-in-time recovery (decides what Privacy may say about O7); what a room's alarm does when the day's
  allowance is used up; no way was found to read the remaining allowance (O9 needs our own count).
- **Code** (survey of 0.66.0): the game is a pure reducer with typed actions and JSON state; the host is the only
  authority and already syncs a second window through a `Transport` interface; answers, cleaning of untrusted
  answers, judging and the marking screen exist for one person (`solo`). Missing: a server, a phone page, answers
  per team, a team identity that survives a reload, per-role views (today the audience window receives the right
  answers), a clock the phones cannot cheat.

## 3. Rules (proposed)

- **O1 · Start.** The teams screen gets **Play online** next to "Play alone". It opens a room and shows a **PIN of
  6 digits** and a **QR code** (`quizmage.com/join#<PIN>`). No account, for the host or for a team.
- **O2 · Join.** On `/join` a team enters the PIN (or scans), writes a **team name** (40 characters, as today) and
  picks a **hero** (one not taken yet: thirteen heroes, up to thirteen teams, so a team that can still join always finds a free one). It appears on the host's lobby with its hero. 1–13 teams (`MAX_TEAMS`; 12 until 0.77.0). The host
  can rename or remove a team. One phone per team in the first version; the same phone gets back in after a reload
  or a lost connection (a token kept on the phone for the room's life).
- **O3 · Answering.** When a question is on the stage, the phone shows the question's text and the answer in its
  kind: options to tap (`choice`, `trueFalse`), a text or number field (`open`, `number`), a digit (`digit`, the
  Safe), one field per answer (`list`, the Golden pyramid — the window of SOLO-SPEC §8). Until the host leaves
  the round's questions a team can answer and change every question of the round already shown, also one whose time is
  up (Moni 2026-12-25, on since 2026-12-27; [EARLIER-ANSWERS.md](EARLIER-ANSWERS.md)); then the round is final. A game
  that goes on by itself stays on the round's last question until the host closes the round. The
  Golden pyramid is one screen and is final when its clock ends. No answer is a wrong answer. Pictures, audio and video
  stay on the big screen.
- **O4 · The right answers never reach a phone before the reveal.** The room gets a question without its answer;
  the host's device keeps the quiz. After the host shows the answer, the phone shows it too, with the team's own.
  The room never holds a right answer, also after the reveal: the result is relayed to each phone, not stored.
- **O5 · The clock is the room's.** The host starts the timer; the room stamps the deadline; phones only count down
  to it and an answer that arrives late is refused by the room, whatever the phone's clock says. In a round asked one
  question at a time the clock is only shown: late means after the host left the round's questions. The Golden pyramid's
  clock is hard.
- **O6 · Scoring.** Tapped answers are scored by the app (as SOLO-SPEC S3). Written answers are the host's to mark
  (S4): the score screen lists, per question, **every team's answer in a row of its own, one under the other** (Moni
  2026-12-17: the same answer of two teams is never folded into one row), ✓ / ✗; a perfect match comes ticked right
  and the host may change it. "Next" waits until every other written answer is marked (S6). Points go to the board as today. Laugh and Task rounds, bonus points and the
  tiebreak stay by hand.
- **O7 · The room ends** ten hours after it was opened (five until Moni's change of 2026-12-15), or thirty minutes
  after the final — the host ending the quiz closes it — whichever is first;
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
  room: the PIN, the teams (name, hero, token), the question on show without its answer, the deadline, the answers
  (until the lock in the phone's connection, written when it closes or at the lock — ARCHITECTURE §4, D1).
  It does not hold the quiz, media, or the game. A second small class `Gate` counts the day's rooms (the cap).
  How every part sits in this repo: [ARCHITECTURE.md](ARCHITECTURE.md).
- **The host's device stays the game**: the existing reducer and stage. A new `Transport` over a WebSocket carries
  a narrow set of messages; every message is checked against an allowlist and a schema on both ends.
- **The game model** gets "answers are given on devices" as its own flag (today: `teams.length === 1`), and
  answers, marks and locks per team.
- **The phone page** is its own small page (like `/mascots`): no app shell, no quiz player, a first load small
  enough for mobile data.
- **Secrets**: the deploy token lives only in GitHub Actions secrets and Cloudflare; never in the repo.

## 4a. The building blocks, each settled before the online game is put together (Moni, 2026-12-15)

Moni: "искам да направим няколко предварителни неща, които да сме сигурни, че са влезнали в плана" — how the option
appears, QR codes as a function of their own, how points are entered and kept, how the site updates, no difference
between the screen and what people entered, the host's screen for marking. Each block below has its own task in
PLAN §1a, is useful or harmless alone, and ships before the room exists.

- **B1 · How "Play online" appears.** One place: the teams screen, beside "Play alone". Shown only in the hosted
  app (never in the exported one-file quiz), only when the beta switch is on (PLAN ON-10) and the device is online;
  offline it is there but says why it cannot start. The steps, each a screen with its own spec picture before code:
  teams screen → **lobby** (PIN, QR, "Waiting for teams", each team arriving with its hero, rename / remove,
  **Start**) → the game. Leaving the lobby closes the room after asking. A game already running can not be turned
  online in the first version; an online game can be turned into a normal one (O8).
- **B2 · QR codes as a function of their own.** A pure module (`text → matrix → SVG`) with no knowledge of rooms:
  tested against published vectors, drawn with design tokens, readable in light and dark, with the address in
  text under it. ON-01 decides between a small licensed library and own code by size and licence. Free for other
  uses later (a quiz's share link, the exported file's page).
- **B3 · One book of points.** Points live where they live today: the host's game, `scores[round][team]`, saved on
  the host's device after every move. Online answers never write points by themselves: answers → marks → points go
  through the one function playing alone uses. The host can still correct a round by hand (the Scores window); a
  round corrected by hand says so and is no longer recomputed from marks (the rule solo has, `byHand`). The room
  keeps answers, not points; phones are told their points by the host's game.
- **B4 · No difference between a screen and what was entered.** The room is the only record of answers. A phone
  shows "saved" only after the room confirmed that exact answer; the host's screen shows only what the room holds.
  Every change has a running number per team; after any reconnect a device gets the whole current picture, never a
  patch. At the lock the room freezes the answers and the host marks that frozen set — an answer typed after the round's
  last lock is refused and the phone says so. "The quizmaster has your answers" is said only when the host's device named
  each of them with its number; an answer it lacks is said out loud on the phone. A property test plays random orders of typing, locking and reconnecting and
  requires phone, room and host to agree at the end.
- **B5 · Updates during a game.** (a) The site: the self-update (DECISIONS 2026-12-13/14/15) never reloads a host
  with a room open or a phone inside a room — both hold updates until the room ends. (b) Different versions in one
  room: every message carries the protocol's version; the room fixes it when it is opened; a phone page that is too
  old reloads itself once before joining, never in the middle of a question; the room accepts the previous protocol
  version, so a release during an evening breaks no game; a phone page newer than its room speaks the room's version. (c) The server: a room sleeps ten seconds after its last message
  and wakes in the newest code at its next one, with its WebSockets still connected (STACK, contradiction 4) — so a
  server release reaches running games. Therefore every server release keeps the stored rows and the previous
  protocol version readable (tested with a room saved by the release before), and none is made during the evening
  hours.
- **B6 · The host's screen for marking.** Two cases, as today's host panel: with the audience's window open the
  host marks in the **panel** (private) and the big screen shows "The quizmaster is checking the answers" with the
  teams' heroes; with one screen the marking is on that screen. The marking view: one question at a time, the right
  answer on top, the line "Mark every answer: ✓ right or ✗ wrong · Left to mark: 3", a row per team (its hero, its
  name, its answer; a row that waits carries a gold edge), ✓ / ✗ with keys and touch, Undo for the last mark, and the points each team gets shown before "Next".
  During a question the stage shows who has answered (a hero lights up — never what they wrote) and "everyone
  answered" lets the host close the question early.
- **B7 · People and names.** A team that joins late starts with 0 for the rounds played. The same name twice gets
  a number. A removed team's phone says so and cannot rejoin with the old token. Names are shown as typed (40
  characters, no markup); the host's rename is the remedy for a rude one.

## 4b. What the screens on paper settled (ON-B1, 2026-12-15; pictures: `docs/online/screens`, Moni's yes in DECISIONS)

- **Three states of an answer on the phone:** „Изпраща се…“ until the room confirms, then „Записано“ (it can be
  changed until the round ends; in the Golden pyramid while the time runs), then final. A change that arrives late is refused and the phone says the saved
  answer counts (O3, O5, B4).
- Written and number answers are sent with „Запиши“; the Golden pyramid's fields save themselves; on the phone
  the pyramid's window has „Готово“ in its head, because the keyboard takes about 45 % of a 360×740 screen.
- A team name of 40 characters takes two lines in the phone's bar and is cut with "…" in the lobby, the marking
  rows and the points (the whole name in the title).
- The QR code is always dark on a white plate, in the dark theme too.
- "Online play is full for today" (O9) is the host's message, on the teams screen; no phone sees it.
- A question closes early only by the host's button („Затвори въпроса“ once every team has answered, „Затвори рунда“ on the last question of an open round); „Започни“
  is in the bar; the default teams go when a room opens; a removed team may join again as a new team; after the
  reveal the phone shows this question's points only; the marking keys are shown in the host's panel only;
  marking on one screen is seen by the room. The phone speaks in the formal plural, as the rest of the app.
- A Golden pyramid question with thirteen teams gives many different answers: the marking rows take two columns on
  a desktop and scroll on a phone.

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

## 7. Moni decided on 2026-12-15: every row as recommended

| # | Question | Decision |
|---|---|---|
| Q1 | Where are the teams? | First version: in front of the host's screen (a room, or a shared screen in a call). The remote stage is the next big step (§5). |
| Q2 | Phones per team | One. More later. |
| Q3 | Room life | 10 hours (changed by Moni on 2026-12-15, was 5), or 30 minutes after the final. |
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
