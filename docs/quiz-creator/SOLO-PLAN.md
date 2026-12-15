# Playing alone (one team) — PLAN (ships in 0.57.0)

Status: **done — live in 0.57.0 since 2026-12-09** (three code reviews after SO-06, DECISIONS 2026-12-08 and 2026-12-09). Spec: [SOLO-SPEC.md](SOLO-SPEC.md) (approved by Moni 2026-12-08). One builder per
task, in order (one working tree); every task ends with `pnpm verify` green except the size line of SO-05 (below)
and with its e2e green in `chromium` and `mobile-chrome`. Paths are under `miniapps/quiz/packages/` unless they start
with `docs/`, `tests/`, `app/`, `content/` or `scripts/`.

Findings from reading the code (0.56.0) that shape this plan:
- One team is refused in six places: `core/src/limits.ts` `MIN_TEAMS = 2`; `core/src/ops.ts` `setTeams`;
  `player/src/game/create.ts` `firstTeams`; `step.ts` `removeTeam`; `views/teams.ts` (no remove button at 2);
  `game/save.ts` `readTeams` (a saved game with fewer than 2 teams is thrown away). Tests pin the 2.
- The game keeps **points per round and team** only (`scores[roundId][teamId]`); the one per-question record is the
  tiebreak's `Shootout.marks`. `save.ts` reads every field by hand and treats a missing optional field as "off"
  (`SAVE_VERSION` 1) — the pattern for the new field.
- The slide (`player/src/render/slide.ts`, sizes in `cqi`) paints options as text (`render/answers/choice.ts`,
  `true-false.ts`, `open.ts`, `number.ts`, `digit.ts`); the creator's thumbnails use the same renderers and must
  not change. `ui/commands.ts` ignores keys typed in inputs; Space on a focused button would still be "Next".
- Nothing guards `next` today (`ui/guards.ts`: removeTeam, restart, shootSkip).
- The player has no tips; the creator's `tipBubble` is not in the exported file. S7's bubble is the player's own.
- Sizes at 0.56.0: player template 87.4 KB of 88 (gzip, `scripts/size-check.ts` `PLAYER_TEMPLATE_BUDGET_KB`), heroes
  50.9 of 51, the creator's first open 69.4 of 75. The tiebreak plan also names a character limit of the exported
  text-only page (AC6): read the current check before SO-05.

## 1. Data

