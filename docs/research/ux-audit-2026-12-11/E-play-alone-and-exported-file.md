> Reviewer report E of the UX audit of Quizmage 0.58.4 (2026-12-11), as delivered. Summary and priorities:
> `docs/research/UX-AUDIT-2026-12-11.md`. Screenshot names refer to the session scratchpad folder `audit-1211/E/`
> (not in the repo); the eleven key pictures are in `shots/`.

# Audit E: playing a quiz alone, and the exported one-file quiz (Quizmage 0.58.4)

Nothing was edited, committed or pushed. All files are in `audit-1211/E/`.

## 1. Coverage

**What I played**
- My own quiz "Solo audit": choice (one right, several right), true/false, picture (open), audio (open), video (choice), number with its own 3 points, a 5 s question left to time out, Golden pyramid, Safe, Free game and a 2-question tiebreak.
- The "Around the world" sample, both languages' samples (BG "Около света", DE "Quer durch Deutschland") up to the first score screen, and a Laugh round alone.
- Heroes on with one team, Menu jumps, Back, leave and resume, reload mid-typing and mid-marking, a game where every question times out, a half-typed answer at timeout, and the audience window.

**Viewports and themes**
- 1920×1080 and 1280×720 desktop; 360×740, 320×568 and 740×360 phone with `hasTouch` and `isMobile`.
- Light on all five, dark on 1280 and 360, EN full, BG and DE partial.
- Per screen I measured text-box overlap, clipping, anything off-screen, rendered font size (computed size × canvas scale), target sizes, sideways scroll, console errors and failed requests.
- Axe (wcag2a/aa/21/22aa) ran on 14 distinct screens: 1280 light and dark, 320 light, plus the sample score screens.
- Console errors and failed requests: none in any run.

**Score check (hand-computed against the app)**
- Round 1 expected 7: q1 1, q2 1, q3 wrong 0, q4 proposed right 1, q5 marked right by me 1, q6 wrong 0, q7 3, q8 timed out 0. Shown 6 before my mark and 7 after. ✓
- Safe with digits 1,2,3,4,9 expected 4, shown 4. Safe with all five right expected 5+3 = 8, shown 8. ✓
- Free game, 2 points entered by hand. ✓
- Golden pyramid, left at 0 by me: no block, no warning. ✓ (spec S9)
- Whole game expected 13, final "13 of 31 points" (31 = 10+10+8+3). ✓
- A separate Typed+Safe quiz ended "10 of 10". ✓
- A game with every question timed out ended "0 of 3". ✓
- Half-typed "Par" was kept at timeout and shown on the score screen. ✓

**Exported file**
- Built with Export to play from my picture, audio and video quiz. The file is 826,896 bytes (807.5 kB; 95.6 kB of that is media). I did not export a sample.
- Opened from `file://` in fresh offline contexts at 1920, 1280, 360, 320 and 740×360.
- Request log: 0 requests other than `file:`/`data:`/`blob:`, 0 console errors.
- Plays alone and with four teams (painted options, stepper on the score screen). A reload mid-question restored the view and the typed "95" at all five sizes. localStorage key is `quizzard-play:audit-solo`.
- Picture and video load from `blob:` URLs. The audio clip plays.
- Language follows `quiz.language` (`standalone.ts:62`); I saw no language switch and did not open its Menu.
- Logo links: two `&lt;a href="https://quizmage.com/" target="_blank" rel="noopener"&gt;`.

**Not tested, and why**
- Soft keyboard over the answer field, native touch scrolling and VoiceOver or TalkBack: headless cannot do these (see section 3).
- MP4/H.264: the headless Chromium has no codec, so I used webm and mp3.
- BG and DE beyond the first score screen; 1920 dark; 740×360 dark.
- Whether answers survive after adding a team mid-round (see E-12).
- Re-opening a finished game.

## 2. Findings, most severe first

