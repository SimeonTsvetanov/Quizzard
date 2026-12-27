# EARLIER-ANSWERS — answers to the earlier questions of the open round (design, ready for `docs/online/EARLIER-ANSWERS.md`)

> **Status 2026-12-26: designed; A1 (the pyramid fix) released in 0.82.1, the rest not built.** Asked for by Moni after a real game on 2026-12-25. Pictures: mock-ups P9a–P9d
> (`docs/online/screens`). Coordinator's changes to the design below, which win where they differ:
> 1. The strip **wraps** to a second row past six chips; it never scrolls sideways (§4.1, risk 5).
> 2. The chip being **viewed** has the accent fill; the one on the big screen now has the accent number and its own mark; a check
>    = answered, a dash = no answer yet. The "n questions without an answer" button stands under the pad.
> 3. Task A1 is done differently: the open question keeps its screen's questions from the opening (`OpenQuestion.more`) until the room
>    froze them. Build on the code as it is after that fix, not on §2.4's description of A1.

Read-only design at `c66ec86`; nothing was built or run. Every code claim carries the file:line I read; guesses are marked. Honest size: **2–3 builder days, not 1–2**; it splits into step A (half a day, the pyramid fix and the honest "handed in" state) and step B (the earlier questions).

Paths: `OC/` = `miniapps/quiz/packages/online-core/src/`, `OH/` = `miniapps/quiz/packages/online/src/host/`, `OP/` = `miniapps/quiz/packages/online/src/phone/`, `P/` = `miniapps/quiz/packages/player/src/`, `R/` = `services/rooms/src/`.

## 0. What the code does today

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
- **E3 · When it locks.** The sheet shuts for every team at once when the host leaves the round's questions (Next to "The round is over", a jump, Back out of the round). A round with one clock for the whole round (the pyramid, `P/game/kinds.ts:49`) also shuts when that clock ends, as today. A shut round never opens again, also when the host walks back into it.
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
- **E9 · The switch is one line.** `online.earlierAnswers: "round" | "off"` in `app.config.ts`, beside `online.rooms` (`app.config.ts:165-169, 417`), default `"round"`. With `"off"` the host never declares `earlier` and clocks are hard, as today. No per-game switch in the first version; a lobby toggle is a later decision for Moni.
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

### 2.2 New fields and frames

| Where | Addition |
|---|---|
| `Show` `question` (`OC/protocol.ts:103`) | `earlier?: PhoneQuestion[]` (at most `EARLIER_MAX` = 24, oldest first); `round?: string` (sheet key: round id + play counter); `soft?: true` (the clock is shown, not enforced) |
| `HostUp` `lock` (`OC/protocol.ts:200`) | `last?: true` — this lock shuts the sheet |
| `HostUp` | `receipt { n, to: Record<Seat, { round, have: number[] }> }` — question numbers the host holds an answer for; relayed, never stored |
| `HostPicture` (`OC/protocol.ts:165-175`) | `sheet?: true` (the room can do this) |
| `FrozenSet` (`OC/protocol.ts:139-141`) | `round?: string`; `more` may also carry earlier questions (guard limit `MORE_MAX`, `OC/parts.ts:58, 124`, becomes `ASKS_MAX − 1 + EARLIER_MAX`) |
| `PhonePicture` (`OC/protocol.ts:178-194`) | `ownEarlier?: OwnAnswer[]`; `shut?: true` |
| `PhoneDown` | `receipt { round, have }` |

### 2.3 The room's rule

- **Sheet.** A new row column `sheet` (JSON `{ key, upTo: Record<Seat, n>, shut }`), added the way `ADDED_COLUMNS` adds columns (`R/store-rows.ts:9-12`). A `show question` with another `round` key starts a new sheet: `opening + 1`, `frozen = null`. The same key keeps `opening` and `frozen`. A show without `round` (old host, or the switch off) behaves exactly as today.
- **Accept.** `questionOnShow` reads `q`, `more` and `earlier` (`OC/room-phone.ts:73-76`). The answer is taken while the sheet is not shut and the show is a question. That includes the short `locked` moment between two questions; today that moment answers `refused late` (`OC/room-phone.ts:88`). The deadline is enforced only when the show is not `soft`.
- **Look up.** A seat's answer to a declared question is the newest held or saved entry of this opening with `n > upTo[seat]`; otherwise `frozen[q].by[seat]`. This replaces `heldOf` (`OC/room-view.ts:91-98`).
- **Lock.** It freezes every declared question into `row.frozen`, sets `upTo[seat]`, and prunes the merged entries from the attachments. It is still one `putRoom`. It sends `answers` with the screen's questions and the earlier ones whose answers changed; `HostPicture.frozen` carries the whole set. `last: true` also sets `shut`; after that every answer is `refused late`.
- **"Answered" light.** It stays about the screen's own questions (`openQs`), not the earlier ones (`OC/room-phone.ts:98, 111`).
- **Socket closes.** The un-merged held entries go to the seat row, as today, with the condition "sheet open" instead of `state === "open"` (`OC/room-sockets.ts:49-53`).
- **Sizes.**
  - The host cuts `earlier`, oldest first, so its `show` frame stays under 12,000 bytes (limit 16,384, `OC/limits.ts:30`).
  - The room cuts a phone's picture, oldest earlier question first, until it fits `PHONE_DOWN_MAX_BYTES` (32,768, `OC/limits.ts:37`).
  - The attachment limit stays the backstop: `refused size` (`OC/room-phone.ts:104-107`).
  - `HOST_DOWN_MAX_BYTES` (`OH/session.ts:19`) is computed with `EARLIER_MAX`.
  - Worst case for the ledger in the room row is about 420 KB (25 questions × 13 seats × 1.3 KB); typical is under 5 KB.
  - Not verified: the per-row size limit of Durable Object SQLite and the WebSocket message limit. Check both in Cloudflare's docs before building.

