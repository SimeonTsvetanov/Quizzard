> Reviewer report B of the UX audit of Quizmage 0.58.4 (2026-12-11), as delivered. Summary and priorities:
> `docs/research/UX-AUDIT-2026-12-11.md`. Screenshot names refer to the session scratchpad folder `audit-1211/B/`
> (not in the repo); the eleven key pictures are in `shots/`.

# Reviewer B report: making a quiz on a small screen (Quizmage 0.58.4, `http://127.0.0.1:4190/`)

All screenshots and scripts are in `audit-1211/B/`. Source paths below are under `miniapps/quiz/packages/miniapp/src/`. Nothing in the repo was touched.

## 1. Coverage

**Viewports and settings**
- Viewports: 360×740 (main), 320×568, 390×844, 740×360. Touch and mobile emulation, tapping, Chromium only.
- Languages: English in full; Bulgarian and German at 360 and 320 for the library, quiz page, file panel, round list, editor and AI sheet.
- Themes: light and dark at 360. The dark editor and file panel were checked by eye.

**Flows walked**
- Home → Quizzes → New quiz, then hand-made content: renamed with emoji, Cyrillic and ß/Ü.
- All four question kinds: Text, Picture (PNG upload), Audio (WAV, cut, M4A) and Video (MP4).
- All four answer types: open, multiple choice (add and remove options), true/false, number.
- All special round kinds: Golden pyramid, Safe, Make the quizmaster laugh, Free game. Plus tiebreak questions.
- Reorder by touch drag (CDP touch events) and by arrow key; Move menu; delete question with Undo; duplicate; delete quiz and round (confirm dialogs); inline rename; sample sheet.
- AI flow: Copy and open ChatGPT, Paste via clipboard, typed paste, refusal, broken JSON, cut-off JSON.
- Files: Save quiz file, Export to play (with and without unfinished questions), Open a quiz file (same file twice), Share (stubbed).
- A 45-question round with very long names and texts; reload and Back mid-edit.
- Keyboard emulated by shrinking the height to 380 px (and 190 px landscape) with a field focused; 200 % text and WCAG 1.4.12 text spacing.

**Script result**
- Forge `a11y-check.mjs` (own screens `screens2.json`: new-quiz editor and AI sheet): **25 checks, 1 FAIL, 2 WARN, 22 PASS**.
  - The FAIL is `/de/team-generator/`, a different scope: a table 6 px too wide at 320.
  - WARN 1: AI topic chips are 101×39 (below 44).
  - WARN 2: focus return after menu dialogs (shell, not mine).
  - Axe, focus ring, tab walk, Escape, reflow 320 with text spacing, reduced motion and inputs ≥16 px all PASS.
- An earlier run with 6 screens timed out at 560 s but reported one axe `target-size` ×3 on the Time stepper at 390 (see L-02).

**Not testable here**
- No real phone, iOS or VoiceOver/TalkBack.
- No real on-screen keyboard. I only resized the viewport, which models Android `resizes-content`, not iOS `visualViewport`.
- Web Share: I stubbed `navigator.canShare` and `navigator.share`. The stub received `Friday Night Quiz.quizzard` (2.7 kB) and the title. No toast follows a successful share. Without the stub, Chromium Linux hides the Share button.
- Downloaded file names with non-ASCII characters came out as `download` in this container. Every non-ASCII name did, so I treat it as an environment artefact. Please check on a phone (see section 4).
- 200 % text is emulated, not a device setting. I doubled every element's computed font-size and left the layout alone.
- The return from ChatGPT to the paste step.

## 2. Findings (most severe first)

