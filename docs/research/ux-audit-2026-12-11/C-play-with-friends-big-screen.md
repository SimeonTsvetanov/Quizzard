> Reviewer report C of the UX audit of Quizmage 0.58.4 (2026-12-11), as delivered. Summary and priorities:
> `docs/research/UX-AUDIT-2026-12-11.md`. Screenshot names refer to the session scratchpad folder `audit-1211/C/`
> (not in the repo); the eleven key pictures are in `shots/`.

# Quizmage 0.58.4: playing a quiz on a big screen (audit scope C)

Nothing was edited, committed or pushed. All paths are under `audit-1211/C/`, which I call `C/` below. For each screenshot I give the full name, so the path is `C/&lt;name&gt;`.

## 1. Coverage

**Games played**
- **Game 1:** the sample "Around the world", 4 teams, heroes on, all 59 steps from title to final podium, with teams 1 and 2 forced level so the tiebreak ran to the end.
  - Viewports and languages: EN light at 1920×1080, 1280×720 and 2560×1440; DE dark at 1920×1080; DE light at 1280×720 (heroes off); BG light at 1366×768 (heroes off).
  - Not run: 1024×768 (a 4:3 projector).
  - Result: no console errors, no failed requests, no off-viewport text. Overlap hits were all false positives (safe-dial digits, and the page footer showing behind the stage).
- **Game 2:** a stress quiz made through "Make a quiz with AI" paste. It has 12 teams with 40-character emoji names, 500-character questions, 300-character answers, 8 options, German compounds, a 40-letter word and a 600-character rules text.
  - Played at 1920×1080, EN light, heroes off, from title to the tiebreak tie screen. My script stopped there, so the stress podium and final were not captured, and I did not run the stress quiz at other viewports.
- **Audience window** (EN, 1920×1080): host and audience stepped through every view, with host panel and audience compared on the tiebreak and final.

**Also checked**
- Interruptions: reload mid-question, reload mid-score-entry, browser Back/Forward, Escape, exit, popup blocked, popup reloaded, popup closed and reopened.
- Timer end cue.
- Media questions (landscape, tall, panorama, audio, video, large).
- Score-input validation.
- Contrast, sampled from pixels at 1920×1080 in light and dark.

**Not tested**
- Real sound: time-up beep, question and break music.
- A real projector or TV: overscan, colour washout, the real cursor.
- Two physical screens.
- Real fullscreen on an external display.
- Keyboard focus-visible on the bar buttons.
- Break screen, black screen (B), menu dialog, scores dialog (S) and editing a score after the fact.
- "Second game while one is saved" through the library.
- The BG stage was not reviewed screen by screen, only measured.

## 2. Findings

**C-01 · Bug · High · Team names are cut with "…" on the stage when names are long (12 teams, 40 characters)**
- Where: leaderboard, score entry, tiebreak screens and tie screen, 1920×1080. Reproduced in 2 runs, also with heroes off.
- Steps: load the stress quiz with 12 teams, play to the first leaderboard, then to the tiebreak.
- Actual: names read "Donauda…", "Team wit…", "Les Fantas…". Names on one screen are also shrunk to different sizes, about 19–38 px.
- Expected: per your rule "nothing hidden", the full name should be readable, wrapped over two lines or in a wider column.
- Standard broken: Nielsen #1 and #6 (visibility, recognition rather than recall). Treated as an equivalent of WCAG 1.4.4 and 1.3.1 intent, not a literal SC failure.
- Screenshots: `C/g2-1920-en-light-nh-25-board.png`, `C/g2-1920-en-light-nh-23-score-answers-score-entry.png`, `C/g2-1920-en-light-nh-61-shootout.png`, `C/g2-1920-en-light-nh-63-shootout-answer.png`, `C/g2-1920-en-light-nh-71-tie-tie.png`.
- Code: `miniapps/quiz/packages/player/src/views/name-fit.ts` plus the board and score CSS. I did not pin line numbers.
- Fix: allow two-line names, raise the column width, shrink to a single size per screen. Alternatively, cap names at about 24 characters in the team editor and show a warning.
- Confidence: high that the cut happens. I did not find the exact character count where it starts with realistic 8-team names.

**C-02 · Bug · High · Reloading the host while the audience window is open freezes the audience window silently**
- Where: host plus audience popup. Reproduced twice.
- Steps: press the audience button, step to a question, reload the host tab (F5), then press Space on the host.
- Actual: the audience window stays on the old slide with no notice. The host is back in single-window mode, so Space never reaches the audience. Keys pressed in the popup no longer drive the host. Pressing "Open audience window" again re-links the same window.
- Expected: the host re-attaches on load, or the audience shows "Waiting for host" and the host sees the window is disconnected.
- Standard broken: Nielsen #1 (visibility of system status) and #9 (recover from errors). The audience sees the wrong screen in front of the whole room.
- Code: `windows.ts` and `audience.ts`. A "bye" on reload is evidently not sent or not handled. The audience sends "hello" every 500 ms but nothing uses it after a host reload.
- Confidence: high.

