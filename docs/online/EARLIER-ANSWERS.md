# EARLIER-ANSWERS — answers to the earlier questions of the open round (design, ready for `docs/online/EARLIER-ANSWERS.md`)

> **Status 2026-12-27: all built and switched on (`online.earlierAnswers: "round"` in `app.config.ts`). A1 released in 0.82.1.
> The room deploys before the site.**
> §2 and §3 say what was built, §2.6 what the phone screens read, §4.0 how the phone screens differ from §4's design; what the
> design had wrong is in §8. Asked for by Moni after a
> real game on 2026-12-25. Pictures: mock-ups P9a–P9d (`docs/online/screens`). Coordinator's changes to the design below, which win
> where they differ:
> 1. The strip **wraps** to a second row past six chips; it never scrolls sideways (§4.1, risk 5).
> 2. The chip being **viewed** has the accent fill; the one on the big screen now has the accent number and its own mark; a check
>    = answered, a dash = no answer yet. The "n questions without an answer" button stands under the pad.
> 3. Task A1 is done differently: the open question keeps its screen's questions from the opening (`OpenQuestion.more`) until the room
>    froze them. Build on the code as it is after that fix, not on §2.4's description of A1.

§0, §1, §4 and §5 are the design as written at `c66ec86`, before anything was built or run; the file:line in §0 are of that commit. Honest size: **2–3 builder days, not 1–2**; it splits into step A (half a day, the pyramid fix and the honest "handed in" state) and step B (the earlier questions).

Paths: `OC/` = `miniapps/quiz/packages/online-core/src/`, `OH/` = `miniapps/quiz/packages/online/src/host/`, `OP/` = `miniapps/quiz/packages/online/src/phone/`, `P/` = `miniapps/quiz/packages/player/src/`, `R/` = `services/rooms/src/`.

## 0. What the code did before 0.82.1

### 0.1 How an answer to a question other than the current one is accepted, stored and looked up

- **Accepted (room):** only for a question of the show stored in the room row: `questionOnShow` = `[row.show.q, ...row.show.more]` (`OC/room-phone.ts:73-76`). The room must be `open` and the deadline not passed, else `refused late` (`OC/room-phone.ts:88-92`).
- **Stored (room):** in the socket's attachment, one held answer per question, tied to `row.opening` (`OC/room-phone.ts:98-102`, `OC/room-data.ts:14-20`). It reaches the seat's row only if the socket closes while the room is open (`OC/room-sockets.ts:49-53`).
- **Opening:** it increments each time another question opens (`OC/room-show.ts:26-34`, `OC/room-host.ts:107`), so answers from an earlier opening never count (`OC/room-view.ts:91-98`).
- **Handed to the host:** only at `lock`, and only for `openQs(row)` = the questions of the show stored at that moment (`OC/room-view.ts:78-82`, `OC/room-host.ts:130-134`). The row keeps the last lock's set only (`OC/room-data.ts:51-52`).
- **Host:** it applies a frozen set only for the open question or one the screen on show asks (`OH/game/online.ts:79-81`), `more` first and the open one last (`OH/session.ts:51-53`).

So today an earlier question cannot be answered at all. The pyramid's four questions use the same rule through `more`.

### 0.2 What "Saved." on the phone confirms today

- It confirms that **the room** put the answer in the socket's attachment: `saved` is sent at `OC/room-phone.ts:110`, and the phone shows `pad.saved` (`OP/i18n/en.ts:61`, `OP/pads/status.ts:24-44`).
- The host hears only "this seat answered", once (`OC/room-phone.ts:111`). It gets the content at the lock.
- The honesty of "Saved." therefore rests on "the lock covers every question the room accepted answers for". Nothing enforces that, and the pyramid breaks it.

### 0.3 Where answers 2–10 of the pyramid are lost (strong hypothesis from reading; I ran nothing)

It needs the pyramid's clock to run out; pressing Next before time-up does not trigger it.

1. At time-up the timer becomes `cue` or `done` (`P/game/step.ts:86`). The `tick` goes through `moveOnline` → `settleOnline` (`OH/game/move.ts:97-106`) → `withTeamsSettled` → `withLocks` (`OH/game/settle.ts:16-21`).
2. `withLocks` makes every question of the screen on show final in each team's sheet once the time is up (`P/game/solo-step.ts:36-40`). For the pyramid screen that is all four questions (`P/game/solo-screen.ts:23`, `P/game/kinds.ts:49`) — before any answer has arrived.
3. `showOf` then builds the show again. `moreOf` leaves out every question some sheet has made final (`OH/game/show.ts:79-84`), so the show goes out with only the first question, and it differs, so it is sent (`OH/sync.ts:18-24`).
4. `sync` sends the show before the lock (`OH/sync.ts:153-156`). The room replaces its stored show (`OC/room-host.ts:107`); the lock then freezes `openQs(row)` = question 1 only (`OC/room-host.ts:130-132`).
5. The host gets question 1's answers. Questions 2–4 are final with no answer, and marking shows "not written".