**B-01 · Bug · High · "Save quiz file" and "Share" labels are cut on phones that can share**
- Where: quiz page → "Quiz file, printing and music" panel. 360×740, light and dark. Also 320, BG and DE.
- Steps: open any quiz, open the panel. A Share button appears only where `navigator.canShare({files})` is true. `dom/share-file.ts` documents that iPhone and iPad share any file. I stubbed it to true.
- Happens: the two equal 128 px buttons clip their labels.
  - EN: "Save q…".
  - BG: "Запаз…" and "Спод…". "Отпечатай отговори…" is also cut.
  - DE: "Quizdatei sp…". Measured label span 106 px in 68 px.
  - The buttons also have the same fill as the panel (`oklch(.932…)` in light, `oklch(.359…)` in dark), so they look like plain text.
- Expected: a readable verb and an obvious button.
- Rules: WCAG 1.4.4/1.4.10 (loss of content), Nielsen #6 (recognition), forge ui-patterns (buttons need a surface; equal-width groups must still read).
- Screenshots: `34a-filerow.png`, `35-filerow-dark.png`, `mx-360-bg-light-2b-filepanel.png`.
- Cause: `quizFileRow` in `screens/quiz-files.ts:98` puts two buttons in `.quiz-actions` (`styles/media.css:179-186`). Export avoids this with a short label (`quiz.exportShort`).
- Fix: stack the two buttons full width under about 400 px, or use short labels with the full text as `aria-label`. Give them a raised surface inside the panel.
- Sure: high on the truncation, 4 repeats. Medium that real iPhones show Share (stubbed here).

**B-02 · Bug · Medium · Landscape phone: Done, Add another and Preview are off-screen**
- Where: question editor, 740×360 (any width ≥700 px with a short height). English.
- Steps: open a question; scroll anywhere.
- Happens: the bar's top stays at y=388 (viewport 360) from scroll 200 to 1600. It only enters the screen near the page end (y=178 at scroll 2000, then under the header at the end).
- Cause: the bar is `position: static` at ≥700 px. It sits at the bottom of `.quiz-editor-side` (`styles/editor.css:39`), a sticky column 355 px tall with top 77, taller than the 283 px that is left.
- Expected: the primary action is reachable (HIG, forge responsive-layout §2/§7, WCAG 1.4.10 spirit). Autosave and Back still work, hence Medium.
- Fix: make the side column sticky only when `min-height` is about 520 px or more. Otherwise let the bar be `sticky; bottom` as on portrait (`editor.css:306`).
- Screenshots: `38a-land-scrolled.png`, `39a-land-bottom.png`. Positions per scroll in `s40.cjs`.
- Sure: high, 4 repeats.

**B-03 · Bug · Medium · "Picture size" is shown when cutting audio**
- Where: cut window after choosing a WAV for an Audio question. 360 and 320.
- Happens: "Picture size / 720p" and the "As it is / 1080p / 720p / 480p" list appear for a sound file.
- Cause: `media/cut/dialog.ts:110` sets `size.field.hidden = type !== "video"`, but `.quiz-cut-field` has `display: grid` (`styles/cut.css:182`), which beats the `hidden` attribute. DOM: hidden=true, display=grid.
- Fix: `[hidden] { display: none }` on that class, or toggle a class.
- Rules: Nielsen #8 (irrelevant options), ux-principles (only show what applies).
- Screenshots: `12c-audio-uploaded.png`, `14-cut-320.png`.
- Sure: high, 3 repeats.

**B-04 · UX problem · Medium · Import message blames size for a format problem**
- Steps: Audio question, then choose a 129 kB WAV.
- Happens: the red note says "This file (129.2 kB) is too big or in another format. A quiz takes up to 15 MB…". The file is far below the limit.
- Source: `i18n/en-edit.ts:108`.
- Expected: name the real cause ("WAV is not supported; Quizmage converts it here").
- Rules: Nielsen #9 (diagnose errors), ux-copy.
- Screenshot: `12c-audio-uploaded.png`.
- Fix: split the message by cause, using `file.size` against the limit and the MIME type.
- Sure: high.

