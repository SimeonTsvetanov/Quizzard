# Quizmage quiz creator — desktop audit before the redesign

Live https://quizmage.com/ (0.83.0), Chromium via Playwright, 2026-12-27. Viewports 1440x810, 1920x1080, 1280x720, 390x844;
dark, plus light for the main screens; BG and DE spot checks. Source read in `/home/user/quizzard/miniapps/quiz` (nothing written
there). Screenshots and raw numbers: `/tmp/claude-0/s/320016120364/scratchpad/creator-audit/` (names below are relative to it;
`*-<width>-<scheme>.png`; `__full` = whole page). Full-page shots show a black band under the sticky header and some cards
mid entrance animation: capture artefacts, not bugs. Moni's two shots: the library with one quiz and the guided first
question, both with the assistant band (the band was not reproduced; no assistant was connected).

Severity: **Critical** = blocks a task or fails WCAG AA; **High** = makes a first-time quizmaster hunt or go wrong;
**Medium** = slows or clutters; **Low** = polish. Frequency: A = always, S = sometimes, R = rare.
"Empty" = share of the first viewport with no content box. "Edges" = distinct left x positions of visible text and controls.
"Accent" = accent-filled controls (selected chips and segments included, because the eye reads them the same).

## 0. The short diagnosis

The screens are a phone app stretched over a desktop. Each part is reasonable on a 390 px phone (one column, one primary,
a fixed bottom bar); on a computer the same parts are placed side by side without one shared grid, one header or one primary:

- the quiz page has two headers (quiz card left, round header right), 4 accent controls, 38–47 left edges;
- the work (question text, its fields, its picture on the projector) is split over three screens that never show together;
- the fixed frame is the page, not the viewport, so the things that must stay (list of rounds, Play, preview controls, Done
  next to the field) scroll away or never appear.

What already works and should be kept: confirm/Undo logic, New quiz window (2 steps, one primary), round chooser, unfinished
list before Play/Export, live slide beside the form, keyboard shortcuts, autosave with "Saved", the phone layout in general.

## 1. Measurements

| State | page height 1440x810 | accent | edges 1440 / 1920 | empty 1440 / 1920 | below the fold at 1440x810 |
|---|---|---|---|---|---|
| Library empty | 969 | 1 | 6 / 6 | 28% / 46% | footer only, yet the page scrolls |
| Library 1 quiz | 810 | 1 | 7 / 7 | 81% / 88% | nothing |
| Library 6 | 986 | 1 | 19 / 23 | 67% / 77% | |
| Library 30 | 1971 | 1 | 18 / 22 | 43% / 44% | phone: 5448 px |
| Quiz, no rounds | 1006 | 1 | 7 | 82% | |
| Quiz, one empty round | 1190 | 2 | 16 | 56% | |
| Quiz, 3 rounds / 15 q | 1771 | 4 | 38 / 47 | 30% / 47% | Add round (y 1099), Add question (1029), AI, tiebreak (1450) |
| Same, round settings open | 2110 | 6 | 23 | 18% | first question card moves to y 1125 |
| Quiz, 12 rounds / 118 q | 4582 | 4 (6 with settings open) | 22–31 | 15–18% | 342 controls |
| Editor, open answer | 1886 | 3 | 16 | 37% / 41% | time/points (930), explanation (1224), delete (1775) |
| Editor, multiple choice | 2112 | 3 | 14 / 18 | 37% / 41% | options C, D; add option (839) |
| Preview | 1279 (1920: 1450; 1280x720: 1189) | 0 | 3 | 17% / 21% | Previous, Show answer, Next (959); choice options C, D (874) |

Distances at 1440x810 (centre to centre, CSS px): kind chip to the live slide it changes 990; prompt field to Done 889;
answer field to "Show answer" 468; "Add round" to the head of the round pane 1199; "Round settings" to the first card it
affects 444; "Add question" to the first card 548; Play to Add question 750; editor title to the previous/next arrows 1100.

Eye path on the quiz page: title of the quiz (48,173) → title of the round (436,101) → settings bar (376,209) → questions
(y 364) → next step "Add question" (376,1029, off screen) → "Add round" (32,1099, off screen) → Play (48,340). Four jumps
across the whole window, two of them to something not visible.

