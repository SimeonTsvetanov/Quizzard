> Reviewer report A of the UX audit of Quizmage 0.58.4 (2026-12-11), as delivered. Summary and priorities:
> `docs/research/UX-AUDIT-2026-12-11.md`. Screenshot names refer to the session scratchpad folder `audit-1211/A/`
> (not in the repo); the eleven key pictures are in `shots/`.

# Audit A: making a quiz on a big screen (Quizmage 0.58.4)

No Blocker found. Every finding below was reproduced at least twice, or I say so. All screenshots and scripts are in `audit-1211/A/`; I give each file's name, so prepend that folder.

## 1. Coverage

**Viewports, languages, themes**
- 1440×900 throughout (light and dark), 1920×1080 and 1280×720 on library, overview, editor and cards.
- 720×450 and 640×360 to simulate 200 % zoom. There was no sideways scroll and the editor stacked correctly.
- English fully. Bulgarian (`/bg/`): empty library, new quiz, add-round, AI door with the broken and two-part pastes, overview in light and dark. German only appears in the sample list and the a11y script.

**Hand-made quiz.** I built "New quiz" with:
- every question kind (text, picture, audio, video) and every answer type the editor offers (open, multiple choice with 2 correct, true/false, number);
- Golden pyramid, Safe (digit), "Make the quizmaster laugh" and Free game rounds;
- a tiebreak set of 3, then 5 questions.

Media were generated files: PNG, MP3, MP4, plus WAV, a fake JPG, a corrupt GIF and a 16 MB file as bad inputs.

**Editing paths**
- Rename quiz and round: empty, 80/60-character caps, emoji, Cyrillic, ü.
- A question of 407 characters with line breaks, and a round of 50 questions.
- Move up/down, move to top, drag with the mouse, arrow-key reorder, duplicate (question and quiz), delete question with Undo, delete round and delete quiz with confirm.
- Reload mid-edit (work is kept), browser Back (history works), discarding an untouched new quiz (clean, no stray quiz left), dialog focus return, tab order, 200 % zoom.

**AI door.** I read every option under "More options", the copied instructions, and Paste:
- empty, plain prose, JSON without rounds, a round with no questions;
- broken numbers (3 errors reported), cut-off answer plus continuation, a valid realistic answer, and a quiet "lenient" one;
- the four sub-dialogs: rounds, questions, tiebreak, check. Tiebreak and check returned results correctly.

**Files.** Save quiz file, Export (the dialog about unfinished questions), Open quiz file with a good file, a fake, a truncated one and a PNG, and the sample picker.

**Script.** `a11y-check.mjs` on my own flow screens (library, new-editor, AI door, sample picker). It ran very slowly because other reviewers were using the same server. It timed out at 1500 s with a partial report: **25 checks, 1 FAIL, 5 WARN, 19 PASS**.
- The FAIL is `/de/team-generator/` overflowing by 6 px at 320 px (WCAG 1.4.10). That is outside my scope, but someone should pick it up.
- The WARNs are the 36–39 px topic chips in the AI door, and dialogs opened from the menu not returning focus to the opener. The second WARN comes from the shell, not the creator.
- Axe on WCAG 2.2 AA passed 56 runs, and focus ring, target size, reflow and reduced motion passed.

**Not tested**
- The "Share" button does not exist in desktop Chromium. The share sheet cannot take files here, so the button is never drawn.
- The real download file name with non-ASCII characters. Playwright's headless Chromium returns the file name `download` for any non-ASCII name, even on a plain test page. That is a test artifact, not an app bug.
- Real ChatGPT opening, and Print.
- Touch and phone, and screen readers (see section 4).
- The stage: I did not play at all.
- "Save quiz file" on a quiz restored from a saved test state failed silently. I judged this an artifact of the saved state (media blobs missing). It works with the same content built in the same session.

## 2. Findings, most severe first

**A-01 · UX problem · High · Question texts are blurred by default**
- **Where:** round view in cards and list, all viewports, EN and BG, both themes.
- **Steps:**
  1. New quiz → type a question → Done.
  2. The card or row is a blur and cannot be read.
  3. Reload: the blur is back.