**B-05 · UX problem · High (to confirm on a device) · 200 % text breaks the layout**
- Where: 360×740, emulated 200 % text, English. Quiz page, round page and editor.
- Happens on the quiz page:
  - page `scrollWidth` 993 vs 360;
  - the third stat tile is cut off;
  - "Preview" and "Export" show "Pre…" and "Ex…";
  - the header menu button is half off-screen.
- Happens on the round page: the round-name box clips the text "Round 1" at the bottom, and "Round settings" runs off the right edge.
- Happens in the editor: the segmented answer-type control runs past the screen edge.
- Also no Dynamic Type: a grep finds no `-apple-system-body` in `app/src` or the creator.
- Rules: WCAG 1.4.4 Resize Text (AA), accessibility §1 (Dynamic Type, 200 % text), HIG Larger Text.
- Screenshots: `ts-2-360-2quiz.png`, `ts-2-360-3round.png`, `ts-2-360-4b-editor.png`.
- Fix: stat tiles as `minmax(0,1fr)` with wrapping; no fixed height on name boxes; segmented control wraps to two rows; header collapses.
- Sure: medium. The effect is real in the emulation; a device test must confirm it.

**B-06 · UX problem · Medium · A round with many questions has no way to find one**
- Where: round page, 360 and 320, 45-question round (`big.cjs`).
- Happens:
  - Cards view is the default. It shows stage thumbnails of about 300 px each, with question text about 5 px high. 45 questions make the page 13,730 px tall, against 3,523 px in List view.
  - List rows show about 14 characters ("Question 1: Whic…", text column 151 px).
  - For unfinished rows the text column shrinks to 31–76 px at 320, in BG and in DE.
  - There is no search or jump-to-number. Search exists only for the quiz library (`screens/library.ts:198`).
- Rules: Nielsen #6, #7; forge ui-patterns (lists).
- Screenshots: `36c-cards-shown.png`, `36d-list.png`, `mx-320-en-light-3b-roundlist.png`.
- Fix: default to List on phones, allow two-line rows, add a "Go to question…" or filter field once there are more than about 12 questions.
- Sure: high.

**B-07 · UX problem · Medium · Question text is blurred and the only reveal is an unlabelled eye icon**
- Where: round page, Cards and List, every fresh visit.
- Happens: right after typing, the author sees blurred text. The eye at 44×44 has no caption. State is held per session (`screens/round.ts:108-115`, `styles/round.css:342`; Moni decision 2026-11-26).
- Rules: Nielsen #1 (visibility of status), #6.
- Screenshots: `19a-list.png` (blurred), `20a-cards-shown.png`.
- Fix: keep the privacy default, but add a line such as "Questions are hidden — tap the eye to show", or remember the choice per quiz.
- Sure: high that it misleads a first-time user; the default itself is Moni's choice.

**B-08 · UX problem · Low-Medium · The answer type sticks to the round and carries into later questions**
- Steps: make a Number question, tap Add another, type "What is in the picture?".
- Happens: the new question arrives as Number. The only explanation is a small line "New questions in this round start like this." (`11b-picture-kind`, `09c-tf.png`).
- Rules: Nielsen #5 (error prevention), #3.
- Fix: say it in the control's label, or reset to Open answer on Add another.
- Sure: high.

**B-09 · UX problem · Low-Medium · "Who plays" appears twice in the AI sheet**
- Where: "Make a quiz with AI", More options. Same label, different vocabularies.
- Happens: a segmented control (Kids, Family, Friends, Quiz fans) and a select (Friends, Colleagues, Family with children, Children 8–12, Teenagers, Quiz fans). They are linked: Kids selects "Children…".
- Rules: Nielsen #4, #8.
- Screenshots: `24b-more-options.png`, `24a-ai-bottom.png`.
- Sure: high.