The repro another agent wrote (`tests/online/pyramid-ten.spec.ts`, untracked) waits 30 s on an 8 s clock, which fits. A standard question survives time-up because it has no `more`.

**Root cause in one sentence:** which questions the phones answer is derived from the sheets' final flags (`OH/game/show.ts:80`, `OH/game/settle.ts:58-59`), and the solo code sets those flags before the room's answers are in. The design below removes that dependency, so the pyramid fix and the new feature are the same change.

## 1. SPEC — rules

- **E1 · The round is the sheet.** While a round's questions are being asked, a team may answer or change any question of that round the host has already shown — never one not shown yet. This is the paper rule: the sheet is handed in at the end of the round.
- **E2 · One acceptance rule.** The room accepts an answer when its question is in the show's declared list — the question(s) on the screen (`q`, `more`) and the round's earlier ones (`earlier`, new) — and the sheet is not shut. The pyramid's four and a standard round's earlier questions take the same code path.
- **E3 · When it locks.** The sheet shuts for every team at once when the host leaves the round's questions (Next to "The round is over", a jump, Back out of the round). A round with one clock for the whole round (the pyramid, `P/game/kinds.ts:49`) also shuts when that clock ends, as today. A shut round never opens again, also when the host walks back into it. A round never ends by itself (the pyramid aside): the game's own step stays on its last question, also when that question is closed or not asked while others of the round are open (`round-wait.ts` `endsRound`), and the button then reads "Close the round".
  - **The end is the host's.** With "Questions follow by themselves" on, the game goes on by itself from question to question, but never out of a round whose sheet is open: the last question's time up leaves it on the screen (`timer.status: "done"`, no countdown) until the host's Next (`OH/game/round-wait.ts` `withRoundKept`, asked once in `move.ts`). The bar's button is then "Close the round" — also when every team has answered that question with time left; between questions it stays "Close the question" — and a line over the bar says that the teams can still change their answers (`OH/views/round-note.ts`; the host's window only). The pyramid, a game with the switch `"off"` and a game not played online end as before.
- **E4 · A question's own clock is advisory.** In a round asked one question at a time, time-up no longer makes the answer final. The phone says the time is up and that the answer can still change until the round ends.
  - Fairness: every team has the same right. No code scores speed (grep of `core/src` for speed/fastest/first found nothing). "Who has answered" on the stage stays about the question on screen.
  - What is lost: the clock as pressure. That is what the switch (E9) is for.
- **E5 · Special rounds.**
  - Pyramid: unchanged screen (all four on one screen, no strip), hard clock.
  - Safe: one digit question per screen, so the strip works as in a standard round.
  - Laugh, Task, tiebreak questions: not answered on phones (`OH/game/show.ts:131-137`), no strip.
- **E6 · A team that joins mid-round** may answer that round's earlier questions.
- **E7 · The host goes Back to an earlier question of the open round:** it is the question on screen again, with each team's answer in it.
- **E8 · "Start the game again":** a new sheet; nothing carries over.
- **E9 · The switch is one line.** `online.earlierAnswers: "round" | "off"` in `app.config.ts`, beside `online.rooms`; `"off"` until the phone screens are there (B5–B7), then `"round"`. With `"off"` the host never declares a round and clocks are hard: its frames are those of 0.82.1, byte for byte (`online/test/earlier-off.test.ts`). No per-game switch in the first version; a lobby toggle is a later decision for Moni.
- **E10 · Honest states.**
  - "Saved" = the room holds it and it can still change.
  - "Handed in" appears only after the host's device has confirmed what it holds for this team (the receipt, §2.5).
  - If the two differ, the phone says so loudly, while the team can still tell the quizmaster.

## 2. Protocol and room

### 2.1 Version and compatibility

`PROTOCOL` stays 1 (`OC/protocol.ts:10`). Every change is an optional field or a new frame behind a capability flag. Precedent: `show.more` was added the same way (`docs/DECISIONS.md:420`).

- Guards build a fresh object from known fields and ignore unknown ones (`OC/fields.ts`, function `fields`, about lines 190–205), so an old end drops the new fields.
- Clients drop frames they cannot read (`miniapps/quiz/packages/online/src/link/transport.ts:161-165`).
- The room counts unknown frames as bad, and five in a row close the socket (`OC/room.ts`, function `frame`). So the host sends anything new **only** when the room's picture carries `sheet: true`.

### 2.2 Fields and frames (as built)

| Where | Addition |
|---|---|
| `Show` `question` | `round?: string` (the sheet's key: `s1`, `s2`, … counted by the host's game, never used twice in a room); `soft?: true` (the clock is shown, not enforced); `earlier?: PhoneQuestion[]` (the newest `EARLIER_MAX` = 24, by number). `earlier` and `soft` need `round`. |
| `HostUp` `lock` | `last?: true` — this lock shuts the sheet |
| `HostUp` `receipt`, `PhoneDown` `receipt` | `{ round, have: { q, n }[] }` per seat: which **version** of each answer the host's game holds; relayed, never stored |
| `HostPicture` | `sheet?: true` (the room can do this); `open.round?` |
| `FrozenSet` (`answers`, `HostPicture.frozen`, the room's row) | `round?`, `last?`, and per question `at?: Record<Seat, n>` — each answer's running number, a cleared one's too. With a `round`, `more` carries the round's whole sheet: at most `ROUND_QUESTIONS_MAX` = 50 questions. |
| `PhonePicture` | `sheet?: { round, shut?, own: OwnAnswer[] }` — the team's answers to the questions not on the screen; `OwnAnswer.n?` |

### 2.3 The room's rule (as built, `online-core/src/room-sheet.ts`)

- **No new column.** The row's `frozen` is the round's sheet: every lock gathers all of it. A show with another `round` key starts
  a new one (`opening + 1`, `frozen` empty); the same key keeps both. A show without `round` (old host, or the switch off) never
  reaches this code.
- **A seat's answer** is the one with the highest running number of three places: its socket, its row (written when the socket
  closed), the row's `frozen`. So nothing has to be pruned or marked at a lock, and an older version can never win. The seat's own
  number counts on from there too, so a phone that comes back never numbers below an answer already gathered.
- **Accept:** a question of the show's `q`, `more` or `earlier`, until the lock with `last` — also in the moment between a lock and
  the next show. The deadline is enforced unless the show is `soft`.
- **Lock:** one row, as today; the host is sent the whole sheet every time, so a set that was lost repairs itself with the next.
- **A question more than 24 back** (or cut for size) is refused, but its answer stays in the sheet and in every set.
- **"Answered" light:** the screen's own questions only. When the host goes back to a question, the room says who has answered it.
- **Socket closes:** only what no lock has gathered yet is written to the seat's row; with nothing new, no row.
- **Sizes** (measured, `online-core/test/sheet-limits.test.ts`, `services/rooms/test/room-sheet.test.ts`):
  - a show of 25 written questions of 100 letters: 4,700 bytes; of 25 choice questions with four options: 12,185. The host leaves
    the oldest out above `EARLIER_SHOW_MAX_BYTES` = 14,000;
  - a phone's picture: the room leaves the oldest question out until it fits `PHONE_DOWN_MAX_BYTES` (32,768); the largest written
    answers (24 × 300 letters) fit whole;
  - the sheet in the room's row: 13 teams × 10 answers of 20 letters 8 KB, × 50 of 30 letters 47 KB, × 50 of 300 Cyrillic letters
    417 KB. The bound is `SHEET_MAX_BYTES` = 2,662,400 (every answer as large as a phone frame); SQLite takes 8 MB a row
    (STACK §2, read again 2026-12-27). 2 MB went through the real store, an eviction and the host's socket in the test;
  - a phone's attachment between two locks: 25 answers of 60 letters fit; of 25 answers of 300 letters, all changed between two
    locks, the last ones are `refused size` (at least 15 fit). The next lock frees the space.

### 2.4 Host (as built, `online/src/host/game/round-sheet.ts`, `gathered.ts`, `show-round.ts`)

- `Online.sheet` = `{ key, round, asked, have, leaving?, shut?, whole? }`, saved with the game; begun when a round's first question
  opens and both the switch and the room's `sheet: true` say so. A round keeps the mode it began with.
- A question of the live sheet is open whatever its timer and the teams' final flags say (`sheetQuestion`): the time running out
  locks nothing in a round asked one question at a time. A whole-round screen (the pyramid) declares its round without `soft` and
  keeps the code and the hard clock it had; its lock is always `last`.
- A move to another question of the sheet locks and goes on; any other move sends the lock with `last`. The held move runs when the
  set comes; then each seat gets its receipt, again when it comes back or the host reloads.
- `have` holds the running number of each answer this device could read; an answer it cannot read is not in the receipt.
- Going back out of a round and in again begins a new sheet for its questions not asked yet; the ones asked stay closed.
- Marking, results, points: unchanged; they read the sheets.

### 2.5 Cost (measured 2026-12-27)

- **Rows:** `pnpm rooms:measure` counts 224 / 264 / 744 as before, and 704 for a game of declared rounds with every phone dropping
  in every question and each team changing an earlier answer (`ROOM_ROWS_MAX` 1,000; no cap changed).
- **Frames:** one per changed answer (20 per 10 s allowed) and one to three host frames a round for the receipts.
- **Deploy order:** room first, then the site. The other order is harmless: without `sheet: true` the host stays on today's
  behaviour, in the same frames.
- **Pages of another release:** an old host page never declares a round; an old phone page drops the new fields and plays the round
  as before, without earlier questions and without a receipt.
- **What is kept longer:** the room holds the whole round's answers until the next round (before: those of the last lock), and
  each with its running number; the wipe takes them as everything else, and nothing of them is logged.

### 2.6 What the phone screens read (`@simeonts/quizzard-quiz-online-core`)

| Need | Read |
|---|---|
| The strip and the round-over list | `phoneRound(model)` → `RoundItem[]` by number: `question`, `isOnScreen`, `isOpen`, `view` (`{ given, state }` or `null`). Empty = no sheet: today's screen. After the last lock all are `isOpen: false`, `state: "final"`, until the next round opens. |
| One question's answer and state | `phoneAnswerView(model, q)`, `phoneAnswerOf(model, q)` — as today, now for earlier questions too |
| May the pad take a change | `phoneTakes(model, phoneLeftMs(model, local), q)` — instead of the pads' own "room open and time left" |
| Is the clock only shown | `model.picture.show.soft === true` |
| Give or change an answer | `phoneModel(model, { type: "answer", q, given }, local)` for any question of the round; also with a draft typed as the screen changed |
| Handed in | `phoneHandedIn(model)` → `null` while the round is open, else `{ state, sent, have, missing, late }`. `waiting` = no receipt yet; `held`; `missing` = tell the quizmaster now (`missing` = the questions); `late` = questions whose last change did not arrive in time. **"The quizmaster has your answers" only at `held`.** |

`sent` counts the answers the room confirmed (cleared ones not), so "9 of 10 answered" is `have` of `phoneRound(model).length`.

**Why the receipt carries running numbers.** Question numbers alone would call an answer "there" when the device holds an older
version of it — after a room restart that lost the newest, for one. The phone's own `n` costs a few bytes, needs no hash, and the
room already orders answers by it. The phone keeps the highest number the room confirmed per question, and no later picture takes
one away; a higher number at the host is an answer of the team whose `saved` never arrived. A phone that reloads has only the
room's picture to compare with, so it cannot find a loss from before the reload.

## 3. Edge cases

| Case | What happens |
|---|---|
| Phone reconnects or reloads mid-round | `back` → the picture carries `earlier`, `own` and `sheet.own`. Answers still on their way are sent again, the newest of each question. |
| Host reloads | The room keeps taking answers. The picture's `frozen` is the whole sheet, applied while its key is the live one; a lock still waited for goes out again and gathers what came meanwhile. |
| Two phones of one team | Cannot both be connected: a `back` replaces the older socket and carries its held answers (`OC/room-seats.ts:136-156`). The last running number wins (`OC/room-phone.ts:86`). |
| Answer sent as the round locks | Before the `last` lock reaches the room: it is in the set. After: `refused late`; the question is in `phoneHandedIn(model).late` and the confirmed answer counts. The host's move waits for the set, as today. |
| Host goes Back to an earlier question of the open round | E7. Leaving it locks again. |
| Host goes Back into a shut or marked round | Its asked questions stay closed. Points are corrected by hand. Questions of it not asked yet are asked, on a new sheet. |
| Host offline at a pyramid's time-up | The room's own deadline still refuses, because the pyramid's show is not `soft`. |
| Host plays on "by hand", or the room is wiped | Unchanged (SPEC O8). |
| The room restarts and loses what only a socket held | The phone keeps what was confirmed; the receipt lacks it or has an older number: `missing`. |
| "Start the game again", also with a lock on its way | The next sheet has a new key; a late set of the old one changes nothing. |

Tests: `online/test/round-answers.test.ts` (host, room and phone models together), `online-core/test/room-sheet.test.ts`,
`phone-sheet.test.ts`; at random `online-core/test/round-sheet.property.test.ts` (10,000 games; and rooms that restart) and
`online/test/round-game.property.test.ts` (the real host game).

## 4. Phone UI (360 px first)

### 4.0 As built (2026-12-27; where it differs from the design below, this wins)

- **The strip** stands under "Question 4 of 10" and wraps; the row above keeps its height when the clock leaves it, so the
  chips stay under the finger. An answered live question has both marks. A dash is never put on the live one.
- **The live question's clock** goes into the return button as a small ring while an earlier question is on the phone: the time
  left stands where the way back is, and the earlier question has no clock of its own to be mistaken for it.
- **Who stays:** a field with the focus or an open window counts as in use, also with nothing typed. „Запиши“ and Enter let the
  field go, so after saving the phone follows again. After a reload the phone shows the live question.
- **No "earlier question" line** (`earlier.title`): the number, the filled chip and the return button say it already.
- **A question more than 24 back** opens to be read and says why it can't be changed (`pad.tooFar`); it is not counted in
  "n questions without an answer".
- **Missing answers** are counted (`handed.missing.one`, `.other`), not "9 of your 10": an older version that did arrive would
  make those numbers contradict each other. The line is loud on every screen while the round's points can still be put right,
  and the answer's row is marked.
- **Typed but not sent as the round ends:** the list shows it beside the answer that counts ("Did not arrive in time").
- **A phone that came back after the round** has the list and the count too (`SheetPicture.questions`, §9; long words cut). Only an
  older room says no questions: the quizmaster's word then stands without a list and without a count. "Handing in your answers…" may last while the quizmaster's connection is down, so it has no turning sign.
- **A change that came too late, on a screen without the list** (`handed.late`): one calm line over the screen with the question's
  number (`OP/handed.ts` `lateNotes` is the one reader). A change of a round before the one on show is said "of an earlier round"
  (`handed.latePast`, `handed.lateAnswerPast`), over the round's list too, which says only its own.
- **A late change is told once** (`OP/late-seen.ts`): the page sends `lateShown` after the line, or the list's row, stood on a visible
  page for 4 seconds; a locked phone draws it too, so drawing does not count. The line stays on the screen it was read on and does
  not come back on the next one. The list keeps its row: it is the round's record.
- **With the keyboard up on an upright phone** the strip waits, so the question, its field, the save line and the way back fit.
- **Texts:** `strip.live` wraps the chip's own name ("Question 4, answered, on the big screen now"); `pad.changeRound` became
  three keys, as the texts it replaces; `earlier.movedSaid` is `earlier.said`. The keys are in `OP/i18n/`.

### 4.1 Layout and behaviour

- **Strip.** Under the "Question 4 of 10" row (`OP/views/question.ts:75-77`), only when the show has earlier questions. One chip per question shown so far, in order; 44 px targets, soft fills, no borders. One row; past seven chips it scrolls sideways with the live chip in view.
- **Chip states.**
  - On the big screen now: accent fill with a small dot.
  - Being viewed: a short bar under the chip.
  - Answered: a check.
  - No answer: gold tint with a dot.
  - Sending: a small spinner.
  - Not saved: an alert dot.
- **Summary pill.** While following the live question with earlier ones unanswered: "2 questions without an answer". A tap opens the first. Nothing is shown when all are answered.
- **Opening an earlier question.** The body becomes that question: one loud line, its words, the pad of its type through the existing `padFor` (`OP/views/question.ts:31-39`), the status line. The action bar holds the one primary button "Back to question 4".
- **The host moves on.**
  - Viewing the live question with no field in focus: the phone follows, as today.
  - Viewing an earlier one, typing in a field, or with the pyramid's window open: the phone stays. The button becomes "Question 5 is on now", and the strip gains chip 5.
  - A typed draft is sent before any switch (today's autosave waits 800 ms, `OP/pads/typed.ts:20`). The room now takes it, as an earlier answer.
- **No automatic return** after a save; the button is always there.
- **After the lock.** The "The round is over" screen (`OP/views/stage.ts:72`) lists the team's answers of the round one under the other, with the receipt line.

### 4.2 Mocks

```
(1) live, earlier ones exist          (2) an earlier one, saved
┌──────────────────────────────┐      ┌──────────────────────────────┐
│ 🦆 Owls                      │      │ 🦆 Owls                      │
│ Question 4 of 10       0:21  │      │ Question 2 of 10             │
│ (1✓)(2•)(3✓)[4●]             │      │ (1✓)[2✓](3✓)(4●)             │
│ ( 1 question without an      │      │ Earlier question — you can   │
│   answer  › )                │      │ still change it              │
│ Which river runs through     │      │ Capital of Australia?        │
│ Vienna?                      │      │ ┌──────────────────────────┐ │
│ ┌──────────────────────────┐ │      │ │ Canberra                 │ │
│ │ Your answer              │ │      │ └──────────────────────────┘ │
│ └──────────────────────────┘ │      │ ✓ Saved. You can change it   │
│                              │      │   until the round ends.      │
│ [          Save            ] │      │ [  Back to question 4  →   ] │
└──────────────────────────────┘      └──────────────────────────────┘

(3) the host moved on while editing   (4) sending / (5) connection lost
│ (1✓)[2✓](3✓)(4•)(5●)         │      │ … Sending…  We keep the      │
│ …                            │      │   answer on this phone until │
│ [  Question 5 is on now →  ] │      │   it reaches the room.       │
                                      │ ⚠ The connection dropped. We │
(6) the question's time is up         │   send your answers when it  │
│ Question 4 of 10       0:00  │      │   is back.   (chip: ⚠)       │
│ ⏱ Time is up for this        │
│   question. You can still    │      (8) receipt does not match
│   answer until the round     │      │ ⚠ The quizmaster's screen    │
│   ends.                      │      │   has 1 of your 10 answers.  │
                                      │   Tell the quizmaster now.   │
(7) the round is over, handed in
│ The round is over            │
│ ✓ The quizmaster has your    │
│   answers: 9 of 10 answered. │
│ 1  Danube                    │
│ 2  Canberra                  │
│ 3  — No answer               │
│ …                            │
```

### 4.3 Texts (new keys; bg and de use the words the page already uses — „водещия“, „Spielleitung“, `OP/i18n/bg.ts:76`, `de.ts:76`)

| Key | en | bg | de |
|---|---|---|---|
| `strip.label` | Questions of this round | Въпросите от този рунд | Fragen dieser Runde |
| `strip.answered` | Question {no}, answered | Въпрос {no}, с отговор | Frage {no}, beantwortet |
| `strip.empty` | Question {no}, no answer yet | Въпрос {no}, още без отговор | Frage {no}, noch ohne Antwort |
| `strip.live` | Question {no}, on the big screen now | Въпрос {no}, сега на големия екран | Frage {no}, jetzt auf dem großen Bildschirm |
| `strip.todo.one` | 1 question without an answer | 1 въпрос без отговор | 1 Frage ohne Antwort |
| `strip.todo.other` | {n} questions without an answer | {n} въпроса без отговор | {n} Fragen ohne Antwort |
| `earlier.title` | Earlier question — you can still change it | По-ранен въпрос — още можете да го промените | Frühere Frage – Sie können sie noch ändern |
| `earlier.back` | Back to question {no} | Към въпрос {no} | Zurück zu Frage {no} |
| `earlier.moved` | Question {no} is on now | Сега е въпрос {no} | Jetzt läuft Frage {no} |
| `earlier.movedSaid` | Question {no} is on the big screen now. | На големия екран вече е въпрос {no}. | Auf dem großen Bildschirm läuft jetzt Frage {no}. |
| `pad.changeRound` | You can change it until the round ends. | Можете да го смените до края на рунда. | Sie können sie bis zum Ende der Runde ändern. |
| `pad.timeSoft` | Time is up for this question. | Времето за този въпрос изтече. | Die Zeit für diese Frage ist um. |
| `pad.timeSoftText` | You can still answer until the round ends. | Още можете да отговорите до края на рунда. | Sie können noch bis zum Ende der Runde antworten. |
| `handed.wait` | Handing in your answers… | Предаваме отговорите ви… | Ihre Antworten werden abgegeben … |
| `handed.ok` | The quizmaster has your answers: {have} of {of} answered. | Водещият има отговорите ви: {have} от {of} с отговор. | Die Spielleitung hat Ihre Antworten: {have} von {of} beantwortet. |
| `handed.missing` | The quizmaster's screen has {have} of your {sent} answers. Tell the quizmaster now. | На екрана на водещия са стигнали {have} от вашите {sent} отговора. Кажете на водещия веднага. | Bei der Spielleitung sind {have} Ihrer {sent} Antworten angekommen. Sagen Sie es der Spielleitung jetzt. |
| `handed.list` | Your answers this round | Вашите отговори в този рунд | Ihre Antworten in dieser Runde |

`pad.changeRound` replaces `pad.changeOne`, `pad.changeDigit` and `pad.changeMany` ("while the time runs", `OP/i18n/en.ts:63-65`) whenever the show declares a round. The bg and de plurals and the German should be read by Moni or a native speaker.

### 4.4 States

- **Empty:** gold chip, pad empty, no status line.
- **Saved:** check on the chip, "Saved." with `pad.changeRound`.
- **Sending:** today's line (`OP/i18n/en.ts:66-67`).
- **Offline:** today's banner (P7) and `pad.away`; the strip stays readable.
- **Refused late:** today's "did not arrive in time" (`OP/i18n/en.ts:84-87`).
- **Locked:** the strip goes; the list of mock (7) stays.

### 4.5 Accessibility

- The strip is a `nav` with `strip.label`. Each chip is a button with its state in its name and `aria-current` on the viewed one.
- Opening a question moves the focus to its title, as screens do today (`OP/views/frame.ts`, `title`).
- "Question 5 is on now" is said once in a polite live region. It never moves the focus.
- The live dot does not pulse under `prefers-reduced-motion`.
- No state is told by colour alone: check, dot and alert are shapes.

## 5. Host side and the big screen

- Marking shows each team's last answer. No new host control and nothing new on the big screen.
- The host's tip for a game played online gains one sentence: "Teams can change the answers of a round until you leave its questions." (Tips: `docs/DECISIONS.md` 2026-12-17.)
- The phone's mirror of the stage's screens is `OP/views/stage.ts:216` (`stageView`). Only its "round is over" screen changes. I found no "0.6x" scale in the phone or host CSS, so I could not check that part of the request against code.

## 6. Tasks

| # | Task | Files | Done when |
|---|---|---|---|
| A1 | Pyramid fix | **Released in 0.82.1**, as `OpenQuestion.more` (DECISIONS 2026-12-26) | done |
| A2 | Receipt: protocol, relay, host, phone model. The "handed in" screen is B5. | `OC/results.ts`, `phone-sheet.ts`, `phone-round.ts`; `OH/sync.ts`, `game/round-sheet.ts` | done 2026-12-27 |
| B1 | Protocol fields, `sheet` capability, guards, limits | `OC/protocol.ts`, `parts.ts`, `guards.ts`, `limits.ts` | done 2026-12-27 |
| B2 | Room: sheet, one acceptance rule, look-up, lock with `last`, close path | `OC/room-sheet.ts` and the `room-*.ts` around it; no change in `R/` | done 2026-12-27 |
| B3 | Host: `earlier`, `round`, `soft`, `last`; the round's set; the switch | `OH/game/round-sheet.ts`, `gathered.ts`, `show-round.ts`, `saved-round.ts`; `app.config.ts`, `app/vite.config.ts`, `miniapp/src/play/online-host.ts` | done 2026-12-27 |
| B4 | Phone model: answers for earlier questions, soft clock, resend | `OC/phone-model.ts`, `phone-answers.ts`, `phone-round.ts` | done 2026-12-27 |
| B5 | **Done 2026-12-27** (§4.0). Phone UI: strip, earlier view, return button, round-over list, texts ×3 | `OP/screen.ts`, `OP/views/question.ts`, new `OP/views/strip.ts`, `OP/states.ts`, `OP/pads/status.ts`, `OP/styles/question.css`, `OP/i18n/{en,bg,de}.ts` | 320–430 px, light and dark, axe clean. `/join` first load stays under 40 KB (`scripts/size-check.ts:82`; 22.5 today; guess: +1.5 to 2.5 KB). |
| B6 | **Done 2026-12-27.** e2e against the local room, two phones | `tests/online/earlier-*.spec.ts` (support in `tests/online/support/round-page.ts`) | See the walk below. |
| B7 | **Done 2026-12-27.** Docs and texts | `docs/how-to/play-online.md:47` ("until the time is up or the quizmaster moves on" becomes untrue), `docs/reference/limits.md:191`, quiz Help and FAQ in `app.config*.ts`, `docs/online/SPEC.md` O3/O5/B4, `ARCHITECTURE.md` §4/§6, `DECISIONS.md`, `STATUS.md`, `CHANGELOG.md`, guide pictures (`pnpm docs:images:online`) | `pnpm verify` green. |

The e2e walk for B6:
1. The host goes fast through questions 1–4.
2. Phone A opens question 2 and changes it.
3. The host moves to question 5 while A is typing: A stays, sees the button, and returns.
4. Phone B reloads and sees its earlier answers.
5. The round ends: both phones show "handed in", and marking shows the changed answer.
6. An answer sent after the lock is refused.

A trial build with the switch on (2026-12-27, before any phone screen was changed) passed 51 of the 52 online e2e tests. The other,
`tests/online/pyramid-ten.spec.ts:161`, expects "The question is closed" once an ordinary question's time is up: that is the rule E4
changes, so the test changed with the switch, in B6.

On B7: no new data is collected, so a legal reviewer should only confirm that Privacy and Terms say nothing about when an answer becomes final. I did not find such a sentence, but I did not read the whole of the legal texts.

The switch: `online: { rooms: ROOMS_ORIGIN, earlierAnswers: "round" }` in `app.config.ts`. The room deploys before the site.

## 7. Risks and open points

1. **Settled:** Cloudflare's limits (STACK §2, §5) and the receipt's comparison (§2.6).
2. **A phone's attachment between two locks:** measured (§2.3); only answers near the length limit, more than 15 of them between two locks, are refused, and the phone is told.
3. **Settled:** the strip wraps; Moni was shown the pictures (P9a–P9d).
4. **Decision for Moni:** advisory clocks are the default (E4, E9). If he wants strict-clock games too, the lobby needs a toggle.
5. **Rounds longer than 25 questions:** the oldest earlier questions drop out of the window and cannot be changed (`RoundItem.isOpen` is `false` while the round is open); what the team gave stays and counts. **Settled:** the phone says so (`pad.tooFar`).

6. **Settled 2026-12-27:** a round whose questions follow by themselves (the default) would end 2.5 s after its last question's time,
   exactly when the teams catch up. It waits for the host now (E3).

## 8. What the design had wrong

- **A `sheet` column with `upTo` per seat** is not needed: `frozen` with each answer's running number does it, and a set sent twice or lost does no harm.
- **"The lock prunes the attachments":** it does not have to. The next answer of a phone drops what was gathered.
- **`have` as question numbers** cannot see an older version of an answer (§2.6).
- **Only the changed questions in `answers`:** the whole sheet is sent; it is small, and a lost set repairs itself.
- **`online.shut` as a list of rounds and `takenAt`:** one live sheet with its own key says both, and "Start the game again" needs no clean-up.
- **"A shut round never opens again":** true for its asked questions. Read literally, one Back to the rules screen would have left the rest of the round unanswerable.
- **The pyramid without a round:** it declares one (without `soft`), else its teams would get no receipt — the round where answers were lost.
- **The worst case of the sheet** is not 420 KB but, with answers as large as a frame allows, 2.6 MB; bounded in `limits.ts`.

## 9. Review 2026-12-27

A second reading of A2 and B1–B4 found nine ways a phone could wait for ever, say "held" wrongly or lose a change without a
word. All nine were real; each has a test in `online/test/round-review.test.ts` (or the file named) that failed first. The
protocol stays 1, no limit moved, and with the switch off the frames are still those of 0.82.1 (`earlier-off.test.ts`).

| # | What went wrong | Now |
|---|---|---|
| 1 | A phone that reloaded or was away while the host's link was down never heard the receipt, nor the reveal's result | After every reconnect the host tells both again (`sync.ts` `forgetTold`): all receipts, and results up to half of what the room takes in 10 s, the newest question first. A phone keeps a receipt that comes before its sheet does |
| 2 | A team that joined while the host was away and whose phone then slept was removed, with its answers (**live in 0.82.1, with either switch value**) | Any listed seat that is not `gone` and was not removed gets its team, in the lobby too. Lobby teams the room no longer lists leave first, so a full lobby has the place. A removed seat's number is never given again: that team comes back as a new one. A game of 13 teams still has no place: the room is told, as before |
| 3 | After points typed by hand the sheet kept the old answers, yet the receipt had the new numbers | The answers are kept; the points stay as typed. The receipt's numbers are read off the sheets themselves, so a number always stands for an answer that is there |
| 4 | A change typed offline was gone when the phone came back in the next round | It is a late change of its own round until it was shown (`phoneLateBefore`), and never goes into a new sheet that asks the same question |
| 5 | The switch turned off by a reload left the phones waiting | The sheet decides, not the switch: a round ends the way it was begun, in both directions (`Online.sheetless`). A room without sheets is sent no receipt |
| 6 | Back to a question closed on an earlier sheet shut the live one, and closed the question on show for good | `last` only when the target asks nothing of the round (E3). When the host then leaves the round from that closed question, the sheet's last question opens once more for the lock that shuts it. §8 stands: after a Back **out** of the round, what was not asked gets a new sheet |
| 7 | "Held" while a change had been refused for its size | The phone keeps it, sends it again after the next lock, and counts it as late if the round ends first (`phone-sheet.test.ts`) |
| 8 | After a reload the round-over list was empty | The room keeps the round's questions with the sheet (in `frozen`, never sent to the host) and lists them, `SheetPicture.questions`, in the picture of a phone that comes `back` to a shut sheet: words cut to 200 letters, of a choice only the options picked. When a frame is too small, the words shrink before any answer goes (`sheet-limits.test.ts`, `services/rooms/test/room-sheet.test.ts`) |
| 9 | A set that says nothing of a team's seat (its phone left the game) deleted the team's answers | Only a set that has the seat's running number changes its answer |

**Found by the new random test, not on the list:**
- After "Start the game again" the room still gave a phone that reloaded the old game's shut sheet, and no receipt of it could
  come. The host's next `show` now says `over: true` and the room drops the sheet.
- A team that joined after every team's points were typed by hand opened the question again: the other phones showed it empty and
  called that "held". It stays closed, as it does in a round without typed points.
- While the host looks at a question closed before (finding 6), the live sheet is not on show. The room now still writes what a
  phone's socket holds of it when that phone drops, and a change typed meanwhile goes out once the sheet is back; it is not called late.
- The set that ends a round in which every team's points are by hand opened its question again, when a team had joined meanwhile.

**The random test** (`round-evening.property.test.ts`, `evening.ts`): 300 evenings that go on after a round is left, with jumps, Back,
restarts of the game and of the room, typed points, lost links, reloads, late teams and teams that leave; the time runs out too, and the questions follow by themselves but never out of a round. Findings 1, 2, 3, 4, 6, 9
and the restart were put back one at a time: it fails for each. A run by hand over 14,000 more evenings with other seeds is clean; the last two mistakes above came from such runs.

**For the phone's screens:** `phoneLateBefore(model)` gives `{ question, given, counts }` per change that came too late in a round
before the one on show. Once the page has shown it, or the `late` of `phoneHandedIn`, it sends the input `{ type: "lateShown" }`.

**Left as it is:**
- The room restarts, and a phone that was away then returns only in the next round: the host keeps one round's receipt, so that
  phone cannot tell whether its last answers arrived.
- The host goes back into an earlier round after the next one's opening was shown: the phones do not get that round's results again
  (older than this feature).