- **Expected:** a maker can read what they just wrote. The only control is an unlabelled eye icon in the round header. It has no visible text, and its label stays "Show the questions" while pressed.
- **Standard:** Nielsen 1 (visibility) and 6 (recognition over recall); WCAG 3.3.2 (visible labels).
- **Shots:** `after-done-1.png`, `b3-round-list.png`, `t20-50-cards.png`.
- **Cause:** `screens/round.ts:109-114` and `app/mount.ts:169` (`showsQuestions: false` at start). `styles/round.css:338-342` applies the blur. The code comment says "Moni 2026-11-26", so this is a deliberate decision.
- **Fix:**
  - remember the choice per device, or blur only while an audience window is open;
  - or show a visible "Show questions" text toggle with a one-time hint.
- **Sure:** behaviour 100 %. Whether to change it is Moni's call.

**A-02 · UX problem / a11y · Medium · Keyboard: 55 Tab presses to reach the first question**
- **Where:** quiz overview, 1440, EN.
- **Steps:** with 5 rounds, focus "Quiz name" and Tab until "Question 1" (`t26.cjs`).
- **Cause:** each round card is 6 tab stops (card, drag handle, up, down, duplicate, delete, more), and the whole left rail comes before the right pane.
- **Expected:** a way past the rail.
- **Standard:** WCAG 2.4.1 Bypass Blocks (A), arguably; Nielsen 7 (efficiency).
- **Fix:** make round cards one tab stop with arrow-key actions (a roving tabindex), or add a "Skip to questions" link.
- **Sure:** high.

**A-03 · Bug (focus) · Medium · Enter in a name field drops focus to `&lt;body&gt;`**
- **Steps:** focus "Quiz name" (or "Name of round 1") → type → Enter.
- **What happens:** the name is saved and focus goes to `&lt;body&gt;`. Repeated 4 times (2 fields × 2). Tab from there starts at the top of the page.
- **Expected:** focus stays in the field, or moves to the next control.
- **Standard:** WCAG 2.4.3 Focus Order; forge accessibility rule "focus never lost".
- **Note:** the script's "focus not lost after action" check passed, but it does not cover this rename flow.
- **Sure:** high.

**A-04 · UX problem (contrast) · Medium · Dark theme: selected segment is nearly invisible**
- **Where:** dark theme; Cards/List toggle in the round, and "Who plays" and "Your assistant" in the AI door.
- **What:** the selected segment is only slightly darker than its track, and the text colour is the same. From the OKLCH lightness (0.294 vs 0.359) I estimate about 1.3:1. Light theme is fine (white pill).
- **Standard:** WCAG 1.4.11 Non-text Contrast, 3:1 for the state indicator.
- **Shots:** `t62-dark-segment.png`, `t62-dark-ai.png`, `bg-dark-quiz.png`.
- **Fix:** accent fill, or a clearly lighter raised pill, in dark.
- **Sure:** the visual is certain; the ratio is estimated, not measured on pixels.

**A-05 · UX problem · Medium · Valid JSON without rounds gives a misleading error**
- **Steps:** AI door → paste `{"name":"Only a name"}`, `{"rounds":[]}` or `[1,2,3]` → Make the quiz.
- **What happens:** "No answer for Quizmage was found in this text. Copy the assistant's answer…".
- **Expected:** for a round with no questions the app says exactly what to do ("Round 1: This round has no questions. Add at least one question…"). A quiz without rounds should be just as specific, for example "found a quiz but it has no rounds: ask the assistant to write them".
- **Standard:** Nielsen 9 (help users recognise errors); forge rule "errors say what to do next".
- **Shot:** `t34-norounds.png`. Repeated 3 times.
- **Sure:** high.

**A-06 · UX problem · Medium · AI import silently changes and drops content**
- **Steps:** paste a quiz where one tiebreak question has no `number`, a round has `seconds: -5` and another `9999`.
- **What happens:** the quiz is created with no word about it.
  - The tiebreak drops from 5 to 4.
  - -5 s becomes 5 s, and 9999 s becomes 10 min (quiz length shows 61 min).
  - The only message is "Check its answers before you play".
- **Expected:** a visible "Adjusted" line, such as "1 tiebreak question had no number and was left out".
- **Standard:** Nielsen 1 and 5; WCAG 3.3.1 in spirit. Repeated twice (`t35`, `t36`).
- **Shot:** `t35-lenient.png`.
- **Sure:** high.

