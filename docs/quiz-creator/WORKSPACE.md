# The Quizzes tool on a computer: library and workspace

Moni, 2026-12-27 (two screenshots of 0.83.0): "there is no logic: one thing left, another right, a button in the middle …
as if thrown on the screen"; "make everything perfect, in the most logical and right way for a person". He left the choice
between the two mock-ups to us: variant 1 (list · form · slide). Facts behind it: `docs/research/LAYOUT-RESEARCH-2026-12-27.md`
(rules and sources), `docs/research/CREATOR-AUDIT-2026-12-27.md` (measurements, inventory §4, specs that depend on the layout).

## 1. Rules every screen here follows
1. **One accent-filled button per screen**: the next step. A selected option is a tint, never the fill.
2. **Things that belong together stand together**; an action stands at what it changes. No action alone in a far corner.
3. **One left edge** per column, one container with equal margins. No floating links, no full-width buttons on a computer.
4. **Few things first.** Rare settings one level down, never two; the closed row says its value ("Music · From the quiz").
5. **Status is small** (Saved, assistant, not finished); a warning only for something the person already began.
6. **Red only in the menu and the question that asks.** No red icon standing on a card or row.
7. **Nothing jumps**: a button keeps its place between states and visits; typing never moves another pane.
8. **Nothing gets lost**: every function of the audit's inventory (§4) has a place below.
9. Tokens only, no borders, no cut labels in en/bg/de, WCAG 2.2 AA, targets 44 px on touch, keyboard order = reading order.

## 2. Library (all sizes)
```
| ‹ (logo) Quizzes                               [assistant] [theme] [menu] |
|     Your quizzes   3 on this device                        [Search]       |
|     +--------------------+ +--------------------+ +--------------------+  |
|     | [+ New quiz]       | | Friday pub quiz    | | Around the world   |  |
|     | [Make a quiz w. AI]| | 3 rounds · 15 q …  | | …                  |  |
|     | [Open a quiz file] | | [Play] [Edit]   ⋯  | | [Play] [Edit]   ⋯  |  |
|     +--------------------+ +--------------------+ +--------------------+  |
|     Try a sample quiz   Ready to play, or copy one       All 6 samples    |
|     [sample] [sample] [sample]                                            |
```
- Container 1200 px, from an 1800 px window 1440 px; columns 3 / 4; one column on a phone. The start tile is always the grid's
  first cell, at the same place with 0, 1 or 30 quizzes. New quiz is the only filled button.
- **Card:** the name opens the quiz (as today, the whole head of the card); Play; Edit; ⋯ = Rename, Duplicate, Delete (asks,
  Undo as today). Play on a quiz that cannot be played yet says why and leads to the quiz, as Play in the quiz does today.
- **One quiz:** its card spans the free columns and shows its first slide at the right (drawn after the screen, its place kept;
  no first-open bytes). **No quiz:** that wide cell holds Quizmage's greeting with "Play a sample quiz" (tinted, not filled).
- Search from 6 quizzes, at the right end of the title row. Samples: three in the person's language first, "All 6 samples"
  opens today's sheet; from 12 quizzes the row is gone and only its heading line with the link stays.
- **Assistant** (only where the switch is on): one place, the header: "Connect an assistant" or, connected, a small mark with
  "Assistant connected"; both open its window, where Disconnect is. The full-width band goes on every screen. While an
  assistant is writing, the header mark says so (the text the band says today).
- **Join a game (Beta)** stays in Quizzes (Moni 2026-12-17: not on Home, not in the menu): "Have a code? Join a game (Beta)",
  the last line of the start tile, a quiet text link at least twice as far from the three buttons as they are from each other.

## 3. Workspace (window ≥ 1100 px wide; below it today's steps quiz → round → question, §5)
```
| ‹ (logo) Friday pub quiz ✎  3 rounds · 15 q · 8 min     ✓Saved  Preview  ⋯  [Play]  menu |
+------------------+---------------------------------+-------------------------------------+
| Rounds & q.  eye | Question 2 of 6         ‹ ›  ⋯  | [ slide 16:9 ]                      |
| 1 General …   ⋯  | Kind      [Text|Picture|Audio|Video]                                  |
|   1 Which …      | Question  [__________________]  | How it will look       Show answer  |
|   2 Which …  <   | (media)                         | Time            − 30 s +            |
|   + Add question | Answered  [Open|Choice|T/F|Nr]  | Points          − 1 +               |
| 2 Pictures   5 › | Answers   [..] [..]             | Explanation            None ›       |
|                  |                                 | Music        From the quiz ›        |
| [+ Round][AI]    | [Next question ›]  Ctrl+Enter   | After the answer · Host's note  ›   |
+------------------+---------------------------------+-------------------------------------+
```
**Frame.** The window's height is the workspace's height; the page does not scroll, each column scrolls itself, the foot of
the outline and of the form stay in sight. Outline 272 (320 from 1800), form ≥ 440, slide column the widest from 1440. The slide
also obeys the height. Whole workspace at most 1920 px, centred. The page's footer (links, wordmark) is not in the workspace.

