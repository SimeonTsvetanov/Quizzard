> Reviewer report D of the UX audit of Quizmage 0.58.4 (2026-12-11), as delivered. Summary and priorities:
> `docs/research/UX-AUDIT-2026-12-11.md`. Screenshot names refer to the session scratchpad folder `audit-1211/D/`
> (not in the repo); the eleven key pictures are in `shots/`.

# Audit D: playing a quiz on a phone or tablet (Quizmage 0.58.4)

## 1. Coverage

**Games played, start to finish, by touch** (`hasTouch` and `isMobile`, taps only):
- **Game 1:** the sample "Around the world", 4 teams, with heroes switched on.
  - Steps reached: title, teams (names typed, heroes on), rules, 15 questions with timers, answers list, answer slides, score entry (+/− and typed), leaderboard ×3, the Safe round, the tiebreak shootout (3 questions), tie screen, final podium.
  - I rotated to 740×360 and back in the middle of round 1. It resumed on the same question.
  - Walked at 360×740, 320×568, 740×360, 844×390, 768×1024 and 1024×768 in English and light theme. Also 360×740 and 320×568 in Bulgarian and German, dark theme.
- **Game 2:** a stress quiz of my own, seeded straight into the library (not pasted through "Make a quiz with AI").
  - It has prompts of 300–500 characters, 8 long options, German compounds and 36- to 79-letter words, emoji, a long URL, a picture, a tall picture, mp3 and webm clips, a pyramid, a Safe and a tiebreak.
  - It was played with 12 teams that have 40-character names and emoji. Played at 360×740 (heroes off and on), 320×568 and 740×360. It was not run in dark theme.
- **Behaviour probes:**
  - Reload mid-question and mid-score-entry, the X button, system Back and Forward, double-tapping Start, break chips, typing odd values into score fields, the menu, and the audience window at 740×360.
  - Shootout entry with 3, 4 and 6 teams at three viewports.
  - Leaderboard with 8 and 12 teams.
  - A keyboard emulated by shrinking the viewport to 360×380.