## 2. Screen by screen

### 2.1 Library (`screens/library.ts`) — 01, 02, 03, 04
Purpose: pick a quiz to run or edit, or start one. Main action: New quiz (empty: Play a sample quiz).

| Element | Group / position | Weight | Freq |
|---|---|---|---|
| "Your quizzes", count line | title, far left | medium | A |
| New quiz | floating block, far right, above the title line | accent | A |
| Open a quiz file, Make a quiz with AI, Join a game (Beta), Connect an assistant (Beta) | same block, 2–3 rows | 4 equal grey buttons | S / R |
| Search (from 6 quizzes) | own row, left | field | S |
| Quiz card: deck icon, name, rounds·questions·minutes, date·size | grid | card | A |
| Card icons: pencil, copy, red trash | bottom right of every card | red is the only colour | R |
| Sample quizzes | centred under the grid | text link | S |
| Assistant band | full width on top | tinted bar | R |

Problems: actions are detached from the title and from the thing they act on; 81–88% empty with one quiz; a card has no
visible Play or Edit (the body is the button); the pencil means **rename**, so a first-timer presses it to edit; red trash
repeats on every card; "Join a game" is a player's action among the author's; the empty state is a full-width panel with six
centred buttons and the page already scrolls; phone: four full-width buttons before the first quiz.

### 2.2 New quiz window (`new-quiz-window.ts`, `new-quiz*.ts`) — 05, 06
Purpose: name, language, first round kind. Main action: Create, then a kind. Name (A), language (S), Create (accent), then five
kinds as rows (A). 0–1 accent, 4 edges, centred: fine. Only cost: two steps where a desktop dialog could show one (Low).

### 2.3 Guided first question (`editor.ts`, `editor-guide.ts`) — 07, 08 (Moni's second shot)
Purpose: write the first question without seeing every option. Main action: Done.
"< New quiz" top left (A), "Question 1" (A), **Skip for now** far top right at x 1294 (S), form left: kind, question, answer
type, answer, "More settings" (A), live slide right, Show answer, Done 579 px wide (710 at 1920) (A).
Problems: 3 accents (two selected chips and Done); 38–51% empty; Skip is as far from the form as the window allows; Done is
under the preview, not under the last field; after Done the quiz page hides the question just typed (09): the first thing a
new author sees after finishing is a blur.

### 2.4 Quiz page, left pane (`quiz.ts`, `quiz-actions.ts`) — 20, 21, 22, 29, 70, 72
Purpose: overview of the quiz and the way to play it. Main action: Play.

| Element | Position (pane 320 px) | Weight | Freq |
|---|---|---|---|
| "Your quizzes" back link | top of card | accent text | A |
| Quiz name field | under it | large | R |
| 3 stat tiles (rounds, questions, minutes) | row | tinted boxes, big numbers | S |
| Media meter, wanted-files block | under tiles | meter / second accent block | R |
| Play | full width | accent | A |
| Preview, Export | half each | grey | S |
| "1 question is not finished" | warning block | warning | S |
| "Quiz file, printing and music" (save, share, print, music, credits) | closed fold, long hint texts inside | grey bar, wraps to 2 lines | R |
| "Rounds" + round cards: number, name, count, dots, badge, 6 icons (drag, up, down, copy, red trash, more) | list | heavy | A |
| Add round, AI tools (add round, tiebreak, check), tiebreak section | end of list | accent + grey | S |

Problems: with no rounds all of it sits in a 320 px column and 75% of the window is blank (20); the pane neither sticks nor
scrolls on its own, so with 12 rounds one reads rounds 8–12 beside round 1's questions and Play is gone (72); stat tiles give
secondary numbers more weight than the questions (Moni: no shapes around secondary values); a new round shows 6 icon
buttons, red included, more than its name; "Add round" is 1099 px down.

### 2.5 Round pane / round page (`round.ts`, `question-card.ts`, `card-actions.ts`, `card-menu.ts`) — 11, 22–25, 27, 28, 71
Purpose: see and order the questions of one round. Main action: Add question / open a question.

