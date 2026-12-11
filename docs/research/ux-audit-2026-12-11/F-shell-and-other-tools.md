> Reviewer report F of the UX audit of Quizmage 0.58.4 (2026-12-11), as delivered. Summary and priorities:
> `docs/research/UX-AUDIT-2026-12-11.md`. Screenshot names refer to the session scratchpad folder `audit-1211/F/`
> (not in the repo); the eleven key pictures are in `shots/`.

# Audit F: shell and the three other tools, Quizmage 0.58.4

Server http://127.0.0.1:4190. Scripts and all screenshots are in `audit-1211/F/`. Below, "SD" means that folder.

## 1. Coverage

- **Viewports:** 1440×900, 1920×1080, 768×1024, 360×740 and 320×568. Phones used `hasTouch` and `isMobile`. I also tried 1366×768, 1280×600, 1024×500 for the menu, and 360×380 for the keyboard case.
- **Languages and themes:** EN, `/bg/` and `/de/`, light and dark. Settings offers only two backgrounds (Animated, Simple), not three.
- **Areas walked:**
  - Home on all viewports and the footer.
  - The menu with every item, each dialog (title, exit, Esc, Back, focus, fit at 320×568), and a Tab-trap check of Settings, Help, About, Report and What's new.
  - Language and theme switching, with persistence.
  - Teams (paste, commas, duplicates, 2, 200, emoji, 100+ characters, shuffle, copy, share, clear).
  - Scores (20 players, negative and over-limit numbers, reload, remove, Clear session).
  - Answer sheet (answers, marks, remove mode, reload, keyboard-height viewport).
  - The static pages: 4 tool pages × 3 languages, `/tools/`, 5 policy pages and 404s.
  - Offline with a service worker, and update/install/import/export.
- **Swipe, driven through CDP touch:** fast and slow, diagonal, from a card or link, with the page scrolled, with Settings open, inside a tool, double swipe, during the open animation, with a text selection. Everything held. A vertical scroll never opened the menu. The one miss was my "500 ms" case, which I put down to CDP timing overhead, not to the app.
- **Checks:** 25 manual findings, plus my own axe pass (`axe1.txt`), contrast sampled from screenshot pixels, and a scan that found every control on the phone screens at ≥44 px.
- **Forge `a11y-check.mjs`:**
  - The plain run with `--screens` stayed silent and never finished.
  - A copy of the same script (`a11y-wrap2.mjs`: standalone-pages check skipped, partial output on SIGTERM) ran on Home with auto-discovered dialogs. It was killed by my own 1100 s limit during the reflow check.
  - Summary line: `a11y-check: 17 checks, 0 FAIL, 1 WARN, 16 PASS`.
    - The one WARN is "focus returns to the opener": Esc from a dialog returns to the menu item, because the menu reopens. That is by design.
    - Not run: reduced motion, `lang` parts, viewport and inputs. I did those by hand: no animation runs under `reduce`, there is no `user-scalable` or `maximum-scale`, and inputs are 17 px.
  - My own axe pass (wcag2a, 2aa, 21a, 21aa, 22aa) covered 15 screens × light/dark × 1440/360 with 0 violations. Axe marks contrast as "incomplete" over the scene, so I measured that by hand (F-02).
- **Not testable here:** real VoiceOver or TalkBack, a real on-screen keyboard (I only shrank the viewport), the installed (standalone) state, the native install prompt, `navigator.share`, Android Back, iOS Safari, and the live Report webhook (none is configured).
- **One caveat about my own runs:** the console error "Service worker registration failed … 'waiting'" appears only when I block service workers. It is not an app finding.
- **One mistake to disclose:** early on I ran `pkill -f a11y-check.mjs`, which could also have stopped another reviewer's run on this machine.

## 2. Findings, most severe first

**F-02 · Bug · High (WCAG AA fail; only footer text is affected) · Footer in light theme on the Animated background**
- **Where:** Home at 1440 and 1920, tool screens, `/tools/`, `/quiz-maker/`, 404 (phones have no footer).
- **Steps:** open any of these in light theme with Animated on, scroll to the footer, and sample pixels behind the text.
- **Measured:** 13 px grey text on the green hills is 3.7:1, green links 3.65:1, and the language and version rows 3.44:1. Dark theme is fine (≥7.8:1). On phone Home the "Free tools for quiz night:" line is 3.9–4.5:1. With Simple the grey is about 4.7:1.
- **Standard:** WCAG 1.4.3.
- **Shot:** `SD/footer-contrast-teams-light.png`.
- **Code:** `app/src/styles/layout.css:114` uses `--color-text-secondary` on the hills.
- **Fix:** give the footer its own frosted surface, or use a darker text and link token there. Aim for ≥5:1 on the hills.
- **Sure:** 90 % (pixel-sampled twice).

