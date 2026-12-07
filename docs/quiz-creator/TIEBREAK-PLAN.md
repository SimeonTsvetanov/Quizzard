# Quiz — Tiebreak questions ("shootout"): PLAN (ships in 0.43.0)

Status: built and released in 0.43.0 (2026-12-01; tasks TB-01 … TB-11 and the review round are recorded in DECISIONS 2026-12-01). Plan of 2026-11-30, revised after two critiques (log at the end). Owner request (Moni, 2026-11-30): reserve
questions played only when two or more teams finish level on FIRST place; by hand a special round with any number
of questions (3 to start), by AI always 5 filled in; sudden death with the heroes going to the shootout. Decisions
1–6 of the brief are taken; this plan decides the rest (§10) except AC6 (§5.9: asks Moni). Copy this file to
`docs/quiz-creator/TIEBREAK-PLAN.md` in TB-01.

Findings from reading the code that shape this plan:
- No number answer type exists (answers: `open choice trueFalse list digit none`; `digit` is 0–9 for the Safe).
  A new answer type `number` is needed — the smallest honest "closest wins" is a number + optional unit.
- A round kind without `shape` keeps its questions free (add/remove/reorder, any answer type) — what the tiebreak
  needs; `screens()` returning `[]` keeps it out of the played flow in this AND older versions (`create.ts`:
  `rounds.get(kind)?.screens(round) ?? []`). `isValidQuestion` skips unknown answer types: older apps open it.
- 110 places read `quiz.rounds` (media use, music, ids, validation, duplicate, export, print, AI check): a separate
  `quiz.tiebreak` field would be missed by every one of them. So the tiebreak is a ROUND; the places that count or
  number rounds exclude it (§1.3), and the core keeps it single and last (§1.4 `normalizeTiebreak`).
- `roundIds(state)` (scores) collects every screen's `roundId` → tiebreak screens must be skipped there.
- `ScreenKind.isSkipped(state)` gets no screen: per-question skipping needs `isSkipped(state, screen)`.
- `game/step.ts` 335 raw lines, `player/src/i18n/en.ts` 295, `draft/guide.ts` 280, `draft/convert.ts` 362 raw:
  new code goes to new files. AC6: the exported text-only page without heroes blocks is ~393.5 K of 400 K
  characters; template main gzip 75.9 of 80 KB; heroes block ~45.0 of 45 KB. The tiebreak's main-side code
  (~11–14 K characters, ~2.2 KB gzip) does not fit AC6 as it is (§5.9, TB-07).

## 1. Data model (format version stays 1)

### 1.1 Answer type `number` (core `answers/number.ts`, shapes in `answers/shapes.ts`)
Schema `{ type: "number", value?: finite number, unit?: string }` — NO limits in the schema (`open()` never locks
out a saved quiz, `limits.ts` header). Ops, the editor and the readers clamp: |value| ≤ `NUMBER_MAX_ABS` (1e12),
rounded with `Math.round(v * 1000) / 1000` (never an integer test: 1.005·1000 is not whole), `unit` cut to
`NUMBER_UNIT_MAX` (20). Not complete until `value` is set. Hand-written `isNumberAnswer`, `numberValue(answer) →
number | null`, `numberReveal(answer, labels)` (new optional `RevealLabels.formatNumber`, left out = `String`) in
`shapes.ts` (Zod-free, reached by `play.ts`); Zod schema in `number.ts`; `shapes.test.ts` holds both alike.
`parseNumber(text, lang) → number | null` (Zod-free, `answers/number-text.ts`, exported through `play.ts`), language-
aware: trims; spaces / NBSP / thin spaces between digit groups are grouping; a leading `-`. EN: `.` is the decimal
mark, `,` only groups (`1,000` → 1000, `8,849` → 8849; a comma not in 3-digit groups → `null`). BG: one `,` or `.`
is the decimal mark (`8849,86`); grouping is space only. Anything else → `null`. Every field that uses it shows the
value read beside it ("read as 1 000"). Registered after `digit` in `createRegistries()`; offered in every FREE round
(standard and tiebreak; §10.2), reveal "8 849 m" in the player's number format.

### 1.2 Round kind `tiebreak` (core `rounds/tiebreak.ts`, listed in `rounds/kinds.ts` LAST)
```ts
export const TIEBREAK_KIND = "tiebreak";
export const TIEBREAK_START = 3;      // questions of a tiebreak added by hand
export const TIEBREAK_AI = 5;         // questions the AI always writes
export const tiebreakRound: RoundKind = { id: TIEBREAK_KIND, apart: true, minQuestions: 1, newAnswerType: "number", screens: () => [] };
```
- `RoundKind` gains `apart?: true` ("played only to settle a shared first place after the last round; never in
  round counts, numbering, menus or the flow; one per quiz, last"), `minQuestions?: number` (read by
  `canRemoveQuestion`, `moveQuestion`, `deleteQuestion` — no kind switch in ops or screens) and `newAnswerType?:
  string` (what `addQuestion` uses when no choice is given, before `round.defaults.answerType`). No `shape`.
- Round defaults of a new tiebreak: `seconds` 30, `points {value:1}` (schema needs it; never added up or shown),
  `questionKind` first kind, `answerType` **`"open"`** — an older Quizmage that copies these defaults (its `addRound`
  copies the last round without a shape) or adds a question there must get a type it knows; this version reaches
  Number through `newAnswerType` (DECISIONS: trade-off). No rules stored (§3.3, §5.3); name from the caller.
- Helpers (Zod-free, in `rounds/tiebreak.ts`, exported by `play.ts` and `index.ts`): `isApart(round, kinds)`,
  `playedRounds(quiz)` (rounds minus apart), `tiebreakOf(quiz)` (the FIRST apart round), `shootoutQuestions(round)`
  = questions with a non-empty prompt and, for a `number` answer, a value (an unfinished one is left out of the
  game, still listed as unfinished in the creator), `shootoutPlaces(round) → PlayerScreen[]` = `shootout` + per
  played question `shootout-question`, `shootout-answer` (`SHOOTOUT_SCREENS`).

### 1.3 Ops and where the round is excluded
- `ops.ts`: `insertRound(quiz, round)` = before the tiebreak if there is one, else at the end — used by `addRound`,
  `addRoundOfKind`, AI rounds (`jobs.ts` "add rounds"). `addRound` copies defaults of the last round with no shape
  AND not apart. `canAddRound` counts `playedRounds`. `moveRound`: the tiebreak never moves; others are clamped
  before it. `duplicateRound`: refused for an apart round. `totals()`: played rounds only. `duplicateQuiz` copies it.