| Element | Position | Weight | Freq |
|---|---|---|---|
| Round number tile, round name field | top, 972 px wide field | very heavy | A / R |
| count·minutes, "not finished" | under it | small | S |
| eye, copy, red trash, more | far right | 4 icons | S / R |
| "Round settings ▾" + summary | full-width bar | bar | S |
| "Questions", Cards/List segments | row, far left and far right | accent segment | A / S |
| "Questions are hidden — tap the eye to show" | under it, the eye is 800 px away | small grey | A |
| Question cards (3 across) with blurred slide, kind, time, points, 6 icons | grid | heavy, unreadable | A |
| "Write questions with AI" | 1032 px grey bar | heavier than Add question | S |
| Add question | 224 px accent, below the AI bar | accent | A |
| Find a question (from 13) | above list | field | S |

Problems: the author cannot read their own questions until pressing a small eye, on every visit, in cards **and** list (22,
25, 70); time and points repeat on every card although they are the round's; the AI bar outweighs the main action; Add
question is below the fold from about 3 questions; Preview and "Play from here" of a question are hidden in "…"; round
duplicate/delete exist three times (round card, round head, round settings).
Alerts (30) are good: Cancel / red "Delete round", initial focus Cancel.

### 2.6 Round settings (`round-settings.ts`, `round-apply.ts`, `round-rules.ts`) — 26
Purpose: defaults for the round's questions. No primary. Time stepper, points + note, default kind chips, default answer chips,
apply to all, "answers one by one", "follow by themselves", rules text, duplicate, delete (all S/R).
Problems: unfolds to about 800 px between the title and the questions; controls stretched over 1000 px; adds 2 accents; phone
page 1996–3436 px.

### 2.7 Round chooser (`round-chooser.ts`) — 12, 31
Purpose: pick the kind of a new round. Five rows with icon and line. Clear, centred, no problem found.

### 2.8 Special rounds and tiebreak (`round-special.ts`, `round-task.ts`, `tiebreak-card.ts`) — 60–64
Golden pyramid, Safe, "Make the quizmaster laugh", Free game, tiebreak: same pane with fixed questions or their own fields.
Problems: a round added a second ago is already red/amber "Not finished" on every card with "6 questions are not finished"
beside Play (errors before the person did anything); the tiebreak has its own section under the AI tools, far down.
Special editors (61): fewer fields, "asks for 1 · 0 accepted" is terse wording.

### 2.9 Question editor (`editor.ts`, `editor-head.ts`, `editor-files.ts`, `editor-timing.ts`, `kinds-ui/`, `answers-ui/`) — 40–50, 63, 85
Purpose: write one question and see its slide. Main action: Done (or Add another).

| Element | Position | Weight | Freq |
|---|---|---|---|
| "< round name" | top left | accent link | A |
| "Question N of M" | left | title | A |
| previous / next arrows | far right, 1100 px from the title | 2 grey squares | S |
| "In round" select | own row, 448 px | large | R |
| wanted-file note | top of form | plain large text | R |
| Kind of question: Text/Picture/Audio/Video | form, 4 wide chips | accent | R after the first |
| Question | textarea | field | A |
| Picture/audio/video slot: choose, Cut, Replace, Remove, credit | form | buttons | S |
| How it is answered: Open/Choice/True-false/Number | 4 wide chips | accent | R |
| Answer / options (tick, letter, text, ×) / true-false / number+unit | form | fields | A |
| Time, Points + note, "From the round" chips | form | steppers, pills | R |
| Music, explanation, wanted answer, answer media, host note | form, below the fold | fields | R |
| Duplicate, Delete question | end of form (y 1775) | grey, red | R |
| "How it will look" live slide, Show answer | right column | strong | A |
| Add another, Done | under the slide | grey / accent | A |