**E-01 · Bug · Medium** · Every screen with the control bar, 320×568, EN/BG/DE, light and dark
- Steps: open any quiz at 320 px wide, or `lang.mjs p320 …` for the BG and DE samples.
- Happens: the primary button reads "St…" (Start), "N…" (Next), "Нап…" or "We…", and "Play the clip" wraps to three lines with a tiny icon. At 360 px it is fine.
- Measured: the label span has `scrollWidth` 34 against `clientWidth` 29 with `text-overflow: ellipsis`; the button is 88×44 px.
- Expected: the one primary action stays readable.
- Breaks: WCAG 1.4.10 Reflow (320 px reference width), Nielsen #1 and #6.
- Evidence: `audit-1211/E/sheets/p320-bar.png`, `audit-1211/E/p320-light-56-final.png`
- Cause: `styles/chrome.css:75-78` (`.qp-bar-words` overflow hidden with ellipsis) together with `:110-114`.
- Fix: below about 340 px hide the primary's icon, or drop the Timer slot into the menu, or let the label overflow visibly.
- Sure: 100 %, reproduced in 3 languages.

**E-02 · Bug · Medium** · Solo score screen, 1280×720, light and dark
- Steps: play "Around the world" alone, press Next 40 times (or reach round 1's score screen); axe the page.
- Happens: axe reports `scrollable-region-focusable` (serious, WCAG 2.1.1) on `.qp-solo-rows`. This list is the scroll container. It has no `tabindex`, role or label.
- Also: the last row sits half under the "This round / Total" strip with no cue; row 5 was 47 px hidden of 595 px. This happens in any round of 5 or more rows with no mark buttons (so no focusable child).
- Reproduced 3 times (the "Around the world" sample twice, "Pop culture" once). 360 px was clean.
- Evidence: `audit-1211/E/explore/x1-d1280-12-score.png`
- Cause: `views/solo-score.ts:142`.
- Fix: add `tabindex="0" role="region" aria-label` to the list, and add padding or a fade so the last row clears the strip.
- Sure: 100 %.

**E-03 · Bug · Medium** · "Free game" round alone, all viewports, EN
- Steps: play a quiz with settings `teams:1` that has a `task` round; rules, then Next.
- Happens: the rules say "The quizmaster gives the points". On a solo score screen the person has only a stepper under "Scores" and nothing tells them to score themselves.
- Expected: SOLO-SPEC S9, "Laugh … gets a one-team wording". The Laugh round does read "Give yourself the points" (`en-solo.ts:35`), but `en.ts:112` `freeHost` was never adapted.
- Also: the Laugh rules still say "One of the team tells it to everyone", and the prompt "Draw the quizmaster" implies a quizmaster who is not there.
- Breaks: Nielsen #2 (match with the real world), #10. Wording is likely the same in BG and DE (not checked).
- Evidence: `audit-1211/E/sheets/task-p360.png`
- Fix: add solo variants of `freeHost` and the Laugh "the team tells it" line in `en-solo.ts`, bg and de.
- Sure: 100 %.

**E-04 · UX problem · Medium** · Golden pyramid alone, all viewports
- Steps: reach the pyramid round alone.
- Happens: the slide says "WRITE 2 ANSWERS" but there is no field. The score screen shows the right answers and a plain stepper, "Scores / THIS ROUND / TOTAL / Team 1". Nothing says "write on paper, then give yourself points". I pressed Next with 0 entered: no block and no warning. This follows S9 but is not self-explanatory.
- Breaks: Nielsen #6 and #10; forge ux-principles (the next step must be obvious).
- Evidence: `audit-1211/E/d1280-light-31-pyramid.png`, `audit-1211/E/d1280-light-37-score.png`
- Fix: one solo line under the slide ("Write your answers on paper"), and a score-screen line "Check your answers above, then give yourself points".
- Sure: 90 %.

**E-05 · UX problem · Medium** · Final screen alone, all viewports
- Steps: finish any solo game.
- Happens: the primary "Next" button stays on screen but faded (dead). There is no Play again, Another quiz or Share result; "Start the game again" is only in Menu. The only visible ways out are the X and the tiny logo link.
- Breaks: Nielsen #3 and #7; forge app-shell rule 6 ("Share/Copy everywhere a result appears"); a podium "1" for one player carries no meaning.
- Evidence: `audit-1211/E/sheets/final-all.png`
- Fix: on solo, replace the dead Next with "Play again" (primary) plus "Share result" and "Back to quizzes".
- Sure: 100 %.

**E-06 · UX problem · Medium** · From a first visit, all viewports
- Steps: Home, Quizzes, "Play a sample quiz", Play.
- Happens: nothing before the teams screen says you can play by yourself.
  - Home "How it works → Play" says "Show it on a TV or projector…".
  - The sample dialog, the quiz screen and the export note ("Open the file on the computer that runs the screen") say nothing about it.
  - The only mention is the Help FAQ "Can I play alone?" (`miniapp/src/help.ts:75`).
  - A phone user meets "Play alone" only after the default four teams and "Press Space or “Next” to begin".
- Breaks: Nielsen #6 and #10; S1 ("not a way anyone finds").
- Fix: a "Play alone" secondary button on the quiz screen next to Play. This would also start with one team. At least add a line to Home's "Play" step and to the export note.
- Sure: 100 %.

**E-07 · Bug · Medium** · Resume after reload, phone and landscape
- Steps: play alone, answer q1, reload.
- Happens: the "Continuing your last game / Start again" strip covers the question counter, timer ring and "1 point" at 360 and 320. At 740×360 it covers "Round 1/4 · Mixed" and the counter. It stays about 5 s (`UNDO_MS`). `place()` in `ui/undo.ts:29-43` only avoids controls, not text. On resume the timer is also paused.
- Breaks: Moni's "no text over text" rule; Nielsen #8.
- Evidence: `audit-1211/E/ts-resume-p360.png`
- Fix: put the strip in the control-bar zone, or lower the slide's top by the strip's height.
- Sure: 100 %, reproduced at 3 sizes.

**E-08 · UX problem · Low/Medium** · Solo score screen, all viewports
- Steps: type "colour bars" for a picture question whose answer is "Colour bars", then open the score screen.
- Happens: the app's proposed mark (the ✓ button filled green, in dark filled yellow) looks identical to a mark the person made. It is counted, and "Next" is not gated, so the person may never realise they were asked to confirm. The score screen itself has no sentence explaining self-marking. Only the teams-screen bubble (S7) and the gate bubble do. The unmarked row's "MARK IT" can sit under the strip until scrolled to.
- Breaks: Nielsen #1, #6, #10.
- Evidence: `audit-1211/E/d1280-light-26-score.png`
- Fix: show a proposal as an outlined ✓ with "Suggested", and keep a one-line instruction under the title.
- Sure: 90 %.

**E-09 · Polish · Low** · Solo score screen
- The "BREAK 5/10/15 min" pills (host features) take about 50 px on the phone header and come first in tab order, before the answer rows. Forge app-shell rule 9 says to show only what applies.
- Fix: hide them when there is one team.

**E-10 · Polish · Low** · Real rendered font sizes (computed size × canvas scale)
- 360 px wide: teams and title hints 11.4 px, "Answer" label 12 px.
- 320 px wide: hints 10.1 px, option letters 11.6 px, "Round 1/4" 11.7 px.
- 740×360: kicker 10 px, "8 questions" 10.7 px, "Answer" label 10.1 px.
- The title hint "Press Space or “Next” to begin" is keyboard-centric on a touch phone.
- No WCAG minimum applies; HIG suggests 11 pt or more.
- Evidence: `audit-1211/E/sheets/title.png`

**E-11 · UX problem · Low** · Menu jumps
- Steps: solo, answer 3 questions, Menu, "Final result".
- Happens: the final shows "3 of 31 points" for a round not yet scored. This contradicts the e2e rule that points stay hidden until the round's score screen. Menu also lists "Tie", which lands on the same final.
- Fix: hide Tie when there is one team, and make the final's total count only completed rounds.
- Sure: 90 %.

**E-12 · UX problem · Low** · Adding a team mid-round
- Steps: solo, answer 3 questions, Menu, "Teams", "Add team", Next.
- Happens: it becomes a group game with painted options and no warning. I did not verify whether the answers from that round are kept. S1 says only "the points so far stay".
- Fix: confirm when answers exist in the current round.

**E-13 · Polish · Low** · Answer slides alone
- The right answer fades in about 1 s after the question (`styles/clock.css:151-160`, Moni's 2026-11-26 decision for a room), while "Your answer" shows at once.
- Solo review of N answers costs about 1.5 s each, and a screenshot taken sooner shows a blank where the answer belongs.
- Not a defect by design. Fix: skip the delay when playing alone.

**E-14 · Polish · Low** · Copy and layout
- Sample dialog: "Playing saves nothing" is wrong. The game is saved (localStorage `quizzard-quiz:v1:game.sample-en-world`) and a reload shows "Continuing your last game".
- A Back-locked question has no "your answer is final" text; the other option is just dimmed.
- Video question on a phone: the options shrink to a narrow centred column of about 106 px (`audit-1211/E/p360-light-13-q6-picked.png`). The text still fits.
- Solo leaderboard: one full bar plus "+7 / 7" and no maximum, so "Leaderboard" says nothing.
- Hero final at 360 px: a confetti piece lies over the "FINAL RESULT" heading.
- A hand-written pyramid with no per-question points has a maximum of 4, not 10 (`rounds/pyramid.ts` has no `maxPoints`; my first fixture had this). Unsure whether it can happen.

**Checked and good, one line each**
- S7 bubble on the teams screen, EN/BG/DE. "Play alone" is 44 px or more. The 22 px Heroes box sits inside an 87×44 label, so it is fine.
- Option and mark targets are 44 px or more on every phone screen I measured.
- Answer final on timeout or move on, and Back shows the pick locked. A reload keeps typed text, picks and marks, including mid-marking on the score screen.
- S6 gate bubble with first-unmarked focus; Safe automatic (with bonus); no tiebreak or Tie screen alone; the audience window shows painted options and takes no taps (S12). With one team, heroes work.
- Second quiz while another is saved: separate game per quiz id.
- Axe: 14 screens, 0 violations except E-02. No sideways scroll anywhere.

## 3. Device checks for Moni (real phone)

- Soft keyboard over the answer field: does the field stay visible above the keyboard, and does Enter close it?
- Touch scroll of the score list: row 5 hidden under the strip is the first-view case at 1280×720 and on small phones.
- VoiceOver and TalkBack:
  - the option buttons announce pressed state and "your pick";
  - the mark buttons are named "Mark as right/wrong" with no row context;
  - the gate bubble is announced when Next is refused.
- Whether the iPhone zooms when focusing the field (16 px or more is the rule).
- The 320 px bar (E-01) on an iPhone SE.

## 4. Five changes that would help this scope most

1. Fix the 320 px primary label (E-01).
2. Add a solo-aware end screen (E-05) and an up-front "Play alone" (E-06).
3. Solo wording for the Free game, Laugh "the team" lines and the Golden pyramid (E-03, E-04).
4. Make the score list keyboard-reachable and visibly scrollable (E-02), and show proposed marks differently from confirmed ones (E-08).
5. Move the resume strip off the header (E-07).

**Keep as is**
- The scoring maths.
- Typed text and marks persisting through reloads.
- The exported file: self-contained, zero requests, resumes exactly.
- The S7 and gate bubbles.
- The 44 px targets.

**Screenshot folder:** `audit-1211/E/`
- Per-viewport full-game runs: `d1280-light-*`, `d1920-light-*`, `p360-light-*`, `p320-light-*`, `l740-light-*`, `d1280-dark-*`, `p360-dark-*` (`NN-label.png`).
- Contact sheets in `E/sheets/`; exploration shots in `E/explore/`.
- Exported file: `E/solo-audit-export.html`, with its screenshots `E/ex-*` and `E/exT-*`.
- Answer-slide shots in the full-game runs were taken within 1 s of Next, so the right answer was still fading in (E-13).