- `tiebreak-ops.ts`: `addTiebreak(quiz, name, env)` — same quiz when one exists; 3 new `text` + `number`
  questions; at the end. `removeTiebreak(quiz)`.
- `question-ops.ts`: `canAddQuestion` = 50 as any round; ≥ `minQuestions` for removes and moves out.
- Excluded from counting/numbering (each through `playedRounds` / `isApart`, each with a test): player
  `views/question.ts` `roundPlace`, `views/parts.ts` `roundCount`, `views/title.ts` summary, `ui/menu-jump.ts` (no
  tiebreak tiles), `render/slide.ts` (§5.3 flag); core `draft/guide.ts` `addRoundsPrompt` room, `convert.ts`
  `roundsFromDraft` room and `named` ("Round N"); creator `screens/ai/jobs.ts` (`MAX_ROUNDS`/`room()` → core
  `MAX_ROUNDS` − played), `round-chooser.ts` default name, `quiz-music.ts` round numbers, `quiz.ts` (empty state when
  no PLAYED round; round numbers = played index, the tiebreak shows its icon), `round.ts`, `card-menu.ts` (no "Play
  from here" on tiebreak questions), `music.ts` "music on every question" (tiebreak questions are not listed as
  missing music: they may never play; DECISIONS).

### 1.4 Validation, normalization, migration, files
- `validate.ts` is NOT changed: no file is refused for its tiebreaks (an older app's Duplicate — `round.ts:78`,
  `ops.duplicateRound` has no kind check — or its Add round can make a second one or put rounds after it).
- `normalizeTiebreak(quiz, kinds)` (core, `tiebreak-ops.ts`): keeps the first apart round, appends the questions of
  any other apart round to it up to 50; an apart round whose questions do not fit becomes a `standard` round (nothing
  dropped); the tiebreak is moved last. The same quiz object when already normal. Applied by `open()` (so storage,
  import, the share target and the exported page all get it), by `fromDraft`, and after every creator change that
  goes through `saveQuiz`. So "last and single" holds everywhere: drag indices (`quiz.ts`, `makeSortable` →
  `moveRoundTo`), `quizLines` (keeps array order, never re-sorts) and `check.ts` `quiz.rounds[round-1]`.
- `QUIZ_VERSION` stays 1, `migrations` stay empty: a new round kind and answer type are optional additions (SPEC
  §3.3; precedent pyramid/safe/laugh/task). An older Quizmage keeps them opaque and its player skips the round (no
  screens) = today's tie screen. DECISIONS entry.
- Export/import: the tiebreak is a round, so the quiz file, the exported page, the share target, Duplicate and
  print carry it. `channel.ts` strips host notes from it like any round.