Per kind/type: text+open = shortest (1886 px); choice 2112, C and D cut at 810 (the slide shows four, the form two); true/false
1851 with 4 accents; number 2000; picture/audio/video 2043–2087, media slot pushes the answer down; unfinished shows the badge.
Problems: a 2-screen-long single column beside a blank half (below Done nothing moves in on the right); rare settings have the
same size as the question; no list of the other questions, so moving means arrows one by one or back to the round; Done moves
between visits (y 660 / 712 and x 1118 / 1265); in tab order Add another and Done come after "Delete question" (13 stops from the
answer field), each option costs 3 stops including "Remove" (usability, not an AA failure; Ctrl+Enter exists, only in Help).

### 2.10 "More settings" in the simple form — 08
Unfolds the rest of 2.9 (page 1047 → 1952). Same problems.

### 2.11 Media and cut window (`media/`, `file-slot.ts`) — 49–51
Choose a file; Cut and shrink (the one accent), waveform/timeline, length. A good focused modal; keep it. "Remove" wraps alone
onto a second row in the slot (Low).

### 2.12 Preview (`preview.ts`) — 32, 33
Purpose: see a slide as the room sees it. Main action: Next. Close X and "round · question N of M" top left, 16:9 slide as wide
as the column, bar Previous / Show answer / Next under it, arrow keys and swipe.
**Critical on every desktop size tried:** the bar is off screen (y 959 of 810, 1130 of 1080, 869 of 720) and at 1440x810 and
1280x720 options C and D of a choice question are off screen too (33-preview-choice-1440-dark). The slide is sized by width
only. Phone is fine.

### 2.13 Samples (`samples.ts`) — 80, 81
A list of six (three languages) then an offer with Play (accent) / copy. Clear. The list is not grouped by language (Low).

### 2.14 AI windows (`ai-door.ts`, `ai/`) — 82, 91–94
Make a quiz, add a round, write questions, tiebreak, check answers: numbered steps (ask → copy → paste back). Dialog 704x794
scrolls inside at 1440x810; step 2 (paste) is below the fold; "Add a round" lists five kinds vertically before topic and
settings; two or three accents at once (chosen AI, Copy and open, Make). On desktop two columns (1 ask, 2 paste) would show
the whole task (Medium).

### 2.15 Quiz file, printing and music (`quiz-files.ts`, `quiz-music.ts`, `quiz-pack.ts`, `print/`) — 29, 86, 88
Save / share the file, print answer sheets and answers, songs from a folder / files / Quizmage music, progress + Cancel,
credits. All R. Inside a 320 px column with paragraphs of hints: the column becomes 1000+ px and pushes the rounds away (88).
Belongs in a "More" menu or a dialog.

### 2.16 Wanted files (`wanted-lines.ts`, `wanted/`) — 83–85
Accent block "Add the 2 files this quiz is waiting for" above Play (two accent blocks compete), a good sheet "Files to add"
(one primary "Choose all at once"), a plain note in the editor.

### 2.17 Credits (`quiz-credits.ts`) — 87
Small dialog, fine.

### 2.18 Assistant band and window (`agent/`, `?agent=on`) — 95, 96; Moni's shots
Window: status, two ways to connect, what it did — fine. The band is a full-width first row on every screen and pushes the
actual title down; on a desktop it is a status, a chip in the header would do (Medium; keep R1: always visible, one click to
disconnect).

### 2.19 Tips and asks (`tips.ts`, `unfinished.ts`, `launch.ts`) — 01b, 09, 89, 90
Tips are small bubbles (library, ready, TV/export, stage). Ask before Play/Export with unfinished questions lists them with a
way to each: good. "Play anyway" as the accent (primary) invites skipping the fix (Low).

### 2.20 Languages — 97, 98, 01-library-empty-*-{bg,de}
DE "Min. Spielzeit" wraps in a stat tile, "Quizdatei, Drucken und Musik" wraps; BG "Отворен отговор" / "Избор от няколко"
wrap in the 4-chip row at 1440. Any new layout must hold labels about 40% longer than English.

## 3. The task flow today: "make 2 rounds, 10 questions, play"