**C-03 · UX problem · Medium · "Skip to the tie screen" stays on the tiebreak question and answer screens after the tiebreak is decided**
- Where: tiebreak answer screen, EN and DE.
- Actual: the button shows next to "Night Owls win the tiebreak!". In German it reads "Weiter zum Gleichstand" under "Red Foxes gewinnt das Stechen!". The "No answer" pills also stay on revealed rows.
- Expected: hide or relabel the button once a winner exists.
- Standard broken: Nielsen #2 and #5.
- Screenshots: `C/gt-1920-en-light-h-57-shootout-answer-revealed.png`, `C/gt-1920-de-dark-h-57-shootout-answer-revealed.png`.
- Confidence: high.

**C-04 · Bug · Medium · 600-character round rules are cut with "…" on the stage**
- Where: rules screen, 1920×1080.
- Actual: the editor allows 600 characters, the stage shows about 480 and ends "…no shouti…". `.qp-rules-text` has scrollHeight 445 and clientHeight 296.
- Expected: fit the text or lower the limit to what fits.
- Standard broken: your "nothing hidden" rule; Nielsen #5.
- Screenshot: `C/g2-1920-en-light-nh-05-rules.png`.
- Code: limit in `core/src/limits.ts`, text box in the player rules view CSS.
- Confidence: high.

**C-05 · UX problem · Medium · The score screen's answer panel truncates answers**
- Where: score screen (answers), host and audience, 1920×1080.
- Actual: `.qp-recap-text` is clamped to 3 lines ("…join at…", "…in a…"), and the 8th item "Nothing" is cut at the panel bottom. The full answers were shown earlier, but the host scores from this panel.
- Expected: no clamp, or scroll for the host.
- Screenshot: `C/g2-1920-en-light-nh-23-score-answers-score-entry.png`.
- Confidence: high for the stress quiz; the sample quiz is fine.

**C-06 · UX problem · Medium · Score entry says "Up to 5 points" but accepts any value**
- Where: score stepper in the host panel.
- Input results: `7` stays 7; `999999999999` becomes 999; `0x10` becomes 16; `1e3` becomes 999; `2.3` is silently rounded to 2.5; `-3` becomes 0; an Arabic-Indic digit is accepted; "abc" and "Infinity" are ignored.
- Expected: warn or clamp to the stated maximum, and show the rounding.
- Standard broken: Nielsen #5 (error prevention) and #9.
- Code: `views/parts.ts` (stepper) and `core/src/round-points.ts` (`scoreCap` falls back to 999 for standard rounds, so "Up to N" is only a label).
- Screenshot: `C/s-score-input.png`.
- Confidence: high.

**C-07 · UX problem · Medium · Leaderboard caption contradicts the list**
- Actual: the caption says "The Brainiacs take 4th place · Red Foxes walk on…" while the list shows both teams at place 3. The caption lists 3 of 4 standings.
- Screenshot: `C/g1-1920-en-light-h-19-board.png`, taken mid-animation.
- Confidence: medium. I did not re-check after the animation ended.

**C-08 · Polish · Medium · Parts of the stage fail the 10-foot rule**
- Smallest texts, effective px and share of screen height:

| Text | 1920×1080 | 1280×720 |
|---|---|---|
| Hero nameplates on the leaderboard podium | 13.6 px (1.26 %) | 8.9 px (1.23 %) |
| "read as 1900" | 19.9 px (1.85 %) | 13.3 px |
| "/3" counter | 19 px (1.76 %) | 14.2 px (1.97 %) |
| "Each question" | 23.2 px (2.15 %) | |
| Captions | 23–25 px (2.2–2.3 %) | |
| 8-option text | about 26–28 px (about 2.5 %) | |
| 700-character explanation | about 19 px (about 1.8 %) | |
| Pyramid brick numbers | about 11 px | |

- For comparison, the 10-foot target is about 1/25–1/30 of the height, which is 3.3–4 %. Question prompts pass: 40–90 px, and about 44 px (about 4.1 %) at 500 characters.
- Bar labels are 15 px real (1.39 %), but the bar is host-only.
- Screenshots: `C/g1-1920-en-light-h-50-final.png`, `C/gt-1920-en-light-h-35-board.png`.
- Confidence: high.