**F-01 · Bug · Medium · Scores header at 360 px and below (the known "Clear session" clip)**
- **Steps:** open `#/scores` at 360 or 320, add one player, look at the header.
- **Measured:**

| Width | Clear session | Menu button |
|---|---|---|
| 360 | box 266–310 | box 300–344 (overlaps by 10 px; its icon is cut) |
| 340 | box 266–310 | overlaps by 30 px |
| 320 | sits under the menu button (38 px overlap), invisible | covers it |

- **At 150 % text:** Clear session is pushed to 349–393 on a 360 screen, off-screen.
- **Other tools:** the Answer sheet has a 2 px overlap at 320 only. At 375 px and above there is no overlap.
- **Standard:** WCAG 2.5.8, and Nielsen #5 (a destructive icon is hidden or half-covered).
- **Shots:** `SD/scores-header-360.png`, `SD/scores-hdr-players-320.png`.
- **Code:** `app/src/styles/components/header.css:46-58`. `.header-slot` is an invisible sideways scroller, and `.header-start` is `flex:none` with a 150 px brand.
- **Fix:** below about 400 px, drop the wordmark in tools (keep the logo). Or drop the header Clear session at ≤400 px, since the red "Clear session" button in the card does the same.
- **Sure:** 95 %.

**F-03 · Bug · Medium-High on Android Chrome (needs a phone check) · Teams, names box with the keyboard up**
- **Steps:** at 360×380, focus the names box and type 14 names, one per line.
- **Result:** the sticky "Generate teams" button (y 316–368) covers the last 2–3 lines of the box (y 149–377). The line being typed, "Person number 14", is hidden.
- **Why it applies to Android:** `index.html:6` sets `interactive-widget=resizes-content`, so the layout viewport really shrinks. On iOS the button sits under the keyboard instead.
- **Standard:** WCAG 2.4.11 (partly obscured), Nielsen #1.
- **Shot:** `SD/teams-kbd-typing-380.png`. **Code:** `miniapps/teams/packages/miniapp/src/styles/teams-generate.css:54`.
- **Fix:** add `scroll-padding-bottom` or `padding-bottom` for the sticky bar, or unstick it while the box has focus.
- **Sure:** 85 % (the mechanism); the device itself is unconfirmed.

**F-04 · UX problem · Medium · 200 % text on a 360 phone**
- **Method:** I set root `font-size` to 150 % and 200 %. This simulates large text, not real OS font scaling.
- **At 200 %:**
  - Teams, Scores and Answer sheet clip content on the right and the page does not scroll sideways, so the content is unreachable.
  - In the tools the share/menu buttons leave the header.
  - On Home "Quizzes" breaks mid-word ("Quizz-es").
- **At 150 %:** only the Scores header is broken.
- **Standard:** HIG Dynamic Type and the forge "200 % text" rule; WCAG 1.4.4 and 1.4.10 in spirit.
- **Shot:** `SD/zoom200-strip.png`.
- **Fix:** wrap or shrink the header and the cards with `min-width:0`. Use `overflow-wrap:anywhere` on card titles.
- **Sure:** 75 %.

**F-05 · UX problem · Medium · What's new on `/bg/` and `/de/`**
- **Steps:** open `/bg/#whats-new` or `/de/#whats-new`.
- **Result:** the title is translated, but every entry is English. There is no `lang="en"` and no note.
- **Content problem:** 0.58.3 is internal housekeeping ("Help in Quizzes was out of date: it counted four sample quizzes…", "Privacy now says…").
- **Standard:** WCAG 3.1.2 (AA), Nielsen #2.
- **Shot:** `SD/dlg-bg-whats-new-360.png`. **Check script:** `SD/wn.mjs`.
- **Fix:** write user-facing entries in all three languages, or mark the block `lang="en"` and add a note. Keep dev-only items out.
- **Sure:** 100 %.

**F-06 · UX problem · Medium · Backup that leaves out the quizzes**
- **Where:** Settings → Your data.
- **Result:** the hint says "Export saves everything in one file, except your quizzes. … Export is your backup." The exported JSON contains teams, scores and prefs but no quizzes. "Clear my data" then says it deletes "settings, teams lists, games and quizzes" and never says that export won't bring quizzes back.
- **Standard:** Nielsen #5 and #1.
- **Shots:** `SD/settings-360-1.png`, `SD/settings-clear-alert-360.png`.
- **Fix:** include quizzes in the export. If that is impossible, name the quizzes loss in the delete alert and link to "Save quiz file".
- **Sure:** 95 %.

**F-07 · UX problem · Medium · Help on desktop**
- **Steps:** open Help at ≥900 px (checked at 1440 and 1920).
- **Result:** all 13 sections open at once, 18,042 px of scrolling. There is no index and no search. At 360 and 768 only one section is open.
- **Standard:** forge `help-docs` §3 (tabs on desktop, search above 9 sections), Nielsen #7.
- **Shot:** `SD/help-1440.png`. **Code:** `app/src/ui/help.ts:137-139`.
- **Fix:** open only the section of the tool on screen plus Quick start, or add a left category list.
- **Sure:** 100 %.