```
Library ──New quiz──▶ window 1 (name) ──Create──▶ window 2 (kind) ──Standard──▶ GUIDED EDITOR q1
   q1: type, answer, Done ──▶ QUIZ PAGE (round 1, questions blurred)
   Add question ──▶ EDITOR q2 ─Add another▶ q3 ─▶ q4 ─▶ q5 ──Done──▶ QUIZ PAGE      (phone: ROUND PAGE ──back──▶ quiz)
   Add round ──▶ chooser ──Standard──▶ QUIZ PAGE (round 2, empty)
   Add question ──▶ EDITOR q6 ─▶ q7 ─▶ q8 ─▶ q9 ─▶ q10 ──Done──▶ QUIZ PAGE ──Play──▶ player (teams)
```

| | clicks | of them into answer fields | scrolls | typed entries |
|---|---|---|---|---|
| 1440x810, 1920x1080 | 28 | 10 | 0 | 21 |
| 1280x720 | 28 | 10 | 2 (to Add question, to Add round) | 21 |
| 390x844 | 31 (+ open round, 2× back) | 10 | 0 | 21 |

Page changes on desktop: 5 (library→editor→quiz→editor→quiz→editor→quiz) plus 2 dialogs and the chooser. The click count is not
the problem; the context switches are: every "editor → quiz → editor" round trip loses sight of either the list or the fields,
and the pointer travels diagonally each time (Done 1265,660 → Add round 192,731 → Add question 488,585 → field 418,675).
Back and forth a person meets: quiz ⇄ editor to check a previous question (or arrows one at a time); quiz → preview → close
for the look of a whole round; editor → round → settings to change the time of "these questions"; library ⇄ quiz to rename
from the card.

## 4. Inventory: what must not get lost

Specs are `tests/e2e/quiz-<name>.spec.ts`; numbers = how many mention the hook or label. Files are under
`miniapps/quiz/packages/miniapp/src/`.

| Function | Drawn by | Pinned by (specs) |
|---|---|---|
| New quiz (window, language, kind, first question) | screens/library, new-quiz*, editor-guide | new, back, tips, ux, media |
| Open a quiz file | library, quiz-files | samples, media, agent-media, ux |
| AI: quiz, round, questions, tiebreak, check, share target, forget | ai-door, ai/ | 13: ai*, big-make, free-clip, phone-make, samples, tiebreak-creator |
| Join a game, assistant entry, band, window | library, agent/ | agent, agent-webmcp, agent-media |
| Samples (sheet, copy, play) | samples, samples-door | samples, host-guards, tips |
| Rename / duplicate / delete quiz (asks, Undo) | library | host, media, back |
| Search quizzes (from 6) | library | by text in ux (T7) |
| Quiz name, totals, media meter | quiz | 6 / 4 / 2 |
| Wanted files (line, sheet, note) | wanted-lines, wanted/, editor | wanted-sheet, free-clip, free-film, credits, agent-media |
| Play, Play from here / from round | quiz-actions, launch, card-menu | 42 (play), media, tiebreak-creator, ux |
| Preview (round, question, arrows, swipe, reveal) | preview | back, walk, fit, media |
| Export, ask when unfinished | quiz-actions, unfinished | 14 export, 10 unfinished |
| Save/share file, print answer sheets and answers, music, music pack, credits | quiz-files, print/, quiz-music, quiz-pack, quiz-credits | media, music-pack, credits, phone-fit, ux, walk |
| Add / open / reorder (drag, up, down, top, bottom) / duplicate / delete round | quiz, round-moves, card-actions, reorder, dom/drag | german-layout, phone-make, special, tiebreak-creator, ux, back, host, walk, big-make |
| Tiebreak add/remove | tiebreak-card | tiebreak-creator, ai-tiebreak, walk |
| Round name, settings, apply to all, rules, switches | round, round-settings, round-apply, round-rules | 7 settings, media |
| Special rounds | round-special, round-task | special |
| Hide/show questions (eye) | round | ux (blur, about line 523), phone-make |
| Cards/List, Find a question (13+) | round, question-find | 12 view mode; phone-fit, phone-make |
| Add question; question move/duplicate/delete/move to round | round, question-card, question-moves, card-menu | 6 add; 11 cards/rows; special, tiebreak-creator, ux |
| Kinds, answer types, prompt, answers | editor, kinds-ui/, answers-ui/ | kind 5, type 3, prompt 9 |
| Timing, music, explanation, wanted answer, answer media, host note | editor, editor-timing, editor-files | host, new, media |
| Cut/replace/remove media | media/, file-slot | 9 (media, ai-handoff, ux, wanted-fill …) |
| Live slide, Show answer, phone preview toggle | editor | fit, host, media, phone-fit |
| Previous/next, In round, Done, Add another, keys (Ctrl/Cmd+Enter, Alt+Up/Down) | editor, editor-head | 12 done, 5 add another, ux (arrows, keys), help.ts en/bg/de |
| Guided form: More settings, Skip for now | editor-guide | new |
| Back (link and browser), focus return | common, app/routes, app/moves | 14 history, 27 focus, back |
| Saved tick, tips, Undo toasts, update hold | app/saved-tick, tips | 12, 3 |