**C-09 · Bug · Low–Medium · Contrast of medal rank numerals and the safe-code digit**
- Method: sampled from pixels with sharp.
- Board rank numerals "3" and "1" at 23 px effective: 3.05–3.63:1, in light and dark. Shootout "1": 4.11:1 in light and 3.74:1 in dark. These are borderline, because they pass only if counted as large or bold text.
- Safe-code digit "4" on the score/answers screen: 2.5:1 (light green on green, `qp-code-digit`, 45 px). This may be a highlight state captured mid-animation, so I rate it lower confidence.
- Standard broken: WCAG 1.4.3, and 1.4.11 for graphical objects.
- Confidence: medium.

**C-10 · Polish · Low · Default team names with heroes on include "Farty" and "Horny"**
- Shown on the TV and in standings. Source: `mascots.ts:46` and `mascots.ts:50`.
- Taste call for you, Moni.

**C-11 · Polish · Low · Long German compounds break mid-word with no hyphenation** (for example "kapitä/nsmütze")
- Not clipped, but ugly. `hyphens:auto` with `lang` set would improve it.

**C-12 · Polish · Low · The timer dial jumps position between questions**
- With a long points note the dial moves to a second row at x≈440 versus x≈1480. This is a layout shift and could confuse the room.

**C-13 · UX problem · Low · The final podium does not say who won the tiebreak**
- Night Owls and Red Foxes both show 4 points at rank 1 and 2, with no explanation.
- Screenshot: `C/gt-1920-en-light-h-58-final-final.png`.

**C-14 · UX problem · Low · No sound or mute control on the bar and no sound state on stage**
- The time-up beep is off by default and lives in the menu. Music follows the timer.
- I could not test real audio. The quick-mute question needs a device check.

**C-15 · Low · 12-team setup is very tight**
- The Heroes row sits 10 px from the first team card row.
- The 12-team board has a wasted gap between the bar and the total.
- Screenshot: `C/g2-1920-en-light-nh-02-teams-view-teams-default.png`.

**Observation, not a defect (audience window)**
- During tiebreak entry the audience sees the typed guesses ("Team 1 … 1969", "Team 2 … 1900") before the reveal. The correct answer and the explanation appear only after the reveal. I take this as intended.
- The audience window has zero buttons and inputs on every view (host-only controls are not leaked). The cursor is `auto` on the stage; I found no hide-cursor handling.
- Screenshots: `C/gta-AUD-*.png` and `C/gta-HOST-*.png`, plus `C/a-host-q1.png` and `C/a-aud-q1.png`.

## 3. Stage screens × viewports (overlap, clipping, off-viewport)

All results are from the Game 1 sample runs unless the row says otherwise. "Pass" means no text over text, no clipping and nothing off-screen, apart from the false positives named above.

| Screen | 1280×720 | 1366×768 | 1920×1080 | 2560×1440 |
|---|---|---|---|---|
| Title, Teams, Rules (sample) | pass | pass | pass | pass |
| Question and answer slides | pass | pass | pass (DE dark pass) | pass |
| Score entry, answers | pass | pass | pass | pass |
| Pyramid | pass | pass | pass | pass |
| Leaderboard | pass | pass | pass | pass |
| Tiebreak, answer, tie | pass | pass | pass | pass |
| Final | pass | pass | pass | pass |
| Stress: Rules (600 characters) | not run | not run | **fail** (C-04) | not run |
| Stress: leaderboard, score entry, tiebreak | not run | not run | **fail** (C-01) | not run |
| Stress: score answers panel | not run | not run | **fail** (C-05) | not run |
| Stress: question slides (500 characters, 8 options, German compounds) | not run | not run | pass | not run |

## 4. Top five improvements, and what is good

**Top five**
1. Fix the truncated team names on the stage (C-01).
2. Make the audience window recover or announce itself after a host reload (C-02).
3. Make the 600-character rules and the score-panel answers fit, or lower the limits (C-04, C-05).
4. Enforce the "Up to N points" cap and show rounding (C-06).
5. Raise the smallest stage texts (nameplates, "read as", "/3", captions) to about 2.5 % of the height or more, and fix the rank-numeral contrast (C-08, C-09).

**What is good and should not change**
- Reload resume (question and typed score), the "Start again" strip, and Back/Forward behaviour.
- Host and audience sync through the whole game, and the clear message when the popup is blocked.
- One clear green primary button, and keys that work in a Cyrillic layout.
- Question text fits well: 500 characters at about 44 px, German compounds wrap, and nothing is off-screen on the sample or the stress quiz.
- The media layouts and the time-up cue.
- No console errors in any run.

**Device checks for Moni**
- Real sound: time-up beep, music, and the missing mute control.
- A real projector or TV: cursor, overscan, contrast of the light-on-light numerals.
- Popup placement on a second monitor, and fullscreen on it.
- VoiceOver or TalkBack on the host panel and score steppers.
- Keyboard focus-visible on the bar buttons, and a PageUp/PageDown clicker.

Screenshot folder: `audit-1211/C/`