- Limits (`limits.ts`): `NUMBER_MAX_ABS`, `NUMBER_DECIMALS` (3), `NUMBER_UNIT_MAX`; `docs/reference/limits.md` row.
- Fixtures: `core/test/fixtures/v1/` gains `tiebreak.quiz.json` (last, 5 number questions, one with a picture) and
  `two-tiebreaks.quiz.json` (an older app's duplicate + a round after them → opens normalized, nothing lost).

## 2. Creator UI (miniapp)
- **Quiz screen** (`screens/quiz.ts` → new `screens/tiebreak-card.ts`): under the rounds list, the "Add round"
  control and the AI tools, a section `h3` "Tiebreak questions" (shown once the quiz has ≥ 1 played round). Moni
  said "in the quiz settings": the creator has no quiz-settings pane; this section is the quiz-level switch
  (DECISIONS).
  - none: one sentence (`tiebreak.text`) + button "Add tiebreak questions" (`data-add-tiebreak`). Adds the round
    named in the quiz's language (`tiebreak.name`), opens it.
  - present: a card like a round card (`data-tiebreak-card`, tile = new icon `tiebreak` in `dom/icons.ts`, name,
    "3 questions", kind dots, unfinished badge) — NOT in the sortable list, no drag, no up/down, no duplicate;
    actions: Remove (same Undo toast as removing a round) and More (Preview only). Opens the round pane.
- **Round chooser**: lists only kinds without `apart`. `round-kinds-ui.ts` gets `{ id: "tiebreak", label, text,
  icon: "tiebreak", rules: "tiebreak.rules", points: "tiebreak.points" }` (`points` replaces the points fields).
- **Round pane** (`round.ts`) for the tiebreak: head tile = icon; title "Tiebreak questions"; no Duplicate, no "Play
  from here", Delete = Remove tiebreak; settings strip: time only; rules field empty with the default text
  (`tiebreak.rules`) as its placeholder; questions sortable; "Add question" up to 50 (Number by `newAnswerType`);
  the last question's delete disabled with hint `tiebreak.keepOne`; "Write questions with AI" hidden (§10.9).
- **Answer editor** `answers-ui/number.ts`: number field (`inputmode="decimal"`, `parseNumber` in the UI language,
  "read as …" line, error `answer.numberInvalid` on blur, kept as typed while focused; more than 3 decimals →
  rounded on blur, the read line shows it), unit field (≤ 20), hint `answer.numberHint`. Label "Number" in the
  answer-type chips of every free round.
- Print (`print/sheet.ts`): the tiebreak after the rounds under "Tiebreak questions", no round number. Preview
  (`preview.ts`): slides with the tiebreak top line (§5.3). "Unfinished" counts include it.
- Help (`help.ts` EN/BG): entry "Tiebreak questions" in the creator part; "Scores and ties" rewritten (§9).

## 3. AI path (core `draft/`, creator `screens/ai/`)
### 3.1 Draft format: a top-level list `tiebreak` on the quiz object
`"tiebreak": [ { "q": "...", "number": 1989, "unit": "m", "explanation": "...", "note": "..." }, … ]` — a list, not
a round in `rounds` (the AI does not count it among rounds, "exactly 5" is clear). Only for the target `quiz`.
> **Note 2026-12-02 (0.47.0, DECISIONS "Write rounds with AI also brings …" and "Write tiebreak questions with AI"):**
> "Only for the target `quiz`" below no longer holds. Write rounds asks for the tiebreak questions a quiz lacks to have 5 playable
> (the list's last item `{ "type": "tiebreak" }`, read without a note) and the new tiebreak job asks for 1–5 alone; `ignoreTiebreak`
> runs only when the quiz already has 5. §2's "Write questions with AI hidden (§10.9)" now means: the tiebreak has its own AI button.

### 3.2 Guide text (new `draft/guide-tiebreak.ts`, like `guide-pictures.ts`; `guide.ts` only calls it)
- `roundSections("quiz")` gains: ``- `tiebreak` (required): exactly 5 tiebreak questions, see "Tiebreak questions".``
- `guide.ts:159` becomes "All numbers are whole numbers, except a tiebreak `number`." (`draft.test.ts` checks it.)
- New section after the special rounds (quiz target and the site guide `draftGuide`):
  > ### Tiebreak questions
  > `tiebreak`: a list of exactly 5 questions, played only if two or more teams end level on first place — one at a
  > time, sudden death: the team whose number is closest to the answer wins the question. So every answer is ONE
  > number that teams can estimate but are unlikely to know exactly: a year, a count, a distance, a height, a
  > price. Each has `q` and `number`: the right answer as a JSON number, without quotes, units or thousands
  > separators, with a dot for decimals (`1989`, `206`, `8848.86`); optional `unit` (up to 20 characters: "m",
  > "km"), `explanation` and `note`. No `points`, no `seconds`, no pictures. Write them in the quiz's language,
  > never repeat a question of the rounds and never reuse the example's questions (the example shows the format
  > only). Put `tiebreak` in the first block of a long answer. Always write them, even if not asked for.
- `wishLines` (quiz target): `- Tiebreak: exactly 5 tiebreak questions in "tiebreak" (always)`.
- `DRAFT_EXAMPLE` gains `tiebreak` (EN, facts checked, consistent with the text): Berlin Wall fell 1989; adult bones
  206; Mount Everest 8848.86 m; piano keys 88; first e-mail sent 1971. Only `exampleOf("quiz")` shows it.
- `quiz-lines.ts`: the tiebreak (last after normalization) as `Round N · <name> (tiebreak: closest number wins)`,
  answers as `= 1989 m` (new `case "number"`), so "Check the answers with AI" checks them and `check.ts`'s
  `quiz.rounds[round-1]` maps right. `check-prompt.ts` adds "a tiebreak answer is not the right number".
### 3.3 Reader (`draft/tiebreak.ts`, called from `fromDraft`) — never blocks a quiz
- `read-text.ts` `merge`: when the head has no `tiebreak`, a `tiebreak` list from a later block (a bare `{ tiebreak }`
  or a continuation `{ rounds, tiebreak }`) is lifted into it (the last one wins). `draft.test.ts` case.
- `tiebreak` absent, `[]` or not a list (`wrong-type`, fixed) → no tiebreak (the shortfall, §3.4, decides if that
  was asked). A list → a tiebreak round (name `options.tiebreakName`, NO rules), seconds 30, after the rounds; past
  50 the rest are left out (`too-many-questions`, fixed).
- Each question by its own reader (NOT `question()` / `withPictures`: those keep pictures and `seconds` for a kind
  without shape): prompt as `question()` does; answer = `pick(raw, ["number","a","answer"])`: a JSON number or a
  dot-decimal string → `number` answer (`unit` via `textOf`, 20), clamped/rounded (`number-out-of-range`, fixed);
  else `standardAnswer` (open / choice / true-false accepted: by hand any type is allowed too). Unreadable
  (`number-invalid`) or no answer (`answer-missing`) → the question is LEFT OUT, `fixed` note. `ignorePictures` and
  `field-ignored` for `seconds` / `points`, explicitly.
- Rounds: `round()` intercepts an apart `type` BEFORE `roundOf`. In `fromDraft`, `{ "type": "tiebreak" }` in
  `rounds` is read by the tiebreak reader when there is no `tiebreak` list (fixed `tiebreak-moved`), else left out
  (fixed `tiebreak-twice`). In `roundsFromDraft` (add rounds) it is left out (fixed `tiebreak-ignored`) — never a
  second tiebreak (`draft.test.ts`). `unknown-round-type`'s `allowed` leaves apart kinds out.
- New `DraftCode`s, EN + BG in `issue.ts`: `number-invalid` ("A tiebreak answer is one number: a JSON number with a
  dot for decimals (1989, 8848.86); this question was left out."), `tiebreak-missing` ("The quiz needs exactly
  {expected} tiebreak questions in \"tiebreak\", each with \"q\" and \"number\"; it has {found}."),
  `tiebreak-moved`, `tiebreak-twice`, `tiebreak-ignored`.
- Name in the quiz's language: `take.ts` `draftOptions` is built from `app.lang` before the language is final, so
  `withTiebreakName(rounds, lang)` beside `withRules` in `jobs.ts` renames it once `asked?.language ??
  result.quiz.language` is known. No rules stored → the player shows `shootout.rules` in the game language.
### 3.4 "Exactly 5" check with a one-tap way out (`screens/ai/take.ts`, `jobs.ts`, `storage/ai-prefs.ts`)
- `Asked` gains optional `tiebreak?: true`; `askedFrom` sets it for the quiz job; the stored-job reader keeps it
  only when exactly `true` (older stored jobs have none).
- `tiebreakShortfall(asked, quiz)` beside `pictureShortfall`: when `asked?.tiebreak === true` and the quiz has fewer
  than 5 PLAYABLE tiebreak questions → error issue `tiebreak-missing {expected:5, found}` with the existing `asIs`
  path: "Copy for the assistant" (it fixes and resends) or "Make it as it is": the quiz is made with a tiebreak
  topped up with EMPTY Number questions to 5 (created even when none came), so the "Play anyway" list
  (`unfinished.ts`, `launch.ts`) reminds the author. Order: pictures shortfall first, then tiebreak (`isAsIs` per
  kind). More than 5 → kept, no issue.
- Old AI answers: no `asked` (pasted without instructions, shared, older job) → no check, quiz made as before.
- The share target goes through the same job → same rules (TB-05 e2e covers it).

## 4. Closest number wins (pure, player `game/shootout.ts`; numbers from the core)
- Marks: `GameState.shootout?: { marks: Record<questionId, Record<teamId, number | boolean>>; skipped?: true }`.
  A closest-number question (its screen has `target`) takes a number (the guess) or `false` (no answer); any other
  takes `true` / `false`. A value of the wrong mode is ignored.
- `closest(target, guesses) → Set<teamId>`: teams at the minimal |guess − target| on values rounded to 3 decimals
  (ties all score); `false` never scores.
- A question COUNTS only when every team still in has a mark. Counted: scorers = closest / the `true` marks; exactly
  one scorer → it wins; none or all → everyone stays; otherwise (3+ in, 2+ scorers) the others are OUT.
- `shootoutOutcome(state) → { contenders, rows: {questionId, inBefore, scored, out, counted}[], alive, winner,
  ranOut }` from `leaders(state)`, the `shootout-answer` screens in order and the marks — derived, never stored
  (a score fixed mid-shootout, Back, reload, Undo all agree). Pure and step-free (skip rules use it).
- Order: `shootout.ts` owns `shootoutOrder(state)` (winner first, then exit order: still in > out later > out
  earlier; out on the same question = shared) and `finalStandingsOf(state)` = `finalStandings(state, order)` —
  `scores.ts` takes the order as a parameter and never imports `shootout.ts` (no cycle). Ranks by (total, exit):
  sort by total, then exit order within equal totals (a tie bonus after a run-out keeps it right). Points are NOT
  changed (the podium shows level totals; the shootout decides the order, like `pickWinner`).

## 5. Player flow and state
5.1 **Screens** (`create.ts`): after the last round `…, shootout, (shootout-question, shootout-answer) × n, tie,
final`, from `shootoutPlaces(tiebreakOf(quiz))` through the per-place mapping, refactored into `screenOf(place,
round, …)` that reads screen-kind FLAGS instead of names: `isQuestion` (music, clip leads; `STANDARD_SCREENS.question`
and `shootout-question`), `isAnswer` (answer media; standard answer) and `noMedia` (`shootout-answer`: no media,
`clipFirst`, `zoom` or music). Every shootout screen carries `roundId` (the tiebreak's), `shootout: true` and, on
the answer screen of a `number` question, `target`. No tiebreak (or none playable) → no such screens → the game is
exactly today's (`create.test`: identical screen list).
5.2 **When** (`kinds.ts`; `ScreenKind.isSkipped(state, screen)` — step.ts `isShown` passes the screen):
`live = isFirstShared(state) && shootout.skipped !== true`. `shootout` shown when live; question i's two screens
when live and the outcome over the questions BEFORE i has no winner. `tie` shown when `isFirstShared(state) &&
!(shootout decided)` — `winner` is NOT in the rule (today's `!isFirstShared` stays: the host can go back to the tie
and change a pick; test: pick, next, back → tie). Only ≥ 2 teams level on FIRST place trigger it; a decisive
question → next = the final; used up → the tie screen; a score fix that ends the tie → shootout screens passed over.
5.3 **Screens' content**:
- `shootout` (intro, `views/shootout.ts`): kicker `shootout.sub`, heading "Tiebreak!", the rules line (the round's
  `rules` if the author wrote some, else `shootout.rules` + `shootout.knockout` when 3+), the tracker; host: "Skip to
  the tie screen". Heroes on: the scene (§6) in `.qp-shoot-stage` above the tracker; off: the heading's entrance
  (`qp-shoot-in`, scale + fade 600 ms; none under reduced motion; e2e checks both).
- `shootout-question`: the slide (media, timer, music, auto-advance like any question). A slide-input flag
  `apart` hides the points chip and the round place; the top line reads `shootout.kicker` "Tiebreak · Question n"
  with n = the place among PLAYED tiebreak questions (same n on the answer screen). No heroes.
- `shootout-answer` (`views/shootout-answer.ts`, steps 1): compact card: kicker, the prompt (fitted), the answer box
  (hidden at step 0; at step 1 the number + unit or answer text, explanation small), one row per contender
  (`[data-shoot-team]`: hero slot `.qp-shoot-hero`, name, the guess or mark; at step 1 "+N off" / ✓ / ✗,
  `data-scored`, `data-out`), then the tracker + result line. No media (§10.7). Until `step ≥ 1` the views and
  `SceneData` leave the CURRENT question's row out (no `data-scored`/`data-out`, tracker unchanged, no result line).
- Host entry (stage when `canEdit`, and the panel's `panel()` controls): number mode — a field per team
  (`parseNumber` in the game language with "read as", `data-focus="shoot:<team>"`, commits on change/Enter) + "No
  answer" toggle; other modes ✓ / ✗ `aria-pressed`. Both steps; guesses show as they come in, the result only at
  step 1. Audience/previews read-only. Knocked-out teams: no controls, row dimmed "Out".
- Tracker (`views/shootout-parts.ts`): a row per contender: name + one dot per question (scored ●, missed ✕, to play
  ○; up to 10, then "+n"); each row a visually hidden `shootout.dots` sentence; `data-winner`, `data-out`.
- Fit: both shootout views get a `layout()` that scales down on overflow (`fitDown`, like the board and tie) and the
  upright two-column rule at 4+ contenders.
- `tie` after a used-up or skipped shootout: only `contenders` still in, sub `tie.ranOut` when used up; the standoff
  works on these cards unchanged. `tie.hint` reworded (§7). The jump menu's tie tile is renamed "Tie" (§7).
- `final`: unchanged view; `finalStandingsOf` gives the order → the ceremony with the shootout winner.
5.4 **Actions** (`game/state.ts` types, handlers in `game/shootout-step.ts`; `seek`/`enter` move from `step.ts` to a
shared `game/move.ts` so both use them without a cycle): `{ type: "shootMark"; questionId; teamId; value: number |
boolean | null }` — runtime checks as `setHeroes`: ids are strings, value a finite number | boolean | null; unknown
question, a team not a contender or already out, wrong mode → same state; numbers clamped/rounded; null clears.
`{ type: "shootSkip"; value: boolean }` sets/clears `skipped` and, when true, moves to the next shown screen
(`move.ts`). `restart` drops `shootout`; `removeTeam` drops the team's marks. The channel passes them as any action.
5.5 **Skip**: host button "Skip to the tie screen" on the intro and both question screens (and panel tools). A
`shootSkip` guard in `ui/guards.ts`: `before = getState()`, move, then `undo.offer(t("shootout.skipped"), () => {
replace(before); })` — one atomic Undo, as `restart`.
5.6 **Save** (`save.ts`): `SAVE_VERSION` stays 1 (optional field, as `sound`/`heroes`; the brief's "save version
migration" is not needed — DECISIONS). `toSaved` writes `shootout` when it has marks or `skipped`; `restore` keeps
marks for questions of the rebuilt shootout screens and known teams, values number|boolean, `skipped` only when
exactly `true`. Old saves: none. A reload mid-shootout lands on the same screen with the same tracker.
5.7 **Channel/audience**: no protocol change (`CHANNEL_VERSION` 1). `structure()` of the shootout views =
`scoreDigest` + `shootDigest(state)` (alive ids, counted rows shown per the step rule, step), so a mark redraws the
result but typing only syncs (focus kept by `data-focus`; the field commits on change).
5.8 **Previews**: small previews and `peekNext` follow the skip rules; heroes `still`. Reduced motion: no heading
entrance, the scene's end state. Both themes, the four shapes (1280×720, 1920×1080, 390×844, 844×390). Exported
one-file quiz: everything is in the template.
5.9 **Size**: main-side code ≈ 11–14 K characters / ~2.2 KB gzip. TB-07 starts with the lossless room maker already
on Moni's list (DECISIONS H-08 review (2)): ONE OFL licence text for both fonts in `qp-licences` (both copyright
notices kept, ~4.4 K characters). If AC6 (`quiz-play.spec.ts`, `< 400_000`) is still crossed after the views, TB-07
STOPS and asks Moni with the measured numbers (HEROES-PLAN review #41: re-baseline or another cut) — not decided
here. Template budget 80 KB gzip not raised; expected ~78.

## 6. Heroes: the shootout scene (extends the heroes work, never duplicates it)
- Allowed screens: HEROES-PLAN §3.7 says "never on … answers" and Risk 2 "idle loops only on board/tie/final".
  `shootout-answer` is a score-entry screen (marks per team, like the score view, where heads are allowed), so TB-08
  adds a DECISIONS entry and amends HEROES-PLAN §3.7 and Risk 2 to name `shootout` and `shootout-answer`.
- API (`hero-types.ts`): `SceneData.shootout?: HeroShootout` = `{ teams (contenders in entry order), scored?, out?,
  winner?, react?: true }`. `scored`/`out`/`winner` are the SHOWN result (step ≥ 1; §5.3). `react` is computed
  main-side from the shown result: true when the stage arrives at step 1 of a counted question from its step 0
  (`before.step === 0`, same screen), or when the shown scorers/out/winner differ from `before`'s at step 1 (a
  corrected mark). Not from the outcome alone: marks are typed at step 0, so it is final before the reveal. Unit
  test "marks at step 0, then reveal → react"; e2e for the number-mode reveal.
- Door (`heroes/scenes/scene.ts` SCENES): `shootout` → `createShootoutIntro`, `shootout-answer` →
  `createShootoutReactions`. Nothing else in main code changes for heroes.
- `heroes/scenes/shootout.ts` (intro, ≤ 150 lines): in `.qp-shoot-stage` a gold block "1" (`.qh-block` look) with
  every contender's figure squeezed on it (scaled 0.8, overlapping, alternate facing); 0–1.2 s squeeze (each `pushed`
  toward a neighbour, staggered 150 ms, the edge ones wobble), 1.2–3.2 s march: one by one they hop down and `walk`
  (WAAPI `startMove`, `director/motion.ts`) to marks on a chalk line (`.qh-shoot-line`), turn to the room; done at
  ~3.6 s (`data-scene`); caption `shootout.line`. After the march: ≤ 5 contenders `idle`, more → rest poses (no
  loops: Risk 2's phone rule). `end` = on the line; `still` = `.qh-still`; reduced motion = end state with the
  stage's 250 ms cross-fade. 7+ contenders wrap into two rows; the box has a fixed height, figures shrink (`fitDown`).
- Reactions: the VIEW puts small full figures in each row's `.qp-shoot-hero` (made main-side with `api.figure({mode:
  "still"})`, like the final's rest list — not H-10's cropped `.qp-head`, which would clip a body move) and renders
  the crown (`.qp-tie-crown` look, main CSS, as `views/tie.ts` does) on the winner row. `heroes/scenes/shootout-
  react.ts` (≤ 100 lines) only plays on that art: with `react` on a live stage scorers `cheer` 1.6 s, missers `sulk`
  1.6 s, newly out teams `trudge` ONE cycle (the rig's `trudge` is a loop: a timer calls `stopAnimation`, then a
  still pose; unit test that it ends); the winner cheers — the only loop on the screen. `end` without `react` = rest
  poses; previews `still`. Box-overlap check at the 4 sizes.
- Words (`heroes/words/{en,bg}.ts`): `shootout.line` "Tiebreak! {{list}} step up to the line." · "Дузпи! {{list}}
  застават на линията." Status text set once per arrival.
- Budget: +1.8–2.2 KB gzip on a block at 44.98 of 45. Moni allowed raising the heroes budget (brief):
  `PLAYER_HEROES_BUDGET_KB` → H-10's final value + 2.5 (expected 47.5), DECISIONS with measured numbers; never more
  without asking. Heroes off: no `[data-qh]` on any shootout screen (e2e).

## 7. Texts (EN · BG) — one BG term: "дузпи"
Player (`i18n/en-shootout.ts`, `bg-shootout.ts`, spread into `en`/`bg` as `shootout`):
| Key | EN | BG |
|---|---|---|
| shootout.title | Tiebreak! | Дузпи! |
| shootout.sub | {{count}} teams are level on {{points}} | {{count}} отбора са равни с {{points}} |
| shootout.rules | One question at a time: the closest answer wins it. The first team to win a question alone wins the quiz. | По един въпрос: печели най-близкият отговор. Първият отбор, спечелил въпрос сам, печели куиза. |
| shootout.knockout | With three teams or more, a team that misses while others score is out. | При три и повече отбора отпада всеки, който не уцели, когато други уцелят. |
| shootout.kicker | Tiebreak · Question {{n}} | Дузпи · Въпрос {{n}} |
| shootout.guess / readAs | {{team}}: their number / read as {{value}} | Числото на {{team}} / прочетено: {{value}} |
| shootout.noAnswer | No answer | Без отговор |
| shootout.right / wrong | {{team}} got it right / {{team}} missed | {{team}} позна / {{team}} не позна |
| shootout.off / out | {{n}} off / Out | разлика {{n}} / Отпадна |
| shootout.dots | {{team}}: {{scored}} scored, {{missed}} missed | {{team}}: уцелени: {{scored}}, пропуснати: {{missed}} |
| shootout.wins | {{team}} win the tiebreak! | {{team}} печели дузпите! |
| shootout.level | Still level — next question. | Още са равни — следващ въпрос. |
| shootout.knocked | Out: {{teams}} | Отпадат: {{teams}} |
| shootout.hintNumber | Type each team's number, then show the answer: the closest wins. | Въведи числото на всеки отбор и покажи отговора: печели най-близкият. |
| shootout.hintMark | Show the answer, then mark who got it right. | Покажи отговора и отбележи кой позна. |
| shootout.skip / skipped | Skip to the tie screen / Tiebreak questions skipped | Към екрана за равенство / Дузпите са прескочени |
| tie.ranOut | The tiebreak questions are used up. Name the winner or add points. | Въпросите за дузпи свършиха. Посочи победителя или добави точки. |
| tie.hint | Name the winner or add points. | Посочи победителя или добави точки. |
| tile.tie | Tie | Равенство |
`tie.hint` today says "Play a tiebreak question, then …": wrong once tiebreak questions exist. The tie tile today is
"Tiebreak" (`en.ts:41`), the same word as the new screen. Both changes get a DECISIONS entry before any spec moves.
Creator (`i18n/en-special.ts`, `bg-special.ts`): `tiebreak.section` Tiebreak questions · Въпроси за дузпи;
`tiebreak.text` Played only if two or more teams finish level on first place: one question at a time, the closest
answer wins. · Играят се само ако два или повече отбора завършат наравно на първо място: по един въпрос, печели
най-близкият отговор.; `tiebreak.add` Add tiebreak questions · Добави въпроси за дузпи; `tiebreak.remove` Remove
tiebreak questions · Премахни въпросите за дузпи; `tiebreak.removed` Tiebreak questions removed · Въпросите за
дузпи са премахнати; `tiebreak.name` Tiebreak · Дузпи; `tiebreak.rules` = `shootout.rules` (placeholder);
`tiebreak.points` No points: the closest answer wins each question. · Без точки: всеки въпрос печели най-близкият
отговор.; `tiebreak.keepOne` Keep at least one question, or remove the tiebreak questions. · Остави поне един въпрос
или премахни въпросите за дузпи.; `answer.number` Number · Число; `answer.numberLabel` The right number · Верното
число; `answer.unit` Unit (optional) · Мерна единица (по желание); `answer.numberHint` In a tiebreak the closest
answer wins. · При дузпи печели най-близкият отговор.; `answer.numberInvalid` Type a number, like 1969 or 8848.86 ·
Въведи число, например 1969 или 8848,86; `answer.readAs` Read as {{value}} · Прочетено: {{value}}; `print.tiebreak`
Tiebreak questions · Въпроси за дузпи. Draft issues: §3.3. Tests hold `bg` to `en` (same keys) as today.

## 8. Tasks (one builder each; every task ends with `pnpm verify` green; order after the heroes' H-11)
Sequence: after the heroes release 0.42.0 → **TB-01 … TB-09** → **TB-10** (the docs and release task for 0.43.0).
TB-06+ touch `step.ts`, `kinds.ts`, `scores.ts`, `screen-slot` neighbours and the scene door that H-10/H-11 change;
one workflow commits at a time; the heroes budget raise is computed from H-10's final number. TB-01…TB-05 touch
only core + creator and could start right after H-10 if Moni wants speed.
| # | Task | Files | Tests / checks |
|---|---|---|---|
| TB-01 | Number answer type + parse; plan copied to docs; DECISIONS (format v1, number in free rounds) | core `answers/{number,number-text,shapes}.ts`, `limits.ts`, `registries.ts`, `play.ts`, `index.ts`; player `render/answers/number.ts`, `RevealLabels.formatNumber` | `number.test.ts` (schema = shapes, no limits in schema: 1e15 opens; complete; reveal with unit; clamp + `Math.round` incl. 1.005), `number-text.test.ts` (EN: 1969, 8848.86, "1,000", "8,849", "1,5"→null; BG: "8849,86", "8849.86", "1 969", NBSP; "-3"; "1.2.3"/"abc"/"" → null), `shapes.test.ts`, `play.test.ts` (no Zod reachable) |
| TB-02 | Tiebreak round kind + ops + normalization | core `rounds/{tiebreak,round-kind,kinds}.ts`, `ops.ts`, `tiebreak-ops.ts`, `question-ops.ts`, `migrate.ts` (`open` normalizes), fixtures | `tiebreak.test.ts` (add once = 3 Number questions via `newAnswerType`, defaults `open`; remove; insertRound before it; addRound after it copies a played round's defaults; moveRound clamps; duplicate refused; canAddRound/totals exclude; `minQuestions` in remove/move/delete; `shootoutQuestions`, `shootoutPlaces`), `normalize` (two merged, over 50 → standard round, moved last, same object when normal), `migrate.test.ts` (both new fixtures open; old unchanged), `ops.property.test.ts` (random ops keep ≤ 1 tiebreak, last) |
| TB-03 | AI draft: reader, merge, guide, example, lines, check prompt, issues | core `draft/{tiebreak,guide-tiebreak,guide,example,convert,read-text,quiz-lines,check-prompt,issue}.ts` | `draft.test.ts`: example → tiebreak of 5; no `tiebreak` / `[]` → none, no issue; `"8848.86"` read, `"1,500"` → left out (fixed); bad number / no answer → left out, rest made; picture/points/seconds ignored (fixed); >50 cut; `{type:"tiebreak"}` moved / twice / ignored in add-rounds (never 2); `allowed` lacks it; tiebreak in a later block lifted; guide line "except a tiebreak"; section only quiz/site; issue texts EN+BG; DECISIONS (draft field, example expectations) |
| TB-04 | Creator: section/card, pane, chooser, number editor, exclusions, print, preview, i18n | miniapp `screens/{quiz,tiebreak-card,round,round-chooser,round-settings,round-moves,card-menu,quiz-music,music}.ts`, `round-kinds-ui.ts`, `answers-ui/number.ts`, `dom/icons.ts`, `print/sheet.ts`, `i18n/{en,bg}-special.ts` | e2e `quiz-tiebreak-creator.spec.ts`: add → 3 Number questions; "8848,86" (BG) / "8,849" (EN) with "read as"; 4 decimals rounded on blur; add a 4th; last can't be deleted; not in chooser, not draggable, totals/round numbers unchanged; a new round goes above it and is not Number; only-tiebreak quiz shows the empty state; no "Play from here" on its questions; not in missing music; remove + Undo; reload; preview top line; axe (both themes) |
| TB-05 | Creator AI: asked flag, name in quiz language, shortfall + as-is top-up, rounds insert/room | miniapp `screens/ai/{jobs,take}.ts`, `storage/ai-prefs.ts` | unit `take.test` (shortfall only with `asked.tiebreak`; < 5 playable → issue; 5/6 → none; as-is tops up to 5 empty; `withTiebreakName`); e2e `quiz-ai.spec.ts`: 0.43 example → tiebreak 5; answer with 3 → "Make it as it is" → 5 (2 unfinished, "Play anyway" lists them); old answer → no tiebreak, no problem; BG quiz from EN UI → "Дузпи"; "add rounds" lands above it, room counts played rounds; share-target path same |
| TB-06 | Player pure: screens, flags, skip rules, outcome, order, actions, save | player `game/{shootout,shootout-step,move,state,create,kinds,scores,step,save}.ts` | `shootout.test.ts` (closest: ties/decimals/negatives/no answer; half-marked does not count; 2 teams; 3 teams knock-outs; ran out; exit order; ranks by (total, exit) with a bonus after a run-out; score fix ends the tie; a fix making a NEW contender → earlier rows uncounted); `game.test.ts` (shootMark payload checks, non-contender/out ignored, modes, null clears; shootSkip both ways; restart/removeTeam); `kinds` (tie shown after a pick: pick, next, back → tie); `scores.test.ts` (`roundIds` excludes); `save.test.ts`; `game.property.test.ts` both actions; `create.test.ts` (no tiebreak = identical; clip + music in a tiebreak question: question screen has music, answer screen no media/`clipFirst`) |
| TB-07 | Player views, entry, tracker, guard, slide flag (heroes OFF), size room first | `build.ts` licences (OFL once), `views/{shootout,shootout-answer,shootout-parts,tie,question,parts,title,index}.ts`, `render/slide.ts`, `ui/{menu-jump,panel-tools,guards}.ts`, `i18n/{en,bg}-shootout.ts`, `styles/shootout.css`, `test/build.test.ts` | DECISIONS (OFL once; tie tile/hint words); `pnpm size` (template ≤ 80; AC6 — still crossed → STOP, ask Moni); e2e `quiz-tiebreak.spec.ts` (heroes off): 2 level → intro (heading entrance; none under reduced motion) → Q1 both "No answer" → Q2 numbers at step 0: no `data-scored`/`data-out`, tracker unchanged → reveal → closest wins → final, tie never shown; marks from the host PANEL (presenter) and stage + panel typing together (focus kept); audience window; 3 teams → one out; used up → tie with `tie.ranOut`; Back from the final to the deciding question, change a mark → shootout re-opens; Skip → tie + Undo; auto mode: timer → cue → answer step 0, intro does not advance by itself; `setLang` mid-shootout keeps marks; `peekNext` on the deciding answer = final; jump menu has no shootout tiles, S dialog no tiebreak column; slide has no points chip, n = played place; no tiebreak → today's tie screen; places 2–3 level → nothing; right/wrong mode; fit at 2/6/12 contenders, 40-char names, 4 sizes, both themes, entry visible, nothing outside the canvas; existing `quiz-*.spec.ts` green |
| TB-08 | Heroes: intro scene, reactions, words, budget, HEROES-PLAN amendment | `hero-types.ts`, `heroes/scenes/{scene,shootout,shootout-react}.ts`, `heroes/styles/shootout.css`, `heroes/words/{en,bg}.ts`, `scripts/size-heroes.ts`, `docs/quiz-creator/HEROES-PLAN.md` §3.7/Risk 2 | unit (jsdom, fake timers): intro plays once; `end`/`still`/reduced motion; destroy clears timers; ≤ 5 idle, more rest; reactions only with `react` (incl. "marks at step 0, then reveal"); trudge ends; e2e `quiz-heroes-shootout.spec.ts`: intro done, figures on the line; number-mode reveal → scorer cheers / misser sulks; crown on the winner row; final trophy in the winner's figure; audience plays, host preview `still`; next during the intro stops it; no overlap at 4 sizes × 2/3/6/12 contenders, 40-char names (also mid-march); heroes off → no `[data-qh]`; DECISIONS: budget with numbers, allowed screens |
| TB-09 | Whole feature: export, a11y, five browsers | `tests/e2e/quiz-tiebreak-export.spec.ts`, `quiz-walk.spec.ts` fixture, `scripts/a11y-screens.ts` | exported file offline (no request, no `securitypolicyviolation`): a shootout to a winner, heroes on, audience window; a tiebreak fixture walked in `quiz-walk.spec.ts` (new case; old cases untouched); axe on intro, answer screen (host + audience), tie after run-out, both themes; `pnpm verify`; chromium + mobile-chrome (+ webkit/firefox where they run); CI five-browser run before TB-10 |
| TB-11 | Long team names whole (Moni, 0.42.0 docs: "Big Quizmage" cut) — added 2026-12-01, before TB-10 | player `views/name-fit.ts`, `ui/{screen-slot,curtain,panel}.ts`, `views/{teams,score}.ts`, `styles/{heads,stage,scores,panel,dialog}.css`; `docs/reference/heroes.md` | unit `name-fit.test.ts`; e2e `quiz-names.spec.ts`: every default name `scrollWidth <= clientWidth` at 1280 × 720, 1920 × 1080, 390 × 844, 844 × 390 with 2–12 teams on every screen naming the teams, and the host panel; DECISIONS 2026-12-01 |
| TB-10 | Docs + records, release 0.43.0 | §9 | `pnpm docs:check`, `pnpm docs:images` (intro end state + answer screen, light + dark, reduced motion) |

Checks per task: `pnpm verify` (generate + lint + typecheck + test + docs:check + build + size); e2e after
`pnpm build`: `pnpm exec playwright test tests/e2e/quiz-tiebreak*.spec.ts tests/e2e/quiz-heroes*.spec.ts
--project=chromium --project=mobile-chrome`, and from TB-06 the whole `tests/e2e/quiz-*.spec.ts`. An existing spec
that fails is a tiebreak bug; changing an expectation needs a DECISIONS entry first (expected: the draft example's
round count, the answer-type chip count, the tie tile label "Tie", `tie.hint`).

## 9. Docs and records (TB-10; English; Moni reviews in Bulgarian)
- `docs/DECISIONS.md` (2026-11-30): tiebreak = round kind `tiebreak` (`apart`), why not a quiz field; one, kept last
  by `normalizeTiebreak` (no file refused); defaults `open` + `newAnswerType` (older apps); format v1; `number` (in
  free rounds; language-aware parsing); draft field `tiebreak` (exactly 5, quiz target) + shortfall with "as it is"
  topping up to 5 empty; unfinished tiebreak questions left out of the game; "counts only when all marked", knock-
  outs, order by (total, exit); points unchanged; skip + Undo; no media on the answer screen; save/channel versions
  unchanged (the brief's "save version migration" not needed); the section instead of a quiz-settings toggle; no
  music check for tiebreak questions; tie tile "Tie"; OFL once; AC6 answer from Moni; heroes budget; heroes on
  `shootout-answer` (HEROES-PLAN amended).
- `CHANGELOG.md` `[0.43.0]` Added: tiebreak questions (by hand, by AI with 5), the Number answer, the shootout with
  tracker and knock-outs, the heroes' march to the line; Changed: the tie screen only after the tiebreak questions;
  AI instructions ask for 5 tiebreak questions.
- `docs/quiz-creator/SPEC.md`: F11 + §6 flow line, AC9 tie handling, new §12 "Tiebreak questions (2026-11-30)"
  (rules, screens, acceptance = the e2e of TB-04…TB-09); `FORMAT.md` (round kind `tiebreak`, answer `number`, draft
  `tiebreak`); `PLAN.md` "Slice 9 — tiebreak (0.43.0)" → TIEBREAK-PLAN.md.
- User docs (docs-writer; UI labels copied from i18n): `docs/how-to/make-a-quiz.md` (tiebreak questions, the Number
  answer, AI makes 5), `docs/how-to/play-a-quiz.md` (shootout, entering numbers, knock-outs, skip, tie screen
  after), `docs/reference/limits.md` (1 tiebreak, 1–50 questions, AI 5, number range/decimals/unit),
  `docs/reference/settings.md` (check), images via `tests/docs/shots.ts`; wiki follows from docs.
- Help EN/BG (`miniapp/src/help.ts`): "Tiebreak questions" + "Scores and ties" rewritten; README feature line; `ai.md`
  is generated from `draftGuide()` (`pnpm generate`), the how-to's AI section mentions the 5; STATUS.md;
  LEARNINGS.md ("end-of-game rules — ties — belong in the first spec of a game flow"; Moni found the gap).

## 10. Risks and open questions — decided (Moni delegated; only taste and AC6 are left for the gate)
1. **Round vs quiz field.** Round kind (media, ids, export, print, AI check reuse) + exclusions + normalization.
2. **Number answer in standard rounds too.** Yes: one editor and reveal; no scoring rule there.
3. **Half-marked questions.** Count only when every team still in is marked; result shown only at step 1.
4. **Points.** The shootout changes the order, not the totals (podium honest; like `pickWinner`).
5. **Old app / unknown kind.** Plays without the tiebreak (= today); its duplicates or later rounds are normalized
   on the next open in 0.43; its new rounds start as Open (defaults), never an unknown type.
6. **Unfinished tiebreak questions** are left out of the game; the creator flags them.
7. **Media on the answer screen.** None (compact card fits 12 rows on phones); the question screen has it.
8. **AI sends more than 5.** Kept (≤ 50). Fewer → shortfall; "as it is" tops up with empty questions.
9. **"Write questions with AI" for the tiebreak.** Not in 0.43.0; later.
10. **AC6 and budgets.** OFL once first; still over → ask Moni; 80 KB not raised; heroes +2.5 KB on Moni's standing
    permission; every number in DECISIONS.
11. **Back after a decision / edits mid-shootout.** Outcome is derived: Back shows the deciding question, changing
    a mark re-opens the shootout; the tie stays reachable after a pick; one-step Undo for Skip.
12. **3+ teams all out?** Impossible: a question with 0 or all scorers knocks nobody out.
13. **Taste for Moni at the gate (not blocking):** "Дузпи" as the one BG word, the intro timing (~3.6 s), the chalk
    line look, whether the podium should say "won on the tiebreak", the tie tile renamed "Tie".

## Critique log (2026-11-30, two critics; each checked against the code)
C1-1 applied — `convert.ts round()` looks up any registered kind; apart types intercepted, add-rounds leaves it out (fixed, not error).
C1-2 applied — `duplicateRound` has no kind check, `limits.ts` forbids lock-outs: no refusal; `normalizeTiebreak` in `open()`.
C1-3 applied — `ops.ts addRound` copies `findLast(!shapeOf)`: skips apart; defaults `open` + `newAnswerType: "number"`.
C1-4 applied — index-based drag/check/lines: normalization keeps the tiebreak last everywhere.
C1-5 applied — `isValidQuestion` runs every schema: limits moved out of the schema; `Math.round` rounding.
C1-6 applied — language-aware `parseNumber`, "read as" line, reader takes JSON numbers / dot-decimal only; tests added.
C1-7 applied — `guide.ts:159` "whole numbers" line amended; example uses 8848.86.
C1-8 applied — `read-text.ts merge` keeps only `rounds`: a later `tiebreak` is lifted; test.
C1-9 applied — bad tiebreak questions are left out (fixed); the shortfall's "as it is" covers the count.
C1-10 applied — "as it is" tops up to 5 empty Number questions; share target in TB-05 e2e.
C1-11 applied — `draftOptions` uses `app.lang`: `withTiebreakName` after the language is final; no stored rules.
C1-12 applied — AC6 re-baseline removed; TB-07 stops and asks Moni (HEROES-PLAN #41).
C1-13 applied — jobs room, chooser/convert names, quiz-music, empty state, card-menu, music.ts added to §1.3 with tests.
C1-14 applied — own question reader; `takesPictures` is true for shapeless kinds; pictures/seconds/points ignored.
C1-15 applied — `RoundKind.minQuestions` read by the question ops.
C1-16 applied — `[]` = none; >3 decimals rounded on blur in the editor.
C1-17 applied — guide says the example is format only, never reuse its questions.
C1-18 applied — merged with C2-6: DECISIONS + HEROES-PLAN §3.7 amendment.
C2-1 applied — reveal is a same-screen redraw (`screen-slot` key has `step`): `react` from the shown result.
C2-2 applied — `kinds.ts:41` tie rule kept without `winner`; back-to-tie test.
C2-3 applied — `create.ts` keys media/music on standard names: screen-kind flags; create test with clip + music.
C2-4 applied — current row hidden until step 1 in views and `SceneData`; e2e.
C2-5 applied — same as C1-12.
C2-6 applied — DECISIONS + HEROES-PLAN amendment; only the winner loops on the answer screen, >5 rest on the intro.
C2-7 applied — `heroHead()` is a cropped still: the view places small full figures and the crown; scene only plays.
C2-8 applied — `layout()` with `fitDown` for both views; fit e2e in TB-07.
C2-9 applied — `slide.ts:104` always shows points: `apart` slide flag; n = played place; one top-line text.
C2-10 applied — normalization (C1-2/C1-4) + jobs room in the exclusions.
C2-11 applied — Skip guard with `replace(before)`; `game/move.ts`; order lives in `shootout.ts`, passed to `finalStandings`.
C2-12 applied — payload type checks; non-contender/out marks ignored; property test.
C2-13 applied — ranks by (total, exit); unit test with a bonus after a run-out.
C2-14 applied — `play.ts:23` trudge is a loop: stopped after one cycle; test.
C2-15 applied — `tie.hint` reworded, tie tile "Tie"/"Равенство", one BG term "дузпи".
C2-16 applied — both choices (no save migration, section instead of settings toggle) recorded in DECISIONS.
C2-17 applied — the listed tests added to TB-06/TB-07/TB-09 (panel entry, Back, auto mode, media, menus, setLang, peekNext, reduced motion, new contender, walk fixture).
Rejected: none — every finding matched the code (file:line checked); C1-1 and C1-9 adapted (fixed notes, not errors, so no answer is blocked).