**Dependence on today's structure.** 61 quiz specs, 458 tests; 56 touch creator screens at all (mostly through `seed`/`openQuiz` in
`support/quiz-ux.ts` and `data-*` hooks, which survive a redesign). **24 specs (318 lines) use layout-bound hooks** (panes, cards
and rows, editor chrome, view mode, settings fold): agent-media, ai-tiebreak, back, big-make, celebrate, credits, fit, free-clip,
free-film, german-layout, host, media, music-pack, new, phone-fit, phone-make, special, tiebreak-creator, tips-list, tips,
ux-play, ux, walk, wanted-fill. Tests that pin the layout itself, so they need a decision, not a selector edit: phone-make
B-06 (list on phone, cards on wide), B-02 (Done/Add another/slide on screen on a phone on its side); ux "tall wide screen keeps
the side column: live slide with the bar under it", blur tests A-01/B-07, S8 (56 px rows), S9 ask, T1 keys, T7 search, T11
Play from here; back "symmetry" and Back paths; fit and german-layout (no cut label EN/BG/DE); phone-fit B-01, B-05, B-10,
L-02..L-05. No screenshot-comparison tests. Docs: `docs/how-to/make-a-quiz.md`, `reference/limits.md`, images in `docs/`.

**Technical constraints.**
- One route `#/quiz`; sub-screens (library, quiz, round, editor, preview, play, sample) are history state; Back walks
  editor → round → quiz → library. `?agent=on`, `?audience=1`, `?shared=1`, `?topic=`, `?online=on` exist.
- Level 1: no framework, DOM through `h()`; screens are redrawn whole by `App.draw` (a three-part window needs partial redraw so
  typing keeps focus and scroll: the largest technical risk).
- Bytes: first open 72.8 of 75 KB gzip. `screens/deck.ts` (quiz, round, editor, preview) is loaded lazily, so a new workspace
  does not count there; library changes and new first-open English strings do (2.2 KB spare). No total lazy budget for quiz.
  Player template 105.8 of 150 KB (not touched). New chunks must be precached (size-check).
- Page width: `main` is 960 px, 1680 px for the quiz from 1280 (`app/src/styles/layout.css`); two panes from 700 px; the editor
  side column is sticky from 700x520.
- Sheets and dialogs: `dom/sheet.ts` (bottom sheet on phone, card on desktop), shell confirm, Undo toast inside the open modal.
- Keyboard: toolbar arrows on card actions, hidden "Skip to the questions", focus returns to the card left, never to body.
- Languages en/bg/de; per-mini-app i18n files with lazy halves.

## 5. The ten worst problems (harm to a first-time quizmaster on a computer)