- **Not verified:**
  - Real touch, a real on-screen keyboard (on iOS the visual viewport shrinks differently from Playwright's resize), and iOS Safari or WebKit.
  - Sound, haptics and screen-reader behaviour.
  - Wake lock: code read only (`player/src/ui/wake.ts:15`, called from `player.ts:247`; re-requested on `visibilitychange`). It looks right.
  - H.264 video, because Chromium headless has no proprietary codecs (the webm clip was used).
  - The pyramid on the "Pop culture" sample. It was seen only in the stress quiz.
  - Heroes-off 12-team shootout and the tiebreak in dark theme.
- **Measuring:** text sizes are measured as true rendered pixels, calibrated against the bar's 15 px label (it measures 15.3). The stage is a fixed-width canvas scaled down on phones, so computed font sizes are misleading. The measuring script flagged some false overlaps (Safe dial digits, visually hidden text), which I discarded.

## 2. Findings

Screenshots are in `audit-1211/D/`.

**D-01 · Bug · High · primary button label is cut at 320 px**
- **Where:** every stage screen at 320×568, in English, Bulgarian and German. 360 and wider are fine.
- **What:** the main button reads "N…" (English), "Нап…" (Bulgarian), "Weit…" (German), and "Start" is cut too. The button is 88 px wide and the label has `overflow:hidden; text-overflow:ellipsis` (`.qp-bar-words`: scrollWidth 34–56 against clientWidth 29–35). The accessible name (`aria-label`) is intact.
- **Fix:** shrink the label or drop the icon below about 340 px, or give the primary button more width by hiding one secondary bar button.
- **Rule:** WCAG 1.4.10 (no loss at 320 CSS px), Nielsen #1 and #6 (visible, recognisable action).
- **Screenshot:** `g1-en-l-320-04-slide-view.png`. **Confidence:** high, reproduced in 3 languages.

**D-02 · Bug · High · 12-team leaderboard at 320×568 draws rows over the heading**
- **What:** the first row ("1 Bears") sits on top of the word "Leaderboard". The heading spans y 40–63 while the rows start at y 38. With a long round name the kicker takes 3 lines and the overlap gets worse. The last row ("Wasps") ends at y 520, under the bar that starts at 508, together with the QUIZMAGE watermark. There is no scroller. 8 teams fit; 12 teams at 360×740 fit.
- **Related, same viewport:** the final standings' "rest" list collides with "Thank you for playing!" and the logo (`st-320x568-nh-final-late.png`).
- **Fix:** let the board and final rest-list scroll inside the stage, or reduce the row height by team count, so the heading and footer never overlap rows.
- **Rule:** the owner's "no text over text"; WCAG 1.4.10.
- **Screenshots:** `t19-320x568-12-s.png`, `t19-320x568-12-l.png`. **Confidence:** high, reproduced with short and long names.

**D-03 · Bug · High · score entry hides the 4th team at 320×568 with heroes on**
- **What:** with heroes on, the rows switch to two lines (name above, stepper below). Row 4 (y 339–415) is half under the "Points in this round" card (starts at y 409) and its fade. `.qp-score-rows` does not scroll (scrollHeight equals clientHeight). The "+" is still tappable at y 388 but is visually cut. With 5 or more teams at 320 px the rows run on beyond the screen.
- **Fix:** make the rows container scroll, or collapse the guide card into a one-line chip while entering points.
- **Rule:** the owner's "nothing hidden"; Nielsen #1.
- **Screenshots:** `t9-en-320x568-h.png` and `g1-en-l-320-points-filled-1.png`. **Confidence:** high, seen twice.

**D-04 · Bug · Medium · "Play alone" covered by the hint text**
- **Where:** the Teams screen at 320×568, in all 3 languages (overlap 6–9 px; the hint covers the bottom of "Play alone"). Also 740×360 with 12 teams: "Play alone" is half cut by the bar and watermark.
- **Fix:** put the hint inside the scrolling list, or hide it when it does not fit.
- **Screenshots:** `g1-en-l-320-01-teams-view.png`, `st-740x360-nh-teams-named.png`. **Confidence:** high.

**D-05 · Bug · Medium · first-visit toasts overlap**
- **What:** on a fresh profile, about 2–4 s after Play, "Ready to work offline ✓" (y 60–101) sits over the second line of the stage tip "“Next” goes on, ‹ goes back. “Menu” has every screen." (y 16–84). It also covers the "Heroes" switch label on Teams for a few seconds. Reproduced in 3 of 3 fresh runs at 360×740 and in the BG and DE runs. The tip itself stays until dismissed and covers the top 84 px of the title.
- **Fix:** stack the two toasts, or hold the offline toast back while the stage is open.
- **Rule:** the owner's "no text over text"; WCAG 4.1.3 (still announced, so a visual defect only).
- **Screenshot:** `g1-en-l-360-00-title.png`.

**D-06 · UX problem · Medium · shootout entry hides teams with no scroll cue**
- **What:** with a 300-character tiebreak prompt and 6 level teams at 360×740, only 2 team cards show. The other 4 are inside `.qp-shoot-rows`, a scroller that is 427 px tall against 1342 px of content. The sentence "Type each team's number…" sits right under card 2 and makes the list look complete.
- **What is fine:** realistic cases pass. 4 teams with a prompt up to 160 characters fits at 360×740 and at 320×568; 3 teams fits at 740×360.
- **Fix:** add a fade or "+4 more" cue, or shrink the prompt first.
- **Rule:** Nielsen #1, #6.
- **Screenshot:** `st-360x740-nh-56-shootout-answer.png`. **Confidence:** high.

**D-07 · UX problem · Medium · score entry with 12 teams**
- **Stacked rows:** at 360×740 a single long name makes every row two lines (`stackNames` in `views/score.ts`: `data-stacked` is set when any name is cut). That means about 4 screens of scrolling at 320 px for 12 teams.
- **Landscape crowding:** at 740×360 the stepper circles touch the names and totals, and the column headers run together ("THIS ROUNDTOTAL").
- **Keyboard (emulated):** with the viewport at 380 px, a focused field of team 8 is at y 456–501, outside the viewport. The stage has no scroll-into-view or `visualViewport` code (only the app shell has `keyboard-inset.ts`). Whether Chrome on Android scrolls it by itself needs a real device.
- **Fix:** stack only the rows whose names do not fit; ensure a focused field scrolls above the keyboard.
- **Rule:** WCAG 2.4.11 (focus not obscured); responsive-layout §5 "field stays between header and keyboard".
- **Screenshots:** `st-740x360-nh-points-1.png`, `t20-kbd-score-380.png`.

**D-08 · UX problem · Medium · text below 12 px on phone portrait (360×740, 320×568 about 11 % smaller)**
- Final podium points 7.7 px and winner names 8.8 px (6.8 and 7.8 at 320). The winners of the whole game are read at that size.
- Leaderboard "+2" bubbles 7.4 px, points-guide labels 9.0 and titles 9.6 px, shootout captions 9.9 px, the "Press Space or Next" hint 11.5 px.
- Stress case: 8 long options and a long prompt shrink to 8.1 px (about 7 at 320 by scaling).
- 740×360: the "Answer" mark is 6.9 px, "/3" 6.6 px and the guide labels 6.8 px.
- The stage's own floor is `--qp-read`, about 13 real px, but these elements go below it.
- **Fix:** raise the minimums, or show the podium names and points in the list below at readable size.
- **Rule:** WCAG 1.4.4 and HIG (11 pt minimum text), Nielsen #6.
- **Screenshot:** `g1-en-l-360-final-late.png`.

**D-09 · UX problem · Medium · stage menu on a phone**
- Settings are far from the top:
  - The "Go to" jump list takes the first screen: 14 screens per round, repeated per round.
  - "Questions run by themselves", sound and heroes start at about y 767.
  - Language at about 1617.
  - A KEYS block of keyboard shortcuts, which a phone cannot use, follows.
  - "Start the game again" is at about 2124 px, after more than three screens of scrolling.
- The toggles are 22×22 px checkboxes (the label row size was not measured).
- The menu has no "Leave game". That is the bar's X.
- **Fix:** put the toggles and language first, collapse the jump list, hide KEYS on touch.
- **Rule:** Nielsen #7 (efficiency), #6.
- **Screenshot:** `t11-menu.png`.

**D-10 · UX problem · Medium · one wrong tap loses position or the game, with no confirm**
- **X (leave):** leaves the stage at once. A library quiz resumes with "Continuing your last game · Start again". A sample does not: re-opening it starts from the title and deletes the saved game, silently.
- **System Back:** mid-game it leaves the stage without confirmation. Forward restores the game.
- **Double-tap on Start:** two quick taps skipped the Teams screen (Start → Rules).
- **Menu jump:** "Final result" and the other jump targets act at once, with no undo.
- **Break chips:** they start a break on one tap, next to the 10 and 15 min chips. This one is fine because "End the break" and Next both end it.
- **Fix:** confirm or offer Undo for X and Back when a game is in progress, make samples resumable, ignore a second tap within about 300 ms.
- **Rule:** Nielsen #3 (user control), #5 (error prevention).
- **Evidence:** `t13-*.png`, `t14-reopened.png`, `t22-break.png`. **Confidence:** high.

**D-11 · UX problem · Low/Medium · keyboards and score values**
- **Team names:** `enterkeyhint="done"` plus blur on Enter closes the keyboard after every name. Typing 4 names is tap, type, Done, tap, and so on (about 3.8 s scripted).
- **Score stepper:** it has `inputmode="decimal"` and no `enterkeyhint`. The iOS decimal pad has no Return key, so it is dismissed only by tapping elsewhere (verify on an iPhone).
- **Clamping and rounding:**
  - "-3" becomes 0 on blur, silently.
  - "99999" is accepted and saved as 999 although the round says "Up to 5 points".
  - Backspacing the field and leaving restores the old value instead of 0.
  - "1e2" becomes 100, and a decimal such as 2.5 is accepted.
- **Fix:** `enterkeyhint="next"` that moves to the next team; warn above the round maximum; treat empty as 0.

**D-12 · UX problem · Low/Medium · small targets and cues**
- Hero picker buttons are 33×44 px. The Teams "Heroes" checkbox is 22×22 px.
- Tie screen: round +/− buttons 33–42 px and "Winner" 79×33 at 360 (40 px high in the 320 BG run). All meet the 24 px floor but are under the 44 px bar for the key decision.
- A greyed ▷ (the disabled timer button) shows on screens with no timer, and on the title next to "Start". It reads as a second "play".
- The title hint says "Press Space", which a phone does not have.
- **Rule:** WCAG 2.5.8 passes. HIG 44 pt and Nielsen #2 are not met.

**D-13 · UX problem · Medium · audience window on a phone**
- In landscape the bar offers "Audience window". One tap opens a new tab (`#/quiz?audience=1`). The host tab swaps the stage for small previews, with the timer, break and answer cards below the fold at 740×360.
- Nothing says it needs a second screen.
- Portrait phones do not show the button.
- **Fix:** hide it or add one line of explanation on small coarse-pointer screens. Needs a real device.
- **Screenshot:** `t21-host-after-audience.png`.

**D-14 · Polish**
- The final screen has Next disabled and no visible "play again" or "share"; the way out is the X and the menu.
- Long names on the leaderboard end in "…" with the full name only in `title` (no hover on touch).
- The pyramid's small "write n answers" labels are about 5–6 px by eye (the script measured 2.8 px) and "More answers than asked…" touches the watermark. Seen only in the stress quiz.

**Found good:**
- Reload mid-question resumes on the same question with the timer paused.
- Rotation mid-game keeps the state.
- Library quizzes resume after X, with a "Start again" strip.
- Wake lock is requested. Break has a clear exit.
- No sideways scroll, no console errors and no failed requests in any run.
- Bar targets are 44 px.
- Safe, shootout and tie flows work to their end.
- 4-team games fit at 360×740 on every screen. The stage fits at 768, 844 and 1024 (automated only, not inspected).

## 3. Stage screens × viewports (overlap / clipping, 4-team sample unless noted)

| Screen | 360×740 | 320×568 | 740×360 | 844×390 | 768×1024 / 1024×768 |
|---|---|---|---|---|---|
| Title | fail (D-05, first visit) | fail (D-01, D-05) | pass | pass | pass |
| Teams | pass | fail (D-01, D-04) | pass (12 teams: D-04) | pass | pass |
| Rules, questions, answers | pass | fail (D-01 label only) | pass (small text, D-08) | pass | pass |
| Score entry | pass | fail (D-03, D-01) | pass, 12 teams crowded (D-07) | pass | pass |
| Leaderboard | pass | fail at 12 teams (D-02) | pass | pass | pass |
| Safe | pass | fail (D-01 label only) | pass | pass | pass |
| Shootout entry | pass (long prompt, 6 teams: D-06) | pass | pass | pass | pass |
| Tie | pass (small buttons, D-12) | pass (small buttons, D-12) | pass | pass | pass |
| Final | pass (small text, D-08) | fail at 12 teams (D-02) | pass | pass | pass |

D-01 applies to every 320 px screen. "Pass" for the 768, 844 and 1024 columns means no measured overlaps and nothing outside the viewport; they were not inspected by eye. The pyramid and the 12-team stress games at 740×360 were inspected for a few screens only.

## 4. Top five improvements, and what to keep

1. Fix the 320 px basics: the "Next" label (D-01), and scrolling or compact rows so the leaderboard, final list and score entry never overlap or hide rows (D-02, D-03, D-04).
2. Make small phones readable. Raise the floor for podium and guide text, and show the winners' names large (D-08).
3. Guard the host against one wrong tap: confirm or undo on X and Back, make sample games resumable, ignore double taps (D-10).
4. Rework the phone menu: toggles and language first, jump list collapsed (D-09). Add a scroll cue wherever a list scrolls inside the stage (D-06).
5. Make score and name entry quicker (D-11): `enterkeyhint="next"`, a warning above the round maximum, empty means 0, and check the field stays above the keyboard on real phones.

**Keep unchanged:**
- The single primary button in the thumb zone with a fixed five-button bar on portrait phones.
- The "Start again" strip and resume for library quizzes.
- The portrait and landscape layouts at 360 and 740 wide.
- The break screen with "End the break".
- The shootout and tie flow.
- Everything resuming after a reload.

**Device checks for Moni, on a real phone:**
- The keyboard against the score and name fields (iPhone and Android).
- The iOS decimal pad (no Return key).
- Whether Android's system Back gesture mid-game feels safe.
- What the audience window does in landscape on a phone.
- Readability of the podium and board from table distance.
- A VoiceOver and TalkBack pass on the stage (focus order, "Next" announcements).