**F-09 · UX problem · Medium · Ambiguous icon-only header buttons**
- **Where:** the header on desktop and in Scores.
- **Result:**
  - The monitor icon (theme set to System) reads as "present" or "cast". No button has a `title`, so there is no tooltip.
  - In Scores the header ↻ is "Clear session" (destructive). The same ↻ is also the icon of the "Reset scores" button in the leaderboard card, which keeps players.
  - The Answer sheet uses an eraser for its equivalent "Clear game".
  - On the Teams, Scores and Answer sheet screens the header says only "Quizmage", never the tool name.
- **Standard:** Nielsen #4, #6 and #2.
- **Shots:** `SD/scores-players-1440.png`, `SD/home-1440x900-light.png`.
- **Fix:** add tooltips, use one eraser icon for "clear" everywhere, and show the tool name in the tool header.
- **Sure:** 100 %.

**F-12 · UX problem · Medium · Report a problem**
- **Result:**
  - No webhook is configured (`app.config.ts:267`, `feedback.webhook: null`), so a GitHub account is required. The forge app-shell rule says reporting works without one.
  - The six diagnostics are checked by default and go into a public issue: full user-agent, screen size, time and language.
  - "Open on GitHub" is the only action but looks like a grey secondary button.
  - Its `href` is built on click, so "copy link" yields `#`.
- **Standard:** forge app-shell rule 7, GDPR data minimisation, Nielsen #6.
- **Shot:** `SD/dlg-en-report-360x740.png`. **Code:** `app/src/ui/report.ts:57-60,90`.
- **Fix:** start the diagnostics unchecked, or pre-check only the app version. Style the button as primary.
- **Sure:** 95 %.

**F-15 · UX problem · Low-Medium · Answer sheet**
- **Result:**
  - On a 360 px phone the answer box is 116 px wide and single-line, so about 14 characters show and the rest is cut off.
  - Its own Help says "the red − next to Add an answer", but the real control is a trash icon.
  - Nothing can be shared, copied or printed, against the forge rule "share and copy wherever a result appears".
  - A first-time user gets no on-screen hint of what ✓ and ✗ do.
- **Shots:** `SD/sheet-2-360.png`, `SD/sheet-3-remove-mode-360.png`.
- **Fix:** put the points field on a second row or shrink it, and fix the Help wording.
- **Sure:** 95 %.

**F-16 · UX problem · Low-Medium · Scores confirmations**
- **Result:**
  - The "Clear session" alert preselects the most destructive option, "Players and scores", and says "cannot undo". Cancel has initial focus.
  - Removing a single player also asks first, with "cannot undo". The forge rule is "one small item: do it at once and show Undo".
  - The confirm button is just "Clear".
- **Standard:** Nielsen #5 and #3, HIG alerts (button names the result).
- **Shot:** `SD/scores-clear-alert-360.png`.
- **Fix:** preselect "Scores only", or no default. Prefer remove plus Undo.
- **Sure:** 90 %.

**F-08 · UX problem · Low · Saved language versus the address**
- **Steps:** save Bulgarian in Settings (`quizzard:v1:lang="bg"`), then open `/`.
- **Result:** you are redirected to `/bg/`, and `/#/teams` also becomes `/bg/#/teams`. `/de/` and the English static pages such as `/team-generator/` stay as typed. The footer's "English" link works (it clears the saved choice), but picking a language by link is not remembered while Settings is.
- **Standard:** Nielsen #4. It also contradicts the repo rule "the address decides the language" (AGENTS.md).
- **Fix:** document it, or make every language route follow the same rule.
- **Sure:** 100 % (two runs).

**F-17 · UX problem and polish · Low · Teams**
- **Typed commas:** `Ana, Boris, Cveti` typed is one name. Only a paste is cleaned. The error reads "You have 1 names — … choose fewer than 2 teams", which is a plural bug and an impossible instruction.
- **Long names:** the 100-character error doesn't say which line, and the "N names" counter disappears.
- **Duplicates:** kept silently, and two `Ana`s can land in one team.
- **Two Share controls:** on the desktop result screen the header "Share app" icon and the "Share" button show at once (the header CSS says phones avoid exactly this).
- **Other:** "6 teams for 3 names" is rejected only on Generate.
- **Standard:** Nielsen #9 and #4.
- **Code:** `miniapps/teams/packages/core/src/names.ts:44-58` (paste cleanup only).
- **Sure:** 100 %.