**A-07 · UX problem · Medium · Tiebreak editor offers answer types that cannot work in a tiebreak**
- **Steps:** Tiebreak round → open question 1 → "How it is answered" shows Open / Multiple choice / True-false, and True-false can be chosen and kept.
- **Expected:** a tiebreak means "closest number wins". Special rounds already lock the answer type ("Answered with … — the Safe's own").
- **Standard:** Nielsen 5 (error prevention).
- **Shots:** `t14-tb-editor.png`, `t15-tb-tf.png`.
- **Not verified:** what the stage does with a True/false tiebreak. Another reviewer plays it.
- **Fix:** hide or lock the other types in a tiebreak.
- **Sure:** the editor behaviour is certain.

**A-08 · UX problem · Medium · New questions inherit the previous kind and answer type**
- **Steps:** Q1 as Picture + Multiple choice → "Add another", or Done → "Add question". Q2 and Q3 start as Picture + Multiple choice. Repeated 3 times.
- **Consequence:** typing only text after a video question gives a Video question that is "Not finished" (`t47-save-500ms.png`).
- **The hint is misplaced:** "New questions in this round start like this." sits only under "How it is answered", not under "Kind of question".
- **Standard:** Nielsen 5 and 6.
- **Fix:** inherit only the answer type and reset the kind to Text, or put the hint under both selectors.
- **Sure:** high.

**A-09 · UX problem · Low · Empty round name is not handled like an empty quiz name**
- **Steps:** clear "Name of round 1".
- **What happens:**
  - the round card, the header field and "Round 1:" prefixes show nothing;
  - the header field has no placeholder;
  - an empty quiz name gets the fallback "Quiz without a name" and a placeholder.
- **Shots:** `t18-empty-both.png`, `t19-library-empty-name.png`.
- **Fix:** the same fallback and placeholder as the quiz name.
- **Sure:** high.

**A-10 · Polish · Low · Copy**
- **Tiebreak AI dialog:** the sentence "writes the 2 tiebreak questions this quiz still needs to have 5" is garbled (`t37-tb.png`). Suggested: "writes 2 more tiebreak questions (you have 3 of 5)".
- **Who plays:**
  - the vocabulary differs between dialogs: Kids/Family/Friends/Quiz fans in "Make a quiz" against Friends/Colleagues/Family with children/Children 8–12/Teenagers/Quiz fans in the others;
  - inside "Make a quiz with AI" it appears twice, as a segmented control and again as a select under More options (they sync, `t32`).
- **"Not finished" never says why.** For example, a multiple-choice question with no correct option (`t70-mc-nocorrect.png`).
- **Free game:**
  - its host-note placeholder reads "Which answers to accept, how to say a name…", which makes no sense for a task with no answer;
  - its time is in seconds ("180 s") while the "Make the quizmaster laugh" round uses minutes;
  - its time label says "per question" on a one-screen round.
- **Spacing:** the Number field's hint touches the "Unit (optional)" label (`t14-tb-editor.png`).

**A-11 · UX problem · Low · Big screens are barely used**
- **Where:** 1440 and 1920.
- **What:** the container is fixed at 960 px (480–1440 at 1920). A 50-question round is 2 cards wide, a 7,642 px page, and "Add question" exists only at the bottom. The "How it will look" preview stays about 384 px wide with 7 px labels.
- **Shots:** `t20-50-cards.png`, `t21-1920-quiz.png`, `t75-1920-editor.png`.
- **Standard:** forge responsive-layout; Nielsen 7.
- **Fix:** 3–4 columns or a denser card on 1280px and wider, a wider preview on ≥1600 px, a sticky "Add question".
- **Sure:** high. It is a taste call.

**A-12 · Polish · Low · Typing limits correct silently**
- **Seconds field** (`t70`):
  - 0 → 5, 999 → 600;
  - typing "3600" gives "360", because the field cuts the 4th digit (max length 3) before the 600 limit applies;
  - the "5 seconds less" button stays enabled at the minimum.
- **Points:** 99999 → 100, and -1 is ignored.
- **Standard:** WCAG 3.3.1/3.3.3 spirit.
- **Fix:** clamp the whole number, and disable the stepper at its limit.