- **Teams:** `MIN_TEAMS = 1`. A quiz whose `settings.teams` is 1 starts as a solo game. Older apps clamp to 2.
- **Core, pure and Zod-free** (`core/src/solo.ts`, exported through `play.ts`; tests with examples and fast-check):
  - `Given`: what the person gave for a question — picked option ids (`choice`), a boolean (`trueFalse`), a text
    (`open`), a text read as a number (`number`, with `parseNumber` of the quiz's language), a digit (`digit`).
  - `isAnswerable(question)`: its answer type is one of those five.
  - `judge(question, given | undefined)` → `{ mark: "right" | "wrong", fixed: true }` for `choice` (picked set equals
    the right set), `trueFalse`, `digit`, and for a typed answer that is empty or missing (wrong);
    `{ proposed: "right" | undefined, fixed: false }` for a typed answer with text: "right" only on a perfect match
    (Unicode case folded, spaces trimmed and collapsed; a number equal to the answer's value).
  - `finalMark(question, given, own: boolean | undefined)`: the fixed mark, else `own`, else the proposal, else
    `undefined` (= not marked yet).
  - `soloRoundPoints(round, answers, marks, rules)`: the points of the questions marked right (the question's own
    points, else the round's) plus what the round kind adds (the Safe's bonus through its existing `ScoreEntry`
    conversion: "digits right" is the count of right digits). `unmarked(round, answers, marks)`: the question ids
    that still need a mark.
- **Game state** (`player/src/game/state.ts`): optional `solo: { answers: Record<questionId, Given>;
  marks: Record<questionId, boolean> }`. `isSolo(state) = state.teams.length === 1`. New actions: `playAlone`
  (teams screen: keep the first team), `soloAnswer` (accepted only on that question's own question screen, while its
  time has not run out), `soloMark` (a typed answer of a round, on that round's score screen). After each of them the
  reducer writes the round's points into `scores[roundId][teamId]` for a round whose questions are answerable, so
  the board, the Scores dialog and the final read what they read today. Rounds without answerable questions
  (pyramid, laugh, task) keep `setScore`. New file `player/src/game/solo-step.ts` (`step.ts` is at its size limit).
- **`next` on a solo score screen** with `unmarked(...)` not empty: the state does not move and carries
  `soloNudge` (a counter) so the view shows the bubble and focuses the first unmarked answer. The timer's own
  auto-advance never skips this screen.
- **Saved game** (`save.ts`): `solo?` read by hand, fitted to the quiz (unknown question ids dropped, a `Given` of
  the wrong shape dropped); `readTeams` takes 1–12. `SAVE_VERSION` stays 1.

## 2. Tasks

| Task | What | Proof |
|---|---|---|
| **SO-01** core | `MIN_TEAMS = 1`, `core/src/solo.ts` and its exports; the tests that pin "1 becomes 2" follow the spec (S1). | unit + property tests; `pnpm verify` |
| **SO-02** game | state, the three actions, `solo-step.ts`, the points written to `scores`, the `next` guard, `removeTeam` down to one, `save.ts`. No UI. | unit tests of the reducer and of save/restore (round trip, a saved game without `solo`, one with a stale id) |
| **SO-03** slide | Solo only: `choice` and `trueFalse` options are buttons (`aria-pressed`, several right → toggles), `open` and `number` a field in place of the empty line, `digit` a one-digit field; the answer is kept at once; locked when the time is out. Keys: Space and Enter on an option or in a field never mean "Next" (`ui/commands.ts`). Targets ≥ 44 px on a phone in both slide shapes; the field ≥ 16 px (no iOS zoom). A normal game and the creator's thumbnails render as before. | `tests/e2e/quiz-solo.spec.ts` (phone + desktop): answer each type, change it, time out; the existing quiz e2e unchanged and green |
| **SO-04** screens | Teams screen: "Play alone", the S7 bubble while one team is chosen, the hint "1 to 12 teams". Score screen of a solo round: the S5 list, ✓ / ✗ buttons for typed answers, fixed marks for the rest, points per question and the sum; the S6 bubble and focus. Answer slides: the person's own answer next to the right one (S8). Scores dialog: a solo round scored from marks is read only. Texts in `player/src/i18n` (en, bg), new files. | e2e: the gate (Next refused, bubble, focus), marks change the sum, board total; axe light + dark |
| **SO-05** one team everywhere | Board, final (one podium place, "X of Y points"), heroes scenes with one hero, Laugh's one-team wording, pyramid/laugh/task by hand, tie and tiebreak never shown; the exported file plays solo and keeps answers after a reload; S12 with the audience window. **Sizes:** report the measured numbers; do not edit a budget — Moni decides (SPEC §5). | `tests/e2e/quiz-solo.spec.ts` full walk to the final on phone + desktop, `quiz-solo-export.spec.ts`; `pnpm verify` green except a size line that is over, listed with its number |
| **SO-06** texts and docs | `docs/quiz-creator/SPEC.md` (teams 1–12, solo), the quiz Help (one question "Can I play alone?"), user docs page (`docs-writer`), the quiz-maker tool page fact "1–12 teams" in en + bg (the page is touched: re-read the six Kahoot! sources first, DECISIONS D6), CHANGELOG, version 0.57.0. | `pnpm verify`, `pnpm docs:check` |

Then: `code-reviewer` on the whole diff, fixes, Chromium CI on the branch, pictures of the new screens and the
size numbers to Moni, release on his "пускай".

## 3. Rules for every task

- A game with two or more teams must look and play exactly as in 0.56.0: no existing e2e is edited to make it pass,
  except a test that pins "fewer than 2 teams" (S1).
- Solo is derived (`teams.length === 1`), never a stored flag; no new storage key.
- Every visible string in en and bg; UI words from the existing vocabulary (`player/src/i18n`).
- New code in new files where a file is near 300 lines; no hard-coded sizes or colours (design tokens, `cqi` on the
  slide).

## 4. The Golden pyramid alone (SOLO-SPEC §8, 2026-12-15) — 0.66.0

| Task | What | Done when |
|---|---|---|
| **SP-01** logic | Core: `Given` of type `list` (one text per answer asked for), judging per answer (P4), `isAnswerable` for a pyramid's `list`, the round's points and the unmarked answers per answer. Player game: `cleanGiven` for a list (as many texts as `pyramidAsks`, each cut to the answer's length), the pyramid's one screen takes the answers of its four questions and makes them final when left or timed out (P3), marks per answer, saved games (P8, the by-hand rule for older saves), the exported file's store. No view yet: the pyramid alone must still be playable by hand until SP-02 lands, or SP-01 and SP-02 ship together. | unit tests for every rule of P3, P4, P8; `pnpm verify` |
| **SP-02** screens | The field and the entry window (P1, P2, P7), the score screen's rows (P5), the answer slides (P6); texts en, bg, de; `solo.onPaper` off the pyramid; quiz Help and the user page `docs/how-to/play-a-quiz-alone.md` (pictures with `pnpm docs:images`, only the changed ones kept); CHANGELOG, version 0.66.0. Targets of 44 px on a phone also when the questions are drawn smaller to fit. | `tests/e2e/quiz-solo-pyramid.spec.ts` (phone + desktop, reload, time out, two windows) and the exported file; axe light + dark; `pnpm verify`; sizes reported, no budget edited |