### 2.4 Host

- **Which questions are open:** a pure function of the screen and of `online.shut` (round ids, saved) — never of the sheets' final flags. `openQuestion` and `moreOf` drop their `isFinal` filters (`OH/game/settle.ts:55-60`, `OH/game/show.ts:79-84`).
  - A standard question stays open after its time is up.
  - A whole-round screen goes to `locking` with `last` when its clock ends.
  - A marker (`online.takenAt`, the screen index) stops a screen re-opening right after its own lock was answered. Without it the pending move would be held again, because nothing else would say the question is done.
- **`frozen` is accepted** for any question whose round is not shut and whose set carries the current `round` key (today: only the screen's questions, `OH/game/online.ts:79-81`). `frozenSheet` already rewrites the answer and drops its marks when it changed (`OH/game/online.ts:61-72`).
- **`last`:** the held move's target is not an asking screen of the same round. When its set arrives, the round joins `online.shut` and the host sends each seat its receipt. A seat that comes back gets it again, through the same hook that re-sends results (`OH/session.ts:78`, `OH/sync.ts:88-90`).
- **Marking, results, points:** unchanged; they read the sheets, which hold the last answer.

### 2.5 Cost

- **Rows:** none added. A changed answer lives in the attachment like any answer. The lock and the show already write the room row. The receipt is relayed and not stored. Run `pnpm rooms:measure` again; it should still report 224 / 264 / 744 (`OC/room-budget.ts:22` remarks) under `ROOM_ROWS_MAX` 1,000, so `check-config.ts` (`services/rooms/scripts/check-config.ts:75-82`) needs no change.
- **Frames:** one more phone frame per changed answer, inside the 20 per 10 s allowance (`OC/limits.ts:39`), and one host frame per round for receipts.
- **Deploy order:** room first (`[deploy rooms]`, in the morning), then the site. The other order is harmless: without `sheet: true` the host stays on today's behaviour.
- **During a running game:** an old host page never declares `earlier`; old phone pages ignore the new fields.

## 3. Edge cases

| Case | What happens |
|---|---|
| Phone reconnects or reloads mid-round | `back` → the picture carries `earlier`, `ownEarlier`, `own`. Answers still on their way are sent again (`OC/phone-model.ts:186-202`, widened to earlier questions). |
| Host reloads | The room keeps taking answers. The picture's `frozen` is the whole ledger, and the host applies it for unshut rounds of the current key. |
| Two phones of one team | Cannot both be connected: a `back` replaces the older socket and carries its held answers (`OC/room-seats.ts:136-156`). The last running number wins (`OC/room-phone.ts:86`). |
| Answer sent as the round locks | Before the `last` lock reaches the room: it is in the set. After: `refused late`, and the phone shows "did not arrive in time, the saved answer counts" (`OC/phone-model.ts:163-172`). The host's move waits for the set, as today (`OH/game/move.ts:29-33`). |
| Host goes Back to an earlier question of the open round | E7. Leaving it locks again. |
| Host goes Back into a shut or marked round | Nothing opens; phones show "wait", as today (`OH/game/show.ts:135`). Points are corrected by hand. |
| Host offline at a pyramid's time-up | The room's own deadline still refuses, because the pyramid's show is not `soft`. |
| Host plays on "by hand", or the room is wiped | Unchanged (SPEC O8). |

## 4. Phone UI (360 px first)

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
| A1 | Pyramid fix: the questions a screen asks no longer depend on the sheets' final flags | `OH/game/settle.ts`, `OH/game/show.ts`, `OH/game/model.ts` (`shut`, `takenAt`), `OH/game/saved.ts`; tests `online/test/session-pyramid.test.ts`, `show.test.ts` | A unit test lets the pyramid's clock run out, and all four sets reach the sheets. `tests/online/pyramid-ten.spec.ts` shows ten answers at marking. |
| A2 | Receipt and "handed in" | `OC/protocol.ts`, `guards.ts`, `parts.ts`, `room-host.ts` (relay), `phone-model.ts`; `OH/sync.ts`; `OP/views/stage.ts`, `OP/i18n/*` | A property test: after a round locks, the receipt equals the phone's saved set in 10,000 random games. A forced mismatch shows the loud line. |
| B1 | Protocol fields, `sheet` capability, guards, limits (`EARLIER_MAX`, both cuts) | `OC/protocol.ts`, `parts.ts`, `guards.ts`, `limits.ts`; tests `guards*.test.ts`, `limits-sizes.test.ts` | Old-shape frames still read; the largest picture fits 32,768 bytes. |
| B2 | Room: sheet, one acceptance rule, look-up, lock with `last`, close path | `OC/room-phone.ts`, `room-host.ts`, `room-view.ts`, `room-sockets.ts`, `room-data.ts`, `room.ts`; `R/store-rows.ts`, `R/store.ts`; tests `room-pyramid.test.ts`, `room-edges.test.ts`, `same-picture.property.test.ts`, `services/rooms/test/room-evict.test.ts` | The B4 property (phone, room and host agree) holds with earlier answers, drops and reconnects. A row written by the previous release still reads. `pnpm rooms:measure` is unchanged. |
| B3 | Host: `earlier`, `round`, `soft`, `last`; widened `frozen`; the switch | `OH/game/show.ts`, `online.ts`, `move.ts`, `settle.ts`, `OH/sync.ts`, `OH/session.ts`, `app.config.ts`, `miniapps/quiz/packages/miniapp/src/play/online-host.ts` | `"off"` gives today's frames byte for byte (`wanted-frames.test.ts`). The projection property still holds. |
| B4 | Phone model: answers for earlier questions, soft clock, resend | `OC/phone-model.ts`, `phone-answers.ts`; tests `models.test.ts`, `phone-screen.test.ts` | — |
| B5 | Phone UI: strip, earlier view, return button, round-over list, texts ×3 | `OP/screen.ts`, `OP/views/question.ts`, new `OP/views/strip.ts`, `OP/states.ts`, `OP/pads/status.ts`, `OP/styles/question.css`, `OP/i18n/{en,bg,de}.ts` | 320–430 px, light and dark, axe clean. `/join` first load stays under 40 KB (`scripts/size-check.ts:82`; 22.5 today; guess: +1.5 to 2.5 KB). |
| B6 | e2e against the local room, two phones | new `tests/online/earlier-answers.spec.ts` (support in `tests/online/support/`) | See the walk below. |
| B7 | Docs and texts | `docs/how-to/play-online.md:47` ("until the time is up or the quizmaster moves on" becomes untrue), `docs/reference/limits.md:191`, quiz Help and FAQ in `app.config*.ts`, `docs/online/SPEC.md` O3/O5/B4, `ARCHITECTURE.md` §4/§6, `DECISIONS.md`, `STATUS.md`, `CHANGELOG.md`, guide pictures (`pnpm docs:images:online`) | `pnpm verify` green. |

The e2e walk for B6:
1. The host goes fast through questions 1–4.
2. Phone A opens question 2 and changes it.
3. The host moves to question 5 while A is typing: A stays, sees the button, and returns.
4. Phone B reloads and sees its earlier answers.
5. The round ends: both phones show "handed in", and marking shows the changed answer.
6. An answer sent after the lock is refused.

On B7: no new data is collected, so a legal reviewer should only confirm that Privacy and Terms say nothing about when an answer becomes final. I did not find such a sentence, but I did not read the whole of the legal texts.

Order: A1 → A2 (release alone: it fixes the game Moni played) → B1 → B2 → B3 and B4 → B5 → B6 → B7. The room deploys before the site at each step.

## 7. Risks and open points

1. **A1 touches the rule every online question passes through.** The existing suites (`session-lock`, `online-game`, `marking-*`, the 43 online e2e) are the guard. The pyramid diagnosis is from reading only.
2. **The receipt compares question numbers, not content.** It catches missing answers (the pyramid case), not a wrong version of one. The reveal still shows the host's copy (`Result.own`).
3. **Cloudflare limits not verified:** the per-row size and the WebSocket message size (§2.3).
4. **A phone's attachment grows between two locks** when a team changes many earlier answers. The `size` refusal is the backstop, and it should be measured with 24 long answers.
5. **Moni's taste:** a strip that scrolls sideways past seven chips goes against "lists one under the other". The alternative is wrapping to two rows. Show him both pictures before code, as ON-B1 did.
6. **Decision for Moni:** advisory clocks are the default (E4, E9). If he wants strict-clock games too, the lobby needs a toggle.
7. **Rounds longer than 25 questions:** the oldest earlier questions drop out of the window and cannot be changed. The phone should say so; that text is not written yet.