| # | Sev. | Problem (screenshot) | Principle | Fix direction |
|---|---|---|---|---|
| 1 | Critical | Preview: Previous / Show answer / Next off screen at 1440x810, 1920x1080, 1280x720; choice options C and D off screen at 810 and 720 (32, 33-preview-choice) | NN/g 1 visibility; HIG Layout (controls and content fit the window); our check "primary action reachable" (responsive-layout §9) | size the slide by height too: `min(100%, (available height) * 16/9)` |
| 2 | High | The author's questions are blurred on every visit, cards and list, also right after writing the first one (09, 22, 25, 70) | NN/g 6 recognition over recall, 1 status | ask Moni (his decision 2026-11-26): show on a computer by default, one clear "Hide from the room" switch; or hide only while a game or the audience window is open |
| 3 | High | List, fields and projected slide are never together; every new or checked question is a trip between pages (diagram §3, 11, 40) | list–detail pattern (HIG Split views; Material list-detail); Fitts | one workspace (§6) |
| 4 | High | No single next step: Play, Add round, Cards, Add question all accent, plus wanted block; AI bar wider than Add question (22, 83) | HIG Buttons (one or two prominent per view); Von Restorff; Hick | one accent per screen state; selection shown by tint, not the accent fill |
| 5 | High | Add round / Add question / tiebreak live at the ends of long columns; the left pane scrolls away with Play (22, 70, 72) | Fitts; HIG Sidebars (stays put, scrolls on its own) | fixed-height window, each column scrolls itself, add controls pinned |
| 6 | High | Editor: 1900–2100 px single column beside an empty half; rare settings same size as the question; Done under the slide, 889 px from the prompt, and it moves (40, 42) | progressive disclosure; Gestalt proximity; NN/g 8; Jakob | question + answers fit one screen; rare settings folded in the right column; actions fixed |
| 7 | High | Quiz page: two headers, 38–47 left edges, 86 controls (48 in view), 6 icons with red trash on every card and round (22) | Gestalt alignment/common region; Hick; Moni: destructive never loudest, no shapes on secondary values | one header, rows with one More each, secondary numbers as plain text |
| 8 | Medium | Library: actions float away from the title, 81–88% empty, no Play on the card, pencil = rename, Join a game mixed in; assistant band on top (02, Moni's first shot) | proximity; Jakob; match the real world | one toolbar on the grid's edges; Play + Edit on the card; rest in More; band becomes a header chip |
| 9 | Medium | Round settings unfold to 800 px inside the list and push every question off screen, controls 1000 px wide (26) | HIG Layout; progressive disclosure; proximity | settings in the detail area when the round is selected, max about 560 px |
| 10 | Medium | New special and tiebreak rounds are red "Not finished" at birth; "6 questions are not finished" before anything was typed (60, 62) | NN/g 5 and 9 (error timing), calm defaults | neutral "empty" until edited; warn at Play/Export (already there) |

Also: empty quiz = 75% blank right half (20); keyboard order puts Done after Delete (2.9); AI dialogs hide step 2 (2.14);
quiz-file/music paragraphs inside the narrow column (2.15). No new WCAG AA failure was found by these walks; items 2–10 are
usability and Apple-bar findings, not AA.

## 6. Proposed information architecture (desktop)

The field: information architecture (what belongs together) and visual hierarchy (what is seen first). The established shape for
"a collection you edit item by item" is list–detail with an inspector: slide editors and quiz creators that people already know
use it (slides left, canvas centre, properties right; from general knowledge, not re-checked today).

```
≥ 1100 px, window height fixed, no page scroll
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ‹ Quizzes │ Friday pub quiz  3 rounds · 15 q · 8 min · 1 to finish   Preview  More ▾  [Play] │
├──────────────────┬───────────────────────────────────────────┬───────────────────────────────┤
│ 1 General     ⋯  │ Question 2 of 6        ‹ ›                │ ┌───────── slide 16:9 ──────┐ │
│   1 Which river… │ [Text ▾]  [Multiple choice ▾]             │ │                           │ │
│ ▸ 2 Which plane… │ Question  ______________________________  │ └───────────────────────────┘ │
│   3 …            │ A ✓ Venus            B   Mars             │   Show answer                 │
│   + Question     │ C   Jupiter          D   Saturn           │ Time 30 s · 1 point           │
│ 2 Pictures    ⋯  │ Picture / sound (when the kind needs it)  │ ▸ Explanation and host note   │
│ + Round  · AI    │                        [Next question]    │ ▸ Music, answer picture       │
└──────────────────┴───────────────────────────────────────────┴───────────────────────────────┘
```

Merged into the window: quiz page, round pane, question editor, the round's question preview, round settings.
- Left outline (280–320 px, own scroll): rounds with their questions as one-line rows (number, text, kind icon, a dot when
  unfinished). Drag and Alt+arrows reorder; one "⋯" per row (duplicate, move to round, play from here, delete). "+ Question"
  under the open round, "+ Round" and AI pinned at the bottom; tiebreak as the last row.
- Centre: the selected question. Selecting a round row puts its settings here (time, points, defaults, switches, rules);
  selecting the quiz name puts quiz things here. An empty quiz shows the round chooser here, not a blank half.
- Right (360–560 px): live slide, Show answer, then the question's rare settings folded.
- One accent: Play in the header; "Next question" is the form's quiet-strong button (Ctrl+Enter). "Done" disappears on desktop:
  everything saves as typed.
- More ▾: export, save/share file, print, music, credits (dialogs, not a fold in a column).

Stays its own: library (toolbar aligned to the grid, Play on the card), New quiz window, full Preview overlay (fit by height) and
the player, cut window, AI windows (two columns on desktop), samples, files-to-add, credits, alerts.

700–1099 px: outline + editor; slide behind a "Preview" toggle.
Phone: the same three parts as three steps. Quiz = the outline (Play pinned at the bottom); tap a row = the editor screen (prompt
first, bottom bar: preview toggle, Next, Done); round row = its settings screen. No change of habits; phone-make/phone-fit stay
largely valid.

**What it costs.**
- Code: rework `quiz.ts`, `round.ts`, `editor.ts`, `editor-head.ts`, `round-settings.ts` host, `quiz-actions.ts`, `preview.ts`;
  new outline component and a partial redraw (today every change redraws the screen); `quiz/round/editor/preview/library.css`;
  `help.ts` and a few strings in en/bg/de; `make-a-quiz.md` and docs images. The data model, player and storage do not change.
- Routes can stay: `editor`/`round`/`quiz` become "what is selected". On desktop, selecting should replace history (else Back
  walks every row clicked), which changes what `quiz-back` asserts.
- Tests: about 24 specs are exposed; keeping today's `data-*` hooks on the new elements leaves selector edits in most and real
  rewrites where the layout itself is asserted (§4) — an estimate, not tried.
- Lost or changed: the Cards view (rows replace it on desktop: ask Moni), "Done" on desktop, the blur default (ask Moni).
- Order of work: (a) preview fit — small, ship at once; (b) one accent, neutral empty rounds, More menu for file/print/music —
  small; (c) the workspace behind the 1100 px breakpoint, phone untouched — large; (d) library — small/medium, watch the 2.2 KB.

## 7. Automatic check

`a11y-check.mjs https://quizmage.com/` with creator scenarios (`audit-scripts/screens-creator.json`; log `audit-scripts/a11y.log`):
`a11y-check: 19 checks, 1 FAIL, 12 WARN, 6 PASS` — **partial run**: my 25-minute limit closed the browser during the 1280 px
tab walk, so dialogs, scenario focus, toast, reflow, reduced motion and language checks did **not** run on the creator screens.
- FAIL axe `target-size` on the editor at 390 (time stepper). Re-checked: the pinned bottom bar covers the stepper at the top
  scroll position (15 px left visible, 44b-editor-timing-top-390); scrolled into view there is no violation. Scroll-position
  artefact, not a fault of the control (Low).
- WARN heading order in the quiz pane (`.quiz-pane--rounds > .quiz-section`), no `h1` (shell), the 1x1 hidden skip button (by design).
- PASS as far as it ran: target size (36 runs), focus ring and its contrast, focus not obscured, no focus on body (38 runs).
- A first run from `#/quiz` (home screen only, scenarios did not start) also reported `390 /bg/: img sticks out 1px` on the
  policy/404 reflow check (outside the creator).

## 8. Needs Moni's eyes on real devices

VoiceOver (iPhone/Mac Safari) and TalkBack: the blur is CSS only (`styles/round.css`), so hidden questions should still be read
aloud (hear it on a device); order in the editor;
drag alternatives announced. Safari and Firefox desktop: the sticky columns and preview. Touch laptop/tablet 1024–1280 px:
which layout he wants. His real screen size and browser zoom. Not checked here: Safari, Firefox, real assistant band, 200% zoom
on the new states, online-room screens.
