# Quiz creator — SPEC

**Status:** approved by Moni 2026-11-23. Sources: `BRIEF.md` (his requirements, the reference quiz) and
his answers of 2026-11-23. After approval: `PLAN.md` (tasks), then build. Mini-app id `quiz`, route `#/quiz`.
People see it as **Quizzes** / **Куизове** ("Create and play quizzes", 0.48.1, DECISIONS 2026-12-05); "quiz creator" stays
the name of this mini-app in the dev docs and the code.

## 1. Purpose

Today Moni's group builds quiz nights by hand in PowerPoint — slow and painful. The quiz creator makes it **very
easy to collect questions into a quiz** on a phone or a computer and to **export one HTML file** that a host plays
on a TV or projector: questions with a timer, answers, team scores, leaderboard, podium — like the reference quiz.

The leading rule of the design: **modular and forward-compatible**. New question kinds, round kinds and looks are
added later without touching what exists, and **a quiz made today opens and plays in every later version**.

## 2. Scope of version 1

| # | Feature |
|---|---|
| F1 | **Library:** a list of quizzes (name, rounds, questions, size, last changed); create, open, rename, duplicate, delete (confirm + Undo). |
| F2 | **Rounds:** add, rename, reorder, delete. Round settings: name, default **time** per question, default **points**, default **question kind** and **answer type** for new questions, optional rules text shown before the round. |
| F3 | **Questions:** add, edit, duplicate, reorder, move to another round, delete. Adding asks the **kind** first (preselected from the round's default): **text, picture, audio, video**. |
| F4 | **Answer types** for every kind: **open** (answer text), **multiple choice** (2–8 options, **one or several correct**), **true / false**. Every question also has an optional **explanation** shown with the answer. |
| F5 | **Time and points per question:** taken from the round unless changed for this question; the question remembers its own values. |
| F6 | **Points as number + note:** points are a number (for adding up) and an optional **free text** shown to the teams, e.g. "1 for the band, 2 with the song". The note may stand alone. |
| F7 | **Media from the device:** the system file picker; the file is stored with the quiz on the device. Formats and limits: §5. A file that is too big or of the wrong format gets a clear message saying what is allowed. |
| F8 | **Preview:** every question is a small slide-like card in its round; tapping it opens a full preview drawn by the same code as the exported player. |
| F9 | **Export to play:** one **HTML file** (the player, §6) with the quiz and all its files inside; works offline, nothing is loaded from the internet. |
| F10 | **Quiz file:** export and import of a quiz as one file to **send to another person or device and keep editing** (and as a backup). Opening a quiz file someone sent you adds it to your library. |
| F11 | **Player:** title → teams → per round: rules → questions with the timer → answers revealed one by one → score entry → leaderboard → … → podium, tiebreak questions (a shootout) when first place is shared. Details: §6, §12. |
| F12 | **English and Bulgarian**, light and dark, phone and desktop, same look as the other tools (the `quiz` violet accent). Help section and user docs. |

**Not in version 1** (designed for, built later): special question and round kinds (hints,
wheel … — Golden pyramid and Safe came in §10); themed looks of the player; trimming or shrinking audio/video inside Quizmage; making a quiz with AI;
online sharing; several people editing one quiz.

## 3. Architecture — how it stays extendable

### 3.1 Data model (version 1 of the format)

```ts
QuizFile   { format: "quizzard-quiz", version: 1, quiz: Quiz, media: MediaEntry[] }
Quiz       { id, name, createdAt, updatedAt, language, rounds: Round[], settings: { teams: number } }
Round      { id, kind: "standard", name, rules?: string,
             defaults: { seconds: number, points: Points, questionKind: string, answerType: string },
             questions: Question[] }
Question   { id, kind: "text" | "picture" | "audio" | "video" | …, prompt: string,
             media?: MediaRef, answer: Answer, explanation?: string,
             seconds?: number, points?: Points }           // set only when different from the round
Answer     { type: "open", text: string }
         | { type: "choice", options: { id, text }[], correct: id[] }   // one or several
         | { type: "trueFalse", correct: boolean }
Points     { value: number, note?: string }
MediaRef   { id }        MediaEntry { id, type: "image"|"audio"|"video", mime, name, bytes, width?, height?, seconds? }
```

`kind` and `type` are **open strings**, not a closed list: the code that handles each lives in a registry.

### 3.2 Registries (the modular part)

| Registry | An entry provides | Version 1 entries |
|---|---|---|
| **Question kinds** | data schema + defaults, the editor form, the preview/player renderer, which media it needs | text, picture, audio, video |
| **Answer types** | schema, the editor part, how it shows on the question screen and at the reveal | open, choice, trueFalse; later list, digit, number, none |
| **Round kinds** | which screens the round produces in the player (rules, questions, answers, score) | standard; later pyramid, safe, laugh, task, tiebreak |
| **Player looks** | a stylesheet over the same markup | default |

Adding "golden pyramid" later = one new entry (its schema, its form, its renderer) and nothing else changes. The
creator's lists, the preview, the export and the player all go through the registries.

### 3.3 Old quizzes keep working

- Every saved quiz and every quiz file carries `version`. Opening runs **migrations** `1 → 2 → …` (pure functions,
  each with tests and a saved sample file of the older version kept in the repo).
- A file from a **newer** Quizmage than the one opening it is refused with a clear message ("update Quizmage"),
  never half-read.
- A question whose **kind is unknown** to this version is kept untouched and shown as "not supported in this
  version" — never dropped, so saving does not lose it.
- **An exported HTML never changes:** it contains the player of the day it was made, so it plays the same for good.

### 3.4 Code layout (`miniapps/quiz/`)

- `packages/core` — the model, validation (Zod), migrations, the registries' pure parts, limits, the quiz-file
  format, the export assembler. No DOM; unit and property tests.
- `packages/player` — the played quiz: its own small bundle (no framework), built into one template file.
- `packages/miniapp` — the creator's screens behind the Quizmage `mount` contract; no framework (Level 1), like the
  Answer sheet. Storage only through its storage module.

### 3.5 Storage

- Quizzes and media in **IndexedDB** (database of the area `quizzard-quiz:v1`); media as files (Blobs), apart from
  the quiz data, so a list opens fast. localStorage cannot hold media. Where the browser refuses a Blob in
  IndexedDB (WebKit in a private window) the same file is kept as its bytes and type (DECISIONS 2026-11-24).
- Shown in Settings → Your data with its size; Clear deletes it; the app-wide Export/Import does **not** include
  media (too large) — quizzes travel as quiz files (F10). Persistent storage is requested with the first media file.
- Before adding a file the free space is checked; "not enough space" is a clear message, never a silent failure.

## 4. Screens of the creator

1. **Library** — quiz cards, "New quiz", "Open a quiz file". "New quiz" is the **guided start** (DECISIONS 2026-12-13,
   forge design → guided-start; until then "New quiz" opened the first question's editor, 0.51.0): a small "New quiz"
   window (a sheet on a phone) asks one question per step, the wizard's bubble being the step's heading. Step 1 "What is
   your quiz called?": "Quiz name" (the free default name, selected), under it "Quiz language" (the AI form's list, the
   app's language chosen); "Create" (or Enter) makes the quiz and stores it at once with a standard "Round 1", so a reload
   or a closed app never leaves it without a round (code review 2026-12-13). Step 2 "What kind is the first round?" (the
   focus on that question; ↓ ↑ walk the kinds): one hint line and the five kinds of "Add round", Standard first and
   marked as the usual one; Standard keeps "Round 1", a special kind takes its place — one round either way — and the
   round opens ("Add question" focused for a standard round; a special round ready to fill).
   "Back" (and the browser's Back) returns to step 1 with the name and language kept; there "Next" changes the quiz.
   Closed before Create, nothing is made; closed after it — or while Create is still being written (✕, Escape, a tap
   outside, the browser's Back on step 1) — the quiz keeps its "Round 1" and its page opens. **Step 3**, only for the first quiz made by hand on the
   device with a standard round (until Help's "Show the tips again"): its first question in the editor's simple form —
   the wizard's heading "Type a question and its answer — enough to play!", the kind, the question, how it is answered
   and the answer; everything else under one folded "More settings"; one "Done" (no "Add another") and a quiet "Skip for
   now" beside the title. Done opens the quiz's page (Back: the library) with one hint, once: "Open Round 1 to add more
   questions." (two panes, the round already open beside the rounds: "Ready to play. Add more questions with “Add
   question”."); Skip opens it with the round empty — an untouched question goes, however step 3 is left (Done, its back
   link, the browser's Back). Every later question and quiz opens
   the full editor. Until one question is finished, the quiz shows "Add a question with its answer to play — with teams
   or alone." in place of Play, Preview and Export (0.51.0, design research 2026-12-05 #4); with no question at all it
   opens the first round that takes one.
2. **Quiz** — name, its rounds as a list with question counts and total time; "Add round"; "Preview", "Export to
   play", "Save quiz file".
3. **Round** — settings on top, question cards (slide previews) below, "Add question".
4. **Question editor** — kind → text → media (if the kind has one) → answer type and answers → points and time
   (showing "from the round" until changed) → explanation. Saves as you type; Undo for deletes.
5. **Preview** — the question as it will be played, in the player's own rendering.

One screen per step, no long scrolling forms; every control reachable with one hand on a phone.

## 5. Media: formats and limits

Checked against MDN's media guides (2026-11-23): MP4 with H.264 video and AAC audio is "a broadly-supported
combination — by every major browser"; MP3 and AAC-in-MP4 are the audio formats MDN states all major browsers
play; JPEG, PNG, GIF, SVG and WebP are listed for all versions of Chrome, Edge, Firefox, Opera and Safari.

| | Accepted in version 1 | Limit | On import |
|---|---|---|---|
| Picture | JPEG, PNG, WebP, GIF | 15 MB as picked | Large photos are scaled down to 1920 px on the long side and re-saved (JPEG/WebP); never stretched or cropped |
| Audio | MP3, M4A (AAC) | 15 MB each | Kept as is |
| Video | MP4 (H.264 + AAC) | 50 MB each | Kept as is; the codec is checked by trying to play it |
| Whole quiz | | 250 MB of media | The quiz screen shows the size used |

- Not accepted in version 1: HEIC photos (iPhone's own format — the picker usually converts them; if not, the
  message says so), WAV, OGG, MOV, WebM, SVG (can carry scripts).
- **Why these numbers:** inside the HTML every file becomes text about one third larger and is held in memory while
  playing; 250 MB of media is a ~335 MB file, the most a laptop browser opens comfortably. They are constants in
  `core` and easy to change after real use.
- A refused file's message names the file, its size or format, and the limit. Later: a Quizmage tool to shrink or
  trim audio and video, linked from that message (not in version 1).

## 6. The player (the exported HTML)

- **One file:** the player's code and styles, the quiz as data, each media file embedded and turned back into a
  playable file when the page opens. No network. Strict Content-Security-Policy inside the file.
- **Flow** (after the reference quiz): title → team names (1–13, default 4, "Team 1" …; one team plays alone, §14; the heroes are off for a new game
  unless the host's last game on this device had them on — 0.44.0, DECISIONS 2026-12-01; with the heroes on — 0.42.0,
  DECISIONS 2026-11-30 — each team has a random hero, the first ones from different families, and its hero's name as its
  name: "Quizmage", "B1", "Resident" …, numbered "B1 (2)" when taken; a name the host never typed follows a changed
  hero, a typed one stays; a team added while the heroes are off is "Team 5" …) → per round: rules → each question
  (kind renderer: text on top, media below — pictures fit the space with their own shape, audio/video with
  play/pause — then the options) with the **timer** (question's seconds; runs by itself and moves on; the host can
  pause, restart, go back) → "Answers" → reveal one by one with the explanation → **score entry** per team (number;
  the points note is shown) → **leaderboard** → … → **podium**; **tiebreak questions** when the first place is shared
  (the shootout, §12, since 0.43.0; without them, or skipped or used up, the tie screen: the host picks the winner or adds points).
- **Control:** on-screen buttons and keys (Space next, ← back, T timer, M menu, S scores, F full screen); a menu to
  jump to any round. Game state (teams, scores, position) is saved in the browser: a reload continues.
- **Scales like a slide** to the projector; usable on a phone too. English or Bulgarian by the quiz's language.

## 7. Acceptance criteria

| # | Criterion |
|---|---|
| AC1 | A quiz with 3 rounds and one question of every kind × every answer type is made on a phone (390 px) with no page that needs sideways scrolling; it survives a reload and an app restart. |
| AC2 | A question shows the round's time and points until changed; after a change it keeps its own when the round's defaults change. |
| AC3 | Points accept a number, a note, or both; the note appears on the question in the player and at score entry. |
| AC4 | A picture of any shape is shown whole, undistorted, in the preview and the player (portrait, landscape, panorama). |
| AC5 | A file over the limit or of another format is refused with a message naming the file and the limit; nothing is saved from it. |
| AC6 | "Export to play" gives one HTML file that opens from disk with no network (checked with the network off) and plays every question, including audio and video, in Chromium, Firefox and WebKit. |
| AC7 | "Save quiz file" on one device and "Open a quiz file" on another gives the same quiz, media included; opening it twice does not duplicate media. |
| AC8 | A version-1 sample file kept in the repo opens in every later version (migration test); a file of a newer version is refused with a message; an unknown question kind is kept through open → save. |
| AC9 | The player runs a whole game: teams, timer with auto-advance, reveal, score entry, leaderboard, podium, tie handling (the shootout of §12 first when the quiz has tiebreak questions); a reload in the middle continues where it was. |
| AC10 | Adding a new question kind in a test (a fake "kind") needs no change outside its own registry entry. |
| AC11 | Accessibility AA (contrast, 44 px targets, keyboard, screen-reader names) in the creator; reduced motion respected in both. Size: the creator's code ≤ 75 KB gzip on first open (60 KB until 2026-11-26); the player template ≤ 150 KB gzip without media (80 until the tiebreak's shootout, 84 until Stichy, DECISIONS 2026-12-01; 87 until the music's song order, DECISIONS 2026-12-02; 88 until playing alone, DECISIONS 2026-12-09; 96 until German, DECISIONS 2026-12-10; 100 until the share text and hints of 0.64.0, DECISIONS 2026-12-14). |

## 8. Risks

| Risk | Answer |
|---|---|
| Scope — the 2025 attempt stopped at "too complex" | Build in slices that are each usable: (1) model + library + text questions + preview, (2) the player and export, (3) pictures, (4) audio and video, (5) quiz files. |
| Device storage is cleared (iPhone, weeks unused, not installed) | Persistent storage request, the size shown, quiz files as backup, a hint to save a quiz file after big edits. |
| A huge HTML does not open on a phone | Limits (§5), the size shown before export, a warning above 100 MB. |
| A video's codec is not playable | Tried on import; refused with a message naming MP4 (H.264 + AAC). |
| Copyright of pictures, music, clips | The author's own responsibility: one line in Terms; files never leave the device except in files the author exports. Legal review before release. |

## 9. Decisions taken with Moni (2026-11-23)

1. The player has the whole game: teams, scores, leaderboard, podium, tiebreak.
2. Version 1 is hand-made quizzes with the user's own files; making quizzes with AI is a later feature.
3. Audio and video are accepted in one safe format each with size limits and clear errors; shrinking/trimming is a later tool.
4. A quiz can be sent to another person and opened on their phone (quiz file).
5. Multiple choice may have several correct options; points are a number and/or free text.
6. Above all: easy and fast to collect questions; modular so that new kinds are added later and old quizzes keep working.

## 10. Special rounds: Golden pyramid and Safe (2026-11-24)

Moni's request of 2026-11-24 — the first round kinds after `standard` (§3.2: one registry entry each). Both
are created ready-made, played with the same flow (rules → questions → "Answers" → reveals → score entry →
leaderboard) and scored by the host per team per round, as every round (teams write on paper).

### 10.1 Rules

| | Golden pyramid (`pyramid`) | Safe (`safe`) |
|---|---|---|
| Questions | exactly 4 | exactly 5 |
| What a team writes | question *n* asks for *n* answers (1, 2, 3, 4) | one digit 0–9 per question: the five digits are the safe's code |
| Points | 1 per answer that is in the question's list of **accepted answers**, at most *n* — 10 in all | 1 per right digit; all 5 right adds the **bonus** (default 3, 0–20 in the round's settings) on top: 5 + 3 = 8 |
| Over-answering | a team that writes more answers than asked scores 0 for that question | — |
| Answer type (fixed) | `list`: accepted answers, at least *n* for question *n*, more allowed (e.g. 50 US states) | `digit`: one digit 0–9 |
| Order | fixed: the position decides how many answers a question asks for | the questions may be reordered |
| Default time | 60 s per question | 45 s per question |

Question kinds text, picture, audio and video stay available in both. Questions cannot be added, deleted,
duplicated or moved into or out of a special round: those controls are not shown, and where a control is
expected a line says why ("A Golden pyramid round has exactly 4 questions").

### 10.2 Format (still version 1 — optional fields only)

- `Round.kind`: `"pyramid"` or `"safe"`; `Round.data` (new, optional, validated by the round kind): Safe
  `{ bonus: number }`. Pyramid question *n* stores `points: { value: n }` (question 1 takes the round's 1), so
  every reader adds the right numbers; the creator does not offer points in a special round.
- New answer types: `{ type: "list", items: string[] }` and `{ type: "digit", digit?: number }` (absent = not
  chosen yet). They are offered only in the round kind that fixes them.
- An older Quizmage keeps such a quiz untouched: the round kind is unknown (no screens, the player passes over
  it), its questions show as "not supported in this version" — nothing is lost on save (§3.3).
- Saved games do not change: a round's points per team stay one number. The Safe's entry is "digits right
  0–5"; the stored points are the digits plus the bonus at 5, so totals, the leaderboard, the Scores dialog,
  saved games and Undo need nothing new.

### 10.3 Screens

- **Creator.** "Add round" opens a chooser with three cards — Standard, Golden pyramid, Safe — each with its
  icon and one sentence. A special round arrives with its questions, points, answer type, default rules text
  (EN or BG by the quiz's language, editable) and time. Its card and pane carry a badge with the kind's icon
  and accent (gold pyramid, steel-and-brass safe). Settings: time and rules as usual; points as a fixed line
  ("1 point per correct answer · 10 in all"); Safe: the bonus. Editor: Pyramid — "Accepted answers", a list
  with the counter "asks for 3 · 7 accepted" (fewer than asked = not finished); Safe — ten big digit buttons.
- **Player.** The rules screen shows a small animated explanation (pyramid tiers 1-2-3-4; five code windows
  filling up and the bonus). Question and answer slides of a special round carry the round's picture on the
  side of a wide slide (on top, smaller, on an upright one); the question text keeps its own area.
  - Pyramid: four tiers of gold blocks (1, 2, 3, 4). The current question's tier glows; earlier tiers are
    filled. Before the reveal the answer area shows *n* numbered lines and "Write 3 answers — more than 3
    scores 0". At the reveal the tier's blocks flip one by one and the accepted answers appear as gold tiles:
    the first 12, then "+N more" (the host panel and the printed answers have the whole list).
  - Safe: a vault door with a dial (0–9), five lamps and five code windows. The current window glows; at each
    reveal the dial turns to the digit and it clicks into its window; the code so far stays on later slides;
    after the fifth digit the bolts slide back and the door swings open on the gold.
  - Score entry: Pyramid — a stepper 0–10; Safe — digits right 0–5, at 5 "5 + 3 bonus = 8". The points guide
    says the kind's rule. The round's answer list (score screen, break) shows Pyramid's accepted answers
    shortened ("Ohio, Iowa, Utah … +47") and Safe's digits with the whole code under them.
- Reduced motion: no turning, flipping or swinging; every state change is still visible at once. Animations
  are CSS (finite) and SVG drawn by the player's own code: they work in the exported page under its CSP.

### 10.4 Acceptance criteria

| # | Criterion |
|---|---|
| SR1 | "Add round" → Golden pyramid gives a round of 4 questions (points 1–4, `list`, rules text, 60 s); → Safe gives 5 questions (`digit`, bonus 3, rules, 45 s). |
| SR2 | In a special round there is no way to add, delete, duplicate or move a question in or out, nor to change its answer type or points; Pyramid questions do not move, Safe questions do. |
| SR3 | A Pyramid question with fewer accepted answers than it asks for, and a Safe question without a digit, count as not finished. |
| SR4 | The player plays both rounds start to end in the app, the audience window and the exported page; a reload keeps the game; the Safe's 5 digits store 5 + bonus points. |
| SR5 | A quiz with special rounds survives the quiz file round trip; a version-1 file without them opens as before. |
| SR6 | Phone 390 × 844 and 1280 × 800 / 1920 × 1080, light and dark, EN and BG: no clipped text, AA contrast, the question text never under the pyramid or the vault, also with a 500-character question. |

## 11. Heroes on stage (0.42.0, 2026-11-30)

Plan, tasks and review logs: `HEROES-PLAN.md`; how to add a hero: `MASCOTS.md`. Moni's request: a hero for every team that acts out
the standings, and more places where heroes show.

### 11.1 Rules
- **Thirteen heroes in eleven families**, declared once in `player/src/mascots.ts`: Quizmage (wizard), B1, B2, B3 (bananas), Resident (alien),
  Farty (duck; "Big Quizzard" before 0.43.0), Horny (unicorn), Stichy (bear), MonkY (monkey), MishiMaus (rat; both 2026-12-14), Drago (dragon), Presteak (cow; both 2026-12-17) and Bóbr Curvy (beaver; 2026-12-19: thirteen heroes for at most
  thirteen teams since 0.77.0, a hero and a colour of its own for each). Names
  are proper names, the same in English, Bulgarian and German.
  B2 always claps sourly.
- **Cast.** A team has a `hero` and a `colour` (0–11, distinct in a game). A new game has the quiz's `settings.teams` teams (default 4); each hero is drawn at random on the
  host's side (the move carries it, so the reducer stays pure and the audience window gets the same cast): the first eight teams from
  the eight families (one banana at most), then the other bananas, then repeats — fewest uses first — in a new colour. Teams may share a
  hero. A team's default name is its hero's name, "B1 (2)" when taken; a name never typed follows a changed hero, a typed one stays.
  An older save gets heroes by team order and keeps its names.
- **Switch (H-15, 0.44.0).** One setting in two places: "Heroes" at the top of the host's Teams screen (stage and host
  panel, with the hint "Each team gets a hero on stage.") and "Heroes on stage" in the menu. `GameState.heroes` — `true` =
  on, left out = off; a new game is off unless this device's last choice was on (`play.heroes` in the app's area,
  `quizzard-play-heroes` in an exported file's browser; written when the host switches, read when a new game is made).
  Off: no hero anywhere, the cast is still drawn and kept, and an added team is "Team N". Before the game starts (title
  and Teams screens) the names follow: on, a "Team N" name becomes its hero's free name; off, a hero's default name
  becomes "Team N" (its own number when free, else the lowest free one); a typed name stays; on again brings the same
  cast and names back. In the middle of a game only the stage changes. A game saved before 0.44.0 (where left out
  meant on) continues with the heroes off.
- **Where.** Teams (figure beside each name, the host's a button to the picker "Choose a hero"), the board after a round (a stage of
  places 1–5, and every team level with place 5 when it shares a podium place (smaller heroes), beside or above the list), the
  tie (a hero on each level team's card), the final (the award ceremony), and small heads in points entry, the board's rows, the Scores table and the break. Never: title, rules, questions, answers, pyramid, Safe, black screen,
  menu, the creator, the slide renderer.
- **Scenes** play once per arrival (`play`), draw their end state on a first draw or a redraw (`end`) and stand still in previews
  (`still`); Next ends one at once; reduced motion shows the end after a fade and no confetti.
- **Bundle.** The app loads the heroes lazily; the exported file carries them in a second script and style of its own, each with its
  own hash in the page's policy. Nothing is loaded from the network.

### 11.2 Acceptance criteria
| # | Criterion |
|---|---|
| H1 | A new game has 4 teams (`settings.teams`, default 4, which only an imported quiz file or a quiz made with AI (the draft's `teams` field) can change), of different families first, named after their heroes once the heroes are switched on (H10); selecting a hero in the picker changes it and a default name follows; a typed name stays; with 10 and 12 teams every name is unique and every colour distinct. |
| H2 | The picker is a labelled group of buttons with `aria-pressed`: arrows move, Enter and Space choose, Esc closes, the focus returns to the hero button; the audience window shows the change. |
| H3 | After a round the board's scene plays once to its end (every planned operation, nothing skipped), the heroes stand on the places of the standings, the standings are announced once; Next during a scene moves on and leaves no animation running. |
| H4 | A tie shows a hero on each level team's card; a tiebreak point makes it cheer; Winner crowns it and the others sulk. The final plays the ceremony (cup, confetti, claps; with more than three teams the last place sulks); a shared first place has all its heroes jump with the cup on their block. Teams level on points stand together on their place's block, on the board and on the final's podium; every hero on the board shows its team's points (H-14). |
| H5 | Small heads show in points entry, the board's rows, the Scores table and the break and cover no text; the head hops on +1 (not under reduced motion). |
| H6 | "Heroes on stage" off: no hero element anywhere, kept over a reload; on again brings them back. |
| H7 | The exported file plays the heroes offline with no request and no policy violation, and its audience window shows them. |
| H8 | No part of a scene covers text at 1280 × 720, 1920 × 1080, 390 × 844 and 844 × 390 with 4, 8 and 13 teams and 40-character names; axe finds no serious problem on the heroes' screens in both themes. |
| H9 | The heroes' block stays within its own budget (`PLAYER_HEROES_BUDGET_KB` 100 since 2026-12-14, measured 54.2 KB gzip with ten heroes; 51 and 50.9 KB in 0.43.0, with the shootout scenes, Stichy and the shared places) and the player template within 88 KB (80 KB until the tiebreak's shootout, 84 until Stichy, DECISIONS 2026-12-01; 87 until the music's song order, DECISIONS 2026-12-02); the first load of Home and of the creator contain no hero code. |
| H10 | (0.44.0) A new game has the heroes off — "Team 1" … "Team 4", no hero, picker or head — in the app and in the exported file. "Heroes" on the Teams screen (stage and host panel) switches them on: each team its hero, untyped names its hero's; off before the start gives "Team N" back, typed names stay, on again the same cast. The choice is kept over a reload and for this device's next new game; EN and BG (`quiz-heroes-switch.spec.ts`, `test/hero-switch.test.ts`). |

## 12. Tiebreak questions — the shootout (0.43.0, 2026-12-01)

Plan, tasks TB-01 … TB-11 and the critique log: `TIEBREAK-PLAN.md`. Moni's request (2026-11-30): reserve questions played only when two or
more teams finish level on first place — by hand a special set with any number of questions (3 to start), by AI always 5 — with the heroes
going to the shootout. The format is in `FORMAT.md`; the user docs are `docs/reference/tiebreak.md`, `docs/how-to/make-a-quiz.md` and
`docs/how-to/play-a-quiz.md`.

### 12.1 Rules
- **A round kind `tiebreak`** (`apart`): one per quiz, always last, never in round counts, numbering, menus or totals, no points. A quiz file
  of an older Quizmage opens (the kind is an open string; its player plays no screens of it = the tie screen). `normalizeTiebreak` keeps it
  single and last on every open and every creator change; no file is refused for its tiebreaks. Format version stays 1.
- **Answer type `number`:** `{ type: "number", value?, unit? }`, |value| ≤ 1e12, 3 decimals, unit ≤ 20 characters; read in the language of the app
  or the game (`parseNumber`: EN `.` decimal and `,` or space grouping by three; BG `,` or `.` decimal and space grouping). Offered in every
  free round; in a standard round it is only shown with the answer. Not finished until it has its value.
- **Creator:** a section "Tiebreak questions" under the rounds (add once = 3 Number questions; card apart, Remove with Undo, Preview); the pane
  keeps its last question, has its settings (the time and an optional rules text, empty = the stage's own in the game language; no points), "Add question" up to 50 (Number) and "Write tiebreak questions with AI" (0.47.0), no "Play from here"; print lists them after
  the rounds. Only finished questions are played (`ready.ts`).
- **AI:** a whole quiz's instructions ask for exactly 5 in a top-level `tiebreak` list (each `q` and `number`, optional `unit`, `explanation`,
  `note`; no points, seconds or pictures); fewer than 5 playable → a problem for the assistant, "Make it as it is" tops up to 5 empty Number
  questions. Since DECISIONS 2026-12-13 "Add a round with AI" (one round of the kind chosen) asks every time for 3 more
  (`TIEBREAK_AI_ROUND`; fewer when only fewer fit; the list's last item `{ "type": "tiebreak", "questions" }`), added after the quiz's
  own; "Write tiebreak questions with AI" (quiz, while fewer than 5; and the tiebreak) asks for 1–5 alone; both fill the tiebreak's empty
  questions first, with Undo (which takes back exactly what the run added). "Write questions with AI" never brings one.
- **Shootout:** after the last round, only while ≥ 2 teams share FIRST place and it is not skipped: "Tiebreak!" (rules, tracker, heroes' march) →
  per question the slide ("Tiebreak · Question n", no points) and its answer screen (a row per team that was level, a team already out dimmed and reading "Out"; the host types each number — or
  marks right / wrong — on the stage or in the panel; the result only at the reveal). A question counts when every team still in is marked:
  exactly one scorer (closest number, ties all score; "No answer" never; or the right marks) wins the quiz; none or all → everyone stays;
  otherwise with ≥ 3 teams the ones that missed are out. Order on the podium by points, then the shootout's winner and exit order; points never
  change. Used up or skipped (with Undo; "Play the tiebreak questions" returns) → the tie screen for the teams still in. Derived from the marks,
  saved with the game (`SAVE_VERSION` 1), the same in the audience window, a reload and the exported file.
- **Heroes:** the opening's march to a chalk line, small heroes in the answer rows (cheer, sulk, trudge), the winner's crown; HEROES-PLAN §3.7
  allows `shootout` and `shootout-answer`.

### 12.2 Acceptance criteria
| # | Criterion |
|---|---|
| TB1 | "Add tiebreak questions" adds three Number questions once; the section stays apart (never in the chooser, drag, totals or round numbers), keeps its last question, and is removed with Undo; a reload keeps it (`quiz-tiebreak-creator.spec.ts`). |
| TB2 | The Number editor reads the language of the app ("8,849" typed in EN is read as 8849 — groups only from five digits, as in BG; "8848,86" BG) with "Read as …" and rounds to 3 decimals on leaving; shown with its unit at the reveal in the language of the game (`quiz-tiebreak-creator.spec.ts`, `number-editor.test.ts`). |
| TB3 | A whole quiz made with AI carries 5 tiebreak questions; fewer is a problem with "Make it as it is" (topped up to 5, 2 unfinished); an old answer or one without the instructions has none and no problem (`quiz-ai.spec.ts`, `take.test.ts`, `draft.test.ts`). |
| TB3a | "Add a round with AI" adds one round of the kind chosen, with its settings, and 3 new tiebreak questions after the quiz's own (3 hand-written stay first, in order; a quiz without any gets a tiebreak); fewer or none is no problem, only said in the note ("+N tiebreak questions"); Undo takes back the round and exactly those questions (`quiz-ai-round.spec.ts`, `quiz-ai-tiebreak.spec.ts`, `round-ai.test.ts`). |
| TB4 | Two teams level on first place → "Tiebreak!" → numbers typed → the closest wins at the reveal → the final with that team first; the tie screen is never shown; levels on second or third place and quizzes without a tiebreak play as before (`quiz-tiebreak.spec.ts`). |
| TB5 | With 3 teams a team that misses while others score is out; used-up questions end on the tie screen for the teams still in; Skip and its Undo, Back and a corrected mark re-open the shootout; a reload continues on the same screen; auto mode waits on "Tiebreak!" (`quiz-tiebreak.spec.ts`, `shootout.test.ts`). |
| TB6 | The host panel types numbers that reach the room's window as they come in, without losing the caret; the audience window and the previews follow the skip rules (`quiz-tiebreak.spec.ts`). |
| TB7 | The heroes march to the line once, react at the reveal and crown the winner; no hero element with the heroes off; reduced motion shows the end (`quiz-heroes-shootout.spec.ts`). |
| TB8 | The exported file plays a shootout offline with the heroes on, with no request and no policy violation (`quiz-tiebreak-export.spec.ts`); axe finds no serious problem on the shootout's screens in both themes; the walk visits every shootout screen at five sizes. |
| TB9 | Every default team name (longest "Resident (13)") and an old save's "Big Quizzard (13)" shows whole on every screen at 1280 × 720, 1920 × 1080, 390 × 844 and 844 × 390 with 2–13 teams and in the host panel (`quiz-names.spec.ts`). |
| TB10 | The player template stays within 150 KB gzip and the text-only exported page within 717,000 characters (DECISIONS 2026-12-14, Moni's "промени границата на 150!"; 100 KB and 478,000 until then, DECISIONS 2026-12-12; 477,000 until then, DECISIONS 2026-12-11, playing alone and the quick mute; 473,000 until then, DECISIONS 2026-12-10, German; 96 KB and 462,000 until then, DECISIONS 2026-12-09, playing alone; 88 KB and 433,000 until then, DECISIONS 2026-12-02; 87 KB and 430,500 until the music's song order; 420,000 until H-14). |

## 13. Quizmage's music (0.46.0, 2026-12-02)

Moni (2026-12-02): free music for the questions for a host who has none, downloaded only when chosen and fitted
to the quiz. Decisions: DECISIONS 2026-12-02 "Quizmage's music".

### 13.1 Rules
- **The pack:** 60 instrumental songs from the Free Music Archive, each CC0 1.0 as its own FMA page states (the
  sentence quoted in `scripts/music-pack/tracks.json` and the manifest); the composition must be free too (CC0, the
  maker's own work, or a composer dead > 70 years and published before 1930) — a Public Domain Mark on a recording is
  not enough. First 90 s, 2 s fade-in, 3 s fade-out,
  mono, −18 LUFS, AAC-LC 48 kbps 44.1 kHz M4A with `+faststart`: `app/public/music/v1/<id>.m4a` + `manifest.json`
  (32,516,225 bytes). Built locally by `scripts/music-pack/build.ts` (ffmpeg); CI checks files against the manifest.
  Never precached, not in the sitemap or llms.txt; a changed pack is a new folder (`v2`).
- **The button:** "Use Quizmage's music" / "Музика от Quizmage" under the songs pickers in "Quiz file, printing and
  music", with a line about what and how much; also in the list of questions without music. It fills the same
  questions as the pickers (played rounds, not audio/video questions, not the tiebreak; a question with a song keeps it).
- **Download:** the manifest, then only the songs the plan names, one by one with "Downloading music 3 of 12…" and
  Cancel; each checked against its size and SHA-256. Offline, a failure or Cancel adds nothing.
- **The plan** (core `planPackMusic`, pure): a different song per question while the pack lasts, then question
  i + 60 repeats question i; rounds take the styles chill / jazz / retro / groove in an order seeded by the quiz id;
  a question of 60 s or more takes the calmest song left of its style, a shorter one the liveliest; the same quiz
  gets the same songs.
- **Fitted:** each song is cut to its question's time (at least 30 s, only when the song is over 10 s longer) by
  copying its packets (Mediabunny, no second encoding); stored like the host's own song with its credit line
  "<title> · <artist> · CC0 · Free Music Archive", shown in the question's editor and carried by the quiz file and
  the export. Undo and "Remove the music" take the songs off.
- **Song order in the player** (Moni 2026-12-02; any music, however added; app and exported quiz): the quiz's songs
  are every question's song in play order, each once. When a song ends while a question's time runs, the next song
  of that list after it starts at once (the first after the last), until the time is up — never the same song twice
  in a row; only a quiz with one song repeats it. Time up brings back the question's own song at its start. A break
  plays the same order and goes on where the previous break stopped (same song, same moment), saved with the game
  so it survives a reload. The screens between two rounds play it too (Moni 2026-12-17; `ScreenKind.isInterval`: the
  round's answers ahead, its points or tally, the standings; not the answer slides), as one stretch with the breaks,
  resting under a curtain that is not a running break. Every song fades in over its first second and out over its last; pause rests at once.

### 13.2 Acceptance criteria
| # | Criterion |
|---|---|
| MU1 | The button fills every question without music from `music/v1/` with a different song each, shows its progress, downloads only the songs needed, and offers Undo (`quiz-music-pack.spec.ts`). |
| MU2 | A connection lost half-way adds nothing and says so (`quiz-music-pack.spec.ts`); a damaged song, a refused answer and Cancel stop the whole download (`miniapp/test/pack.test.ts`). |
| MU3 | The plan's rules hold for any quiz and pack (fast-check, `core/test/music-pack.test.ts`). |
| MU4 | The editor shows each song's credit; the exported file carries the songs; the stage plays a song under a question with no console error; "Remove the music" takes them off. |
| MU5 | `scripts/music-pack/check.test.ts`: the shipped files match the manifest (count, sizes, SHA-256, licence fields) and every source field of tracks.json; only CC0. |
| MU6 | Never the same song twice in a row with two or more songs, every song before one comes again, and a break goes on where the last stopped, also from the saved game (fast-check, `player/test/music-order.test.ts`, `music.test.ts`). |
| MU7 | A 12 s question with three 2 s songs plays at least three different songs in a row, none looped, with no console error (`quiz-music-order.spec.ts`). |

## 14. Playing alone (0.57.0, 2026-12-08)

A game with **exactly one team** is played alone: the person answers on the slide (taps an option, types a written
answer), the app scores the picked answers, and after each round the person marks every typed answer right or wrong.
The rules (S1–S12), the score screen, saved games and the exported file are in [SOLO-SPEC.md](SOLO-SPEC.md); the
build's decisions in DECISIONS 2026-12-08 (SO-01 … SO-05). A game takes **1–13 teams** (12 until 0.77.0) (`MIN_TEAMS` 1, was 2); a game
with two or more teams plays as before. Since 0.66.0 (2026-12-15, SOLO-SPEC §8, replacing S9 for it) a **Golden
pyramid** alone is answered on the screen too: a field under each question opens a window with one numbered field per
answer asked for, and each answer is marked on its own (1 point); Laugh and Task rounds keep their points entry.
