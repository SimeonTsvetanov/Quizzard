# Playing alone (one team) — SPEC

Status: **approved by Moni on 2026-12-08** ("всичките както ги препоръчваш"); plan: [SOLO-PLAN.md](SOLO-PLAN.md). Ships as 0.57.0, before German.
Source: Moni, 2026-12-08. A friend made a quiz and played it on a phone; he wanted to tap the right answer or type
it, and could not: the stage only shows the questions, and a host enters each team's points after the round.

## 1. What it is

A game with **exactly one team** is a solo game. The person answers **on the slide**: taps an option, or types
the answer. Tapped answers are scored by the app. Typed answers are marked right or wrong by the person after the
round, on the screen that shows the points. A game with two or more teams plays exactly as today.

## 2. Rules

- **S1 · One team is allowed.** The teams screen takes 1–12 teams (today 2–12, `MIN_TEAMS`). It gets a
  **"Play alone"** button (one tap leaves one team; the default is four, and removing three by hand is not a way
  anyone finds); "Add team" turns it back into a normal game. Solo is never a saved switch: it is
  `teams.length === 1`. A team added in the middle of a solo game makes it a normal game; the points so far stay.
- **S2 · Answering on the slide** (solo only; in a normal game the options stay painted text):
  - `choice`, one right option: the options are buttons; a tap picks one, a tap on another changes it.
  - `choice`, several right options: each tap switches an option on or off.
  - `trueFalse`: two buttons.
  - `open`: a text field (300 characters, `ANSWER_TEXT_MAX`). `number`: a number field.
  - The answer is kept at once and can be changed while the question is on show. It is final when the time runs
    out or the person moves on. No answer is a wrong answer.
- **S3 · Scored by the app, never by hand:** `choice` (right when the picked options are exactly the right ones:
  all or nothing), `trueFalse`, and the Safe's `digit`. The person cannot change these marks.
- **S4 · Typed answers are marked by the person:** `open` and `number`. The app proposes "right" only for a perfect
  match (letter case and extra spaces ignored; a number equal to the answer's value) — "D. Bush" for "George Bush"
  cannot be guessed. Every typed answer, proposed or not, can be switched between right and wrong on the score
  screen. An empty typed answer is wrong and needs no mark.
- **S5 · The score screen of a solo round** lists the round's questions instead of the points stepper: the
  question's number, **your answer**, **the right answer**, the mark (a fixed ✓ or ✗ for S3; two buttons ✓ / ✗ for
  S4) and the points it gave. The round's points are the sum of the points of the right answers (the question's own
  points, else the round's; the Safe's bonus when all five digits are right). The sum is stored as the round's score
  of the one team, so the board, the Scores dialog and the final work as today and carry the points forward.
- **S6 · Nothing moves on with an unmarked answer.** While a typed answer of the round has no mark, "Next" on the
  score screen does not go on: a bubble says "Mark each typed answer as right or wrong first" and the first
  unmarked answer gets the focus. The check runs on every press.
- **S7 · A short bubble whenever one team is chosen** (teams screen, every time, not once): "Playing alone: tap or
  type your answer on the screen. Tapped answers are scored for you. Typed answers you mark right or wrong yourself
  after the round." It lives in the player, so the exported one-file quiz shows it too.