**Bar.** One header, not two: the quiz's name (press it to rename in place), totals as plain text, Saved, Preview, ⋯, Play. ⋯ =
Export, Save/share the quiz file, Print, Music, Credits (when there are any), Check the answers with AI, the size of the media.
Each opens its own window; the fold "Quiz file, printing and music" goes. Play is the filled button once the quiz can be played;
before that the next step is (Add round / Add question / the form's button) and Play is quiet and says what is missing.
"1 to finish" beside the totals is a button that opens the first unfinished question.

**Outline.** Rounds with their questions as one-line rows: number, text (else "New question"), the kind's icon when it is not
text, a dot with a text alternative when it was begun and is not finished. Press a round = its settings in the middle and its
rows open; the chevron only opens and closes. One ⋯ per round and per question (shown on the selected and the hovered or focused
row; always on touch): move up/down/to the top/end, move to another round, duplicate, preview, play from here, delete. Drag as
today. Keys: ↑ ↓ walk the rows, Alt+↑ ↓ move, Delete does nothing. "+ Add question" ends every open round; foot: "+ Round" (the
chooser) and "With AI" (a menu: round, questions for this round, tiebreak). The tiebreak is the last row, with its own mark;
adding one is in "+ Round". Find a question from 13 questions. **The eye** hides all texts of the outline when people look at the
screen; on a computer they are **shown** until it is pressed (changes 2026-11-26; Moni 2026-12-27), remembered for the visit. On
a phone everything stays as it is.

**Middle.** A question: kind, question, its file, how it is answered, the answers. Choice: two columns, one when an answer is
long. A wanted file says so in the file's place. The foot has one button: "Next question ›", on the round's last question
"+ Add question"; Ctrl/Cmd+Enter does the same. No "Done": everything is saved as it is typed. "In round" is in ⋯ ("Move to
another round"). A round: its name, answers one by one, follow by themselves, kind and answer type for new questions, "use for all
its questions"; a round with a task of its own also the text for the screen. An option grows by lines while it is written, so the
author always reads all of it. An empty quiz: the round chooser stands here, drawn as the start, not as a dialog. An empty round: one sentence and "+ Add question"
(filled), "Write questions with AI" (quiet).

**Right.** The live slide (a round: the slide that opens it), Show answer under it, then what is rare: time, points and note,
explanation, music, picture/sound/video with the answer, wanted answer, the host's note. A round has the same card in the same
place: time and points per question (or a special round's own values), note, rules for the teams, a task's music. Closed rows show their value, one opens
at a time in place. A value of the round reads "30 s · from the round"; changed, it offers the way back.

**Selecting** changes only what is selected: the outline keeps its scroll and focus, the form is drawn anew, nothing flashes. It
**replaces** the history entry: Back always leaves for the library. The route still says quiz/round/editor, so a window made
narrower shows the same thing in the phone's steps, and Back walks up from there. Opening a quiz selects what was open last,
else its first question, else its first round. New question: selected, focus in its text. Deleted: the next one, else the round.
Undo selects it again. An assistant's change or a downloaded file redraws only its pane and never takes the focus or a text
being typed.

**The start.** New quiz (its window as today) lands in the workspace with question 1 open. The guide speaks once in the form;
"More settings" and "Skip for now" go on a computer: the right column and the outline are there.

## 4. The full Preview and other windows
Preview obeys the window's height too: Previous, Show answer and Next are always in sight (720 px high and up; 360 on a phone on
its side). AI windows, the cut window, samples, files, alerts: unchanged, opened from the places above.
A round or question that nobody has touched is "empty", not "Not finished"; Play and Export still count it.

## 5. Phone and narrow windows (< 1100 px)
The same steps as today. Taken over: one filled button per screen, selected options as tints, ⋯ instead of the row of six icons
(the drag handle stays), the quiz card's ⋯ menu, calm empty rounds. A round's ⋯ stands on its title's line; "Questions hidden —
tap to show" is itself what shows them. Nothing else moves.

## 6. How it is proved
- A script measures at 1100×700, 1280×720, 1440×810, 1920×1080, 2560×1300 and Moni's tablet (1400×840), en/bg/de, both themes:
  one filled button; the page does not scroll; foot buttons in sight; no cut label; no two boxes overlapping; slide ≥ form's
  width from 1440; selecting a row moves nothing outside the form and the slide.
- "2 rounds, 10 questions, play" (28 presses, 5 page changes in 0.83.0) takes fewer presses and no page change but Play.
- Typing 200 characters fast while the slide redraws loses none and keeps the caret; 30 rounds × 20 questions stay quick
  (selecting < 100 ms on this machine).
- Every line of the audit's inventory is walked by a test in the new place. No budget raised: quiz first open ≤ 75 KB.

## 7. As built
**Two arrangements of the same parts.** `screens/arrangement.ts` gives the routes quiz, round and editor to `screens/workspace/`
when the window has room (`app/room.ts`: `width >= 1100px`), else to the phone's steps. The parts both draw — a question's
fields (`screens/question-parts.ts`), a round's settings (`screens/round-settings.ts`, `round-task.ts`), the live slide
(`screens/live-slide.ts`), the "⋯" lists (`card-menu.ts`, `row-menu.ts`), the media pickers, sheets and dialogs — exist once.

**Modules** (`screens/workspace/`, in the lazy deck chunk, with its own lazy texts `i18n/*-desk.ts`): `index` the frame and the
redraw · `body` which pane is on show, its keys · `selection` what is selected ↔ the route · `bar`, `quiz-menu`, `windows` the
shell's header, the quiz's ⋯ and the windows it opens · `notes` what must be said about the whole quiz · `outline*` rows, keys,
find, foot · `reconcile` rows drawn anew only when what they say changed · `pane` a pane's redraw · `question-pane` + `form-foot` +
`question-rows`, `round-pane` + `round-foot` + `round-slides`, `start-pane` the middle and the right column · `rows` a row that
holds a control or opens · `fit-options` one or two columns of options · `play/opening.ts` the player's own opening slide.
CSS: `workspace.css` (frame, bar), `outline.css`, `desk-form.css`, `desk-side.css`, `desk-rows.css`. The shell gives one more optional place,
`slots.headerTitle`, beside its logo.

**Redraw.** `App.draw()` asks the workspace first (`view.workspace.redraw`): while it is on show for the same quiz and
language nothing is replaced; each pane decides by itself.
- *Bar and outline* are brought up to date row by row, so scroll and focus stay.
- *Form and right column* are drawn anew when something else is selected, or when the question or round changed from outside.
  Typing changes the quiz without a draw: only the slide, that row's text, the totals and Play follow. A change from outside
  while the person is in a text field of the pane waits until the field is left.
- *Windows* opened from ⋯ stay open over a redraw and show the new state.

**Selecting and history.** Every move between a quiz's quiz, round and editor routes replaces the entry (`app/moves.ts`), through
`App.open`, so a waiting new version may still ride on it. The route `quiz` selects: open last in this visit of the page, else the
first question, else the first round. Back over an entry of the same quiz goes on to the library (`mount.ts`). Crossing 1100 px draws
the same route in the other arrangement; made narrower, the entries of the steps above it are laid under it, so Back walks up.

**Undo** acts on the quiz as before and then selects what came back. **The assistant's edits and downloaded files** come through
the same keeper as before (`agent/screen.ts`): over the workspace it waits only for a press or a file being worked on, for the panes
wait for their own fields and windows stay. **Updates** wait as before: a clip playing, answers kept under another answer type, a
file being picked, a note that must be read.

**Decided while building, where §3 was silent or wrong for a person:**
- *Widths.* Outline 240 at 1100–1279, 272 from 1280, 304 on a touch screen, 320 from 1800; form at least 400 below 1280, 440 from
  1280, 480 from 1800. With §3's 272 + 440 at 1100 the slide was a stamp of 330 px.
- *Keys.* ↑ ↓ in the outline select what they reach (120 ms after the last press); Enter goes into the text. Tab stops there three
  times: the row, its ⋯, its round's "Add question".
- *After a delete*: the one that took the place, else the one before, else the round.
- *The number of questions* of a round gives its place to ⋯ under the pointer; on touch ⋯ is always there and the number is in the
  round's own head.
- *The note to the points* is a row of its own; steppers stay short. "From the round" is words only where the column has room for
  them; the way back to the round's value is always there.
- *The assistant's mark* (§2) stands first among the bar's buttons, whichever is drawn first: Play is always the last.
- *"To finish" is amber* in both themes; red is an error, or deleting. *"8 options at most"* is muted text, not a button.
- *Music* is a row like the others, also in a task round: one press shows the field (the phone keeps its fold). An opened row comes
  into view, and "With the answer" is open by itself while its file is waited for.
- *A list that asks before it deletes* closes first, so "Cancel" gives the focus back to its "⋯".
- *Rounds with a task* show what the teams see and, under it, the slide that opens the round; the tiebreak shows its first question.
  An empty round says so in the slide's place. "New questions are" is not asked of rounds whose questions are fixed.
- *What is missing* stands in quiet words beside the form's button; the coloured mark is the dot in the outline.
- *Files to add* and *what was put right while reading an AI answer* are one quiet line each over the panes; the wizard's hint floats
  under the bar and moves nothing.
- *Chosen chips and segments* are a tint with a ring, in both arrangements: the filled colour is kept for the one main button.
- *The tiebreak* can be given more questions by an assistant while it is the round that is open ("With AI").
- *The longest quiz* is 20 rounds (the format's limit), so it is measured at 20 × 30 questions, not 30 × 20: selecting takes as long
  as in a quiz of one round, because only open rounds have rows.