**A-13 · Polish · Low · Selection controls**
- The "Correct" selector in multiple choice is a round control that works as a checkbox ("Tick every correct one"). Rounds look like radios in HIG and Material. The AI door uses square checkboxes. See `ed-mc.png` and `t32-ai-more-bottom.png`.
- The header's icon-only buttons (Back, Share app, Theme, Open menu) have aria-labels but no `title`, while the in-page icon buttons have both. Desktop mouse users get no tooltip there.
- The AI topic chips are 97×39 px, under the 44 px bar. The a11y script gives the same WARN, but they pass the 24 px AA floor.

**A-14 · Polish · Low · Bulgarian**
- The "Бележка, напр. 1 за гру…" placeholder is cut off in the points-note field at 1440 (`bg-new-editor.png`).
- "Отпечатай отговорите" is ellipsised in the file panel (it measured 217 px of text in a 204 px box).
- The picture kind is "Снимка" in one place and "Картина" in another.
- Tiebreak is "въпросите за дузпите" (penalty-kick questions). Moni should judge whether that is the intended wording.
- Upright labels render with Bulgarian letter forms, and at 14–17 px "Видео" reads as "Bugeo" and "Текст" as "Tekcm" (`bg-glyphs.png`).
  - Cause: `lang="bg"` makes the Manrope 600 font use its Bulgarian forms.
  - **Low confidence:** this may be intentional.

**A-15 · Polish · Low · First run**
- The empty library's primary button is "Play a sample quiz". "New quiz" is secondary. That suits a first-timer, but a quizmaster who wants to make a quiz gets no emphasis.
- "New quiz" drops straight into question 1. The quiz name is a plain grey box on the overview, never prompted.
- The saved-file extension and error text say `.quizzard` ("Quiz files end in .quizzard"), while the product is Quizmage. This looks intentional (the id stayed), but it is user-visible.

## 3. The five things that would most improve this scope

1. Show the user their own questions: decide the default for A-01, and give the toggle a visible label.
2. Fix keyboard efficiency in the editor: A-02 (a way past the left rail) and A-03 (focus kept after Enter in names).
3. Make the AI import honest: A-05, A-06, and a short "what was adjusted" list on success.
4. Stop the editor offering wrong choices: A-07 (tiebreak types) and A-08 (inherited kind).
5. Use the wide screen and the dark theme properly: wider layout and denser cards (A-11), a clear selected segment in dark (A-04).

## 4. What is good and should not be changed

- **Creator basics**
  - Autosave with a "Saved" indicator; a reload mid-edit keeps the text and reopens the editor.
  - An untouched new quiz leaves nothing behind.
  - History and Back work in three steps.
  - Screen titles update, and focus lands on the screen heading when the screen changes.
- **Safety nets**
  - Delete question is immediate with Undo.
  - Delete round and delete quiz ask first (Cancel / Delete round), and the Export warning dialog is clear ("Export anyway").
  - Dialog focus is in on open and back on the opener after Esc, in all four dialogs I tried.
- **Editing**
  - Arrow-key and mouse-drag reordering both work, including "Move to top".
  - Special rounds lock their own answer type and say why. The empty-state texts are clear.
  - Save quiz file shows a "Saved … · 176 kB" toast.
  - Duplicate quiz shows a toast.
- **AI door**
  - The broken-paste message lists each fault with its round and question and offers "Copy for the assistant".
  - The cut-off answer turns the button into "Paste the next part", and joining parts works.
  - The three file errors (fake, truncated, wrong type) are specific, and bad picture and audio files get clear messages.
- **Look and focus**
  - The focus ring is a clear 2 px accent outline with 44×44 px row buttons.
  - Axe found no WCAG 2.2 AA issue on these screens.
  - Dark theme looks good apart from A-04.
  - The preview column stays in view while the form scrolls.
- **Bulgarian** is complete and well worded in the AI flow.

## Needs a real VoiceOver or TalkBack pass (Moni)

- Reorder announcements: after arrow-key moves the live region only held the toast, so I could not tell whether the move is announced.
- The blurred questions (A-01): what a screen reader reads, and whether the eye's `aria-pressed` is understood.
- The 6-stop round card, and the "Correct" round checkbox described as "checkbox".
- Native file picker and drag-and-drop for media on touch.
- Share sheet for files on a phone (the button does not exist on desktop).