- **S8 · The answer slides** (after the round's questions, as today) show the person's own answer next to the right
  one: a right pick with a check, a wrong pick crossed and the right option marked.
- **S9 · Rounds without answers on the slide** (first version, §6 Q1): Golden pyramid, Laugh and Task rounds keep
  today's entry — the person gives their own points with the stepper. The Laugh round's "two prizes" text gets a
  one-team wording. The Safe is automatic (S3).
- **S10 · What cannot happen with one team stays away:** the tie and tiebreak screens (they need a shared first
  place). The final shows one place on the podium and "X of Y points".
- **S11 · Saved games.** The answers and marks are new optional parts of the saved game (`player/src/game/save.ts`,
  version stays 1; a saved game without them reads as "no answers"). A saved game with one team is no longer thrown
  away. The exported file keeps them the same way (`quizzard-play:<quizId>`).
- **S12 · Two windows.** With the audience window open, answers are given in the window that has the controls; the
  other one shows them and takes no taps.

## 3. Where the change lands (from the code as of 0.56.0)

| Part | File | Change |
|---|---|---|
| Team range | `core/src/limits.ts`, `ops.ts` `setTeams`, `player/src/game/create.ts`, `step.ts` `removeTeam`, `save.ts` `readTeams`, `views/teams.ts` | 1 team allowed; "Play alone"; the S7 bubble |
| State | `player/src/game/state.ts`, `step.ts` | `answers[questionId]`, `marks[questionId]`; actions to answer and to mark; the S6 guard on `next` (`ui/guards.ts` blocks nothing on `next` today) |
| Marking | `core` (pure, tested) | `markOf(question, given)` → right, wrong or "ask the person"; the round's points from the marks |
| Slide | `player/src/render/answers/choice.ts`, `true-false.ts`, `open.ts`, the number renderer | options as buttons and a field, solo only; the creator's thumbnails stay as they are |
| Score screen | `player/src/views/score.ts`, `recap.ts` | the S5 list in place of the stepper |
| Texts | `player/src/i18n/*` (en, bg) | new lines |

All paths are under `miniapps/quiz/packages/`.

## 4. Not in this version

Players on their own phones joining a host's game (VISION "Teams join on their phones" is another feature). Fuzzy
matching of typed answers. A time bonus or streaks. Solo answering in the Golden pyramid (several typed answers
per question): §6 Q1.

## 5. Risks

- **Size.** The player template is 87.4 KB of its 88 KB budget and the heroes 50.9 of 51 (0.56.0). This feature
  will not fit in 0.6 KB. The budget is raised only with measured numbers and a DECISIONS entry: the build reports
  the number first, then Moni decides.
- **Timer and auto-advance.** When the time runs out the slide moves on by itself: a half-typed answer is kept as
  typed.
- **Heroes.** The board and ceremony scenes are written for ranks (others clap, a team sulks): they need a look
  with one hero.

## 6. Decided by Moni (2026-12-08)

- **Q1 · Special rounds:** as in S9 — the Safe is automatic; Golden pyramid, Laugh and Task keep the points by hand.
- **Q2 · When the right answer shows:** after the round's questions, as at a quiz night (S8).
- **Q3 · Order:** before German: playing alone is 0.57.0, German 0.58.0.
- Still his to decide, with the measured numbers: the size budgets (§5).

## 7. Done when

A quiz with choice, true/false, open and number questions is played alone on a phone from the teams screen to the
final: tapped answers give their points with no entry; a typed answer that is not marked stops "Next" with the
bubble; marks can be changed until the round's score screen is left; the board shows the sum; closing and opening
the game again keeps answers and marks; the same in the exported file; a game with two teams looks and plays as in
0.56.0 (the existing e2e stay green, unchanged). Unit tests for marking and points, e2e on phone and desktop, axe
on the new screens in light and dark.

## 8. The Golden pyramid alone (2026-12-15)

Source: Moni, 2026-12-15, after playing 0.65.0 alone: "ако рунда е златна пирамида не става, не е обмислено. Трябва
да може където пише напишете 1 … 2 … 3 … 4 отговора да е поле и като кликнеш на него да може да се въвеждат
отговорите". This replaces S9 and §6 Q1 for the Golden pyramid; Laugh and Task stay by hand.

- **P1 · The field.** On the pyramid's screen of a solo game, the line "Write N answers" under each question is a
  field (a button that looks like one). Empty, it shows those words; filled, the answers typed ("Rome · Paris").
  The "write your answers on paper" line is gone from this screen.
- **P2 · Entering.** A tap on the field opens a window (the player's own dialog, centred on a phone too, as its Scores window) with the question's text and N numbered
  text fields — question 1 has one, question 4 has four. Enter moves to the next field and closes after the last;
  "Done" closes. Every keystroke is kept at once (S2), so closing loses nothing. The timer keeps running under the
  window; when it runs out, or the screen changes, the window closes and what was typed stays.
- **P3 · Final** as S2: when the pyramid's screen is left for a later one or its time runs out, all four questions
  are final and their fields say "Your answer is final".
- **P4 · Marks, one per answer.** Each typed answer is worth 1 point (10 in the round), marked on its own, as S4: the
  app proposes "right" when the answer matches an accepted one perfectly (case and extra spaces ignored); the person
  switches any typed answer between right and wrong on the score screen. Fixed wrong, with no mark to give: an empty
  field, and the same answer typed a second time in one question (it counts once).
- **P5 · Score screen** (S5, S6): under each question's number, one row per answer asked for — the answer given,
  ✓ / ✗, its point — and the accepted answers once per question. "Next" waits for every typed answer's mark.
- **P6 · Answer slides** (S8): each question's reveal also shows the person's own answers.
- **P7 · Two windows** (S12): the entry window opens only where the controls are; the other window shows the fields
  with what was typed.
- **P8 · Saved games.** The answers and their marks are optional parts of the saved game, version still 1. A solo
  game saved by 0.65.0 or older that is already past a pyramid's question screen keeps that round by hand (its
  questions were never made final there), and so does one saved on that screen with its time already run out, so
  nobody loses the points of a round played on paper.
- **P9 · A game with two or more teams** shows and plays the pyramid exactly as in 0.65.0.

**Done when:** a pyramid round is played alone on a phone and on a desktop from its rules to the leaderboard — tap a
field, type, close, change an answer, let the time run out — and the board shows the sum of the right answers; a
reload keeps answers and marks; the same in the exported file; unit tests for judging and points, e2e on phone and
desktop, axe on the pyramid screen with the window open and on the score screen, light and dark.