**B-10 · Bug · Low · At 320 px several labels are ellipsised**
- "Add another" becomes "Add anot…" in the editor bar (`mx2` and `s43`, EN). The comment at `styles/editor.css:306` says the words stay whole.
- "Preview" becomes "Previ…" in the quiz header, and "Vorschau" is clipped in DE.
- Under WCAG 1.4.12 text spacing at 360: "Add anoth…", and the "Quiz file, printing and music" summary is cut with its chevron lost.
- Screenshots: `mx-320-en-light-4editor.png`, `mx-320-en-light-2quiz.png`, `tz-spacing-360-2quiz.png`.
- Rules: WCAG 1.4.10, 1.4.12.
- Sure: high.

**B-11 · UX problem · Low · Import feedback is vague**
- Pasting a quiz with a very long name shows "11 details were adjusted to fit Quizmage's limits." It does not say which. The name was cut mid-word ("…title beh").
- The broken-JSON message says "not valid code", which is jargon for a quizmaster.
- The other paste errors (refusal, cut off, empty) are clear and actionable.
- Screenshots: `36a-big-quiz.png`, `25-broken.png`.
- Rule: Nielsen #9.

**Polish (kept short)**
- **L-01**: The first-visit "Ready to work offline ✓" toast covers the screen title or the first editor label for about 4 s (`01-home-360.png`, `08-Multiplechoice-b.png`).
- **L-02**: Targets under 44. AI topic chips are 101×39, and the "1 not finished" button is 94×24 (it passes the 24 px AA floor). In the earlier partial run, axe flagged `target-size` ×3 on the Time stepper at 390×844 because the floating bar covers it at scroll 0. Nothing is hidden after scrolling.
- **L-03**: New quiz autofocuses the question and the AI sheet autofocuses Topic, so the keyboard opens at once. This is deliberate (Moni 2026-12-05) but differs from the forge "phones: no automatic focus" rule.
- **L-04**: In landscape the Add-a-round sheet shows two of five kinds, with no hint that it scrolls (`56a-addround-land.png`).
- **L-05**: The Pyramid, Safe, Laugh and Free game editors have a bar with only Preview and Done (`18b-pyramid-q1-scrolled.png`). Done sits left with empty space beside it.

## 3. Five changes that would help most
1. Fix the file row for phones: stack or shorten Save and Share, and give the buttons a surface (B-01).
2. Make the editor's primary bar reachable on short and landscape viewports (B-02).
3. Make long rounds usable: List by default on phones, longer row text, search or jump-to-number, and a visible cue for blurred questions (B-06, B-07).
4. Run a 200 % text pass: stat tiles, header, name boxes and segmented controls (B-05, B-10).
5. Tidy the import path: the cause in the audio message, no Picture size for audio, a specific "adjusted" list, and the sticky answer-type hint (B-03, B-04, B-08, B-11).

## 4. What is good and should stay
- Home → Quizzes → New quiz is obvious, and the mascot tips are short.
- Editing is saved at once. Work survived a reload 150 ms after typing, and reopening the same file says "already in your quizzes".
- At 380 px height, fields stay between header and bar, and inputs are ≥16 px (the script PASSes this).
- The AI flow works end to end: copy opens ChatGPT with the prompt, paste lands in the quiz, and errors are readable and tell you what to do.
- Touch drag and arrow keys both reorder questions. The Move menu offers up, down, top, bottom and to-round.
- Undo toast lasts about 5 s with a 62×44 button; delete quiz and round ask first; Cancel has focus.
- Cut-window handles are keyboard sliders with 44×72 touch areas.
- Dark theme looks consistent.

**Device checks for Moni**
- Real iPhone and Android.
  - Is Share shown and do the labels read (B-01)?
  - Is the file name correct when saved with a Cyrillic or emoji name?
  - Do the Paste prompt and the return from ChatGPT work?
- Landscape editing with the real keyboard open (B-02).
- 200 % text on a phone: iOS Larger Text and Android Font size (B-05).
- VoiceOver and TalkBack: the blurred questions, the drag handle, the multiple-choice "Correct" check circles, and the toast after Delete.