**F-19 · UX problem · Low (needs a device) · Back with a menu or dialog open**
- **Result:** the menu and dialogs add no history entry (`history.length` unchanged; Settings uses `#settings`). A Back with one of them open left the page (it went to the blank page that preceded the app). Chrome on Android may close `<dialog>` through CloseWatcher; iOS has no Back button, only the swipe-back gesture.
- **Standard:** Nielsen #3 and Material (Back closes a sheet).
- **Fix:** test on devices.

**F-13 · Bug · Low · Offline page**
- **Steps:** go offline and open an uncached static page (`/quiz-maker/`, `/bg/team-generator/`).
- **Result:** the "You're offline" card ends with "Error 404 · More free tools" and a "Buy me a coffee" line. Both are online-only.
- **Shot:** `SD/offline_quiz-maker_.png`.
- **Fix:** say "Offline" and drop the donate and external lines. The offline copy is also not in the BG/DE pages' footer language.
- **Sure:** 100 %.

**F-14 · Bug · Low · `/bg/nope` 404**
- **Result:** the footer links read "Terms · Privacy · AI notice…" in English, while the same links on other BG pages are Bulgarian. There is no language switch.
- **Shot:** `SD/static_bg_nope-360.png`.
- **Fix:** translate the labels, or mark them with `lang="en"`.
- **Sure:** 100 %.

**F-10 · UX problem · Low · Export**
- **Steps:** Settings → Export my data.
- **Result:** the file downloads and nothing else tells the person. There is no toast or status message.
- **Standard:** WCAG 4.1.3, Nielsen #1.
- **Fix:** show "Saved as …" once.
- **Sure:** 100 % (two runs).

**F-11 · UX problem · Low · Import**
- **Steps:** import a garbage `.json` (or a wrong-app file).
- **Result:** the app first asks "Replace your data?" and only then reports "could not be read". Data stays intact (checked).
- **Standard:** Nielsen #5.
- **Fix:** validate before asking.
- **Sure:** 100 %.

**F-20 · Polish · Low · Menu**
- **Swipe-opened menu:** after closing it, focus goes to `body` (no opener). There is no hint that the swipe exists, though the button still works.
- **Menu group:** the heading "Use" is vague.
- **About:** it lists developer libraries ("Radix Slot", "clsx", "tailwind-merge") to a general audience.
- **Share:** the sheet has no space between the header rule and the buttons.
- **Theme toggle:** it announces nothing (4.1.3).
- **Teams copy:** the shared text ends "— Made with Quizmage1". That is the intentional shuffle count, but a recipient will read it as a typo.
- **Home tile order:** the last-used tool leads the small tiles on the next page load, so tile positions move between visits.
- **BG tone:** the Bulgarian copy mixes informal ("Създавай") and formal ("Ви").
- **Aids:** `SD/swipe1.mjs`, `SD/back2.mjs`, `SD/dlg-en-share-1440x900.png`, `SD/dlg-en-about-1440x900.png`.

## 3. The five changes that would help this scope most

1. Fix the footer contrast (F-02) and the tool header at ≤360 px and at larger text (F-01, F-04).
2. Keep the sticky "Generate teams" button from covering the names being typed (F-03). Confirm on an Android phone.
3. Make backup, import and export honest and visible: quizzes included or named, an Export confirmation, validate the file before asking (F-06, F-10, F-11).
4. Localise "What's new" and rewrite it for users. Give desktop Help a category list or search (F-05, F-07).
5. Clear icons, labels and tooltips in the header, plus one consistent "clear" icon across tools (F-09). Confirm dialogs that preselect the safe choice (F-16).

## 4. Good, leave it alone

- Home is understandable in five seconds, and the cards look pressable. At 320 px the four tools stack and fit in 568 px without scrolling.
- Every control on the phone screens is ≥44 px, and the whole shell has 0 axe violations.
- The tab order and focus rings are clean, nothing traps, and the skip link works.
- The menu ✕ stays put while the list scrolls. The swipe is solid: vertical scroll never opens it, it ignores Settings and tools, and a wrong-way swipe does nothing.
- Esc, "Back to menu" and focus return in dialogs all work.
- Confirm dialogs and the 5 s Undo toast are well judged.
- The Settings language switch is instant and the URL follows it. The policy-pages-in-English note is shown on `/bg/` and `/de/`.
- Theme, background and data survive a reload. Reduced motion leaves 0 running animations.
- After one visit, Home and all four tools work offline. The tool-page tables stack on phones without sideways scroll.
- Update, offline and install messages are clear.

## 5. Needs Moni on a real phone

- iOS: VoiceOver on the menu ✕, the swipe (it has no accessible alternative beyond the button) and the segmented controls.
- Android TalkBack: Back with the menu or a dialog open, and the keyboard-up Teams case (F-03).
- iOS Safari: the install steps, and whether data survives (Settings "Keep data on this device").
- The real Dynamic Type or font-scale 200 % on both platforms (F-04).