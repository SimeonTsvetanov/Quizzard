# Layout research: quiz library and question editor (desktop)

All sources opened on **2026-12-27**. Research only; no code was changed.

How to read the marks:

- **[R]** page opened and read for the claim. **[S]** seen only as a search result or snippet. **[K]** general knowledge, not checked.
- **[OURS]** our own engineering choice. No source gives this number; test it.
- Strength: **strong** (repeated or measured), **medium** (one study, or qualitative tests by a serious lab), **weak** (opinion, disputed, or measured on something unlike our screens).

## 0. The answer in short

1. The skill is called **visual hierarchy**, and the wider craft is **layout / composition** (part of visual design). Deciding what belongs together is **information architecture**. Deciding what each action does is **interaction design**.
2. The main fault on both screens is broken **proximity**: things that belong together are far apart, and unrelated things are stacked together. This is better supported for our case than "too many buttons".
3. **Library:** one centred container; one primary action, "New quiz", sitting in the same row as the quizzes; samples under their own heading; joining a game and connecting an assistant moved out of the list's actions.
4. **Editor:** two panes. Form first (left, fixed width), slide preview second and largest. One action bar at the end of the form. From about 1600 px a third pane with the question list may be added.
5. No source tested our exact screens. Sections 5 and 6 are reasoned from the evidence, then need a check with real users.

### What our screens measure today

From the existing audit in `/tmp/claude-0/s/320016120364/scratchpad/creator-audit/` (`m-library.json`, `m-task.json` and screenshots; made by another agent, not re-measured). The assistant band is not in those screenshots; it is taken from the task description.

| Screen | Measured | Why it matters |
|---|---|---|
| Library, 1 quiz, 1440 / 1920 | 81 % / 88 % of the area is empty | Any stray element looks "thrown on the screen" |
| Library, 1920 | Content runs x = 120 to 1800; "New quiz" starts at x = 1426, the only card at x = 120; "Sample quizzes" floats at x = 867 | Three unrelated positions, no shared edge |
| Library, empty state | Primary is "Play a sample quiz"; with 1 quiz the primary becomes "New quiz" at the far right | The main action changes both meaning and place after the first quiz |
| Editor, 1440 and 1920 | **3 accent-filled items**: "Text", "Open answer", "Done" | A selected option looks the same as the main action |
| Editor, 1920, first question | "Done" is 710 px wide and sits under the preview; "Skip for now" is at the top right, far above it | Two ways to finish, in two places, neither at the end of the form |
| Editor, 1920 | The form is wider than the preview | Short text fields get the space the slide needs |
| Quiz screen, 1440 | 6 accent-filled items (Play, Add round, Add question, 2 number chips, Cards) | Same fault, outside this task but the same fix |

## 1. What the discipline is called, and how it is learned

| Name | What it decides | On our screens |
|---|---|---|
| **Visual hierarchy** | The order in which the eye meets things, through size, colour/contrast, spacing and grouping [R1] | "New quiz" must be seen before "Open a file" |
| **Layout / composition** | Where things stand: grid, alignment, balance, white space [R2] | Shared left edge, one container |
| **Gestalt principles** | Why we see groups: proximity, common region, similarity, continuity [R2, R3, R4] | Five equal buttons in a block read as five equal options of one kind |
| **Information architecture** | What belongs together and what it is called; it is not itself visible on the screen [R5] | "Join a game" is a player's task, not a library action |
| **Interaction design** | What happens at each action, in what order [K] | Done, Skip, autosave, next question |

Order of work: information architecture (group and rank), then interaction (what is the next step), then hierarchy and layout (show that rank). NN/g likewise says to define the content hierarchy before the visuals [R1]. Starting with "where do I put this button" skips the first step.

### Standard textbooks

| Book | What it teaches for this problem | How far we could check it |
|---|---|---|
| Jenifer Tidwell, *Designing Interfaces* (3rd ed. with Brewer and Valencia) | Named layout patterns: **Visual Framework** (every page shares one skeleton), **Center Stage** (the main thing gets the largest area), **Two-Panel Selector** (list beside content), **Canvas Plus Palette** (work area plus tools) | Publisher pages blocked. Center Stage via [R6]; Two-Panel Selector and Visual Framework wording [S]; Canvas Plus Palette by name only. Her free 1999 pattern language was read [R7] |
| Wathan and Schoger, *Refactoring UI* | Practical tactics: hierarchy first, "You don't have to fill the whole screen", fewer borders | Contents and free sample on the official site [R8]; full book is paid |
| Jeff Johnson, *Designing with the Mind in Mind* | The perception and memory facts behind the rules | Publisher page [R9]; chapter text [S] |
| Steve Krug, *Don't Make Me Think* | Make pages self-evident; test early with a few people | Author's page [R10] |
| Don Norman, *The Design of Everyday Things* | Signifiers, mapping: a control sits where its effect is | Author's essay page opened only [R11]; book content [K] |
| Lidwell, Holden, Butler, *Universal Principles of Design* | Short reference of principles (proximity, alignment, Hick, Fitts) | [S] only |
| Josef Müller-Brockmann, *Grid Systems in Graphic Design* | The grid as a way to clarify and keep to essentials | Essay excerpt [R12] |

A scanned copy of one book appeared in the results on a third-party site. It looked unauthorised and was not opened.

**Free and legal course:** MIT 6.831 *User Interface Design and Implementation*, lecture notes under a Creative Commons licence [R13]. Lecture 18 covers simplicity, contrast, white space, balance, alignment and Gestalt on real dialogs [R2]. Its sharpest line for us: *"Fewer alignment positions means a simpler design."*

**How to practise it:** rank the content in words first; lay it out in greyscale; then do the **squint test** (blur the screenshot by 5, 10 and 20 px; the most important things must still stand out) [R1]; then watch people use it.

## 2. What the evidence says

| Finding | Evidence | Strength | Meaning for us |
|---|---|---|---|
| **Proximity.** Far-apart things look unrelated and get missed | NN/g usability tests. A "Skip" link in the top corner, far from the main buttons, was overlooked; an "Add" button placed among unrelated ones was not noticed [R3]. An update button in a large, nearly empty window was missed for months [R14] | **Medium**: many observations, no numbers | Nearly a description of our "Skip for now", our five-button block and our one-card library |
| **Common region.** A border or background groups more strongly than closeness | NN/g [R4] | Medium | Use space first, borders second. Full-width colour bands can look like the end of the page, so the assistant band is the wrong form for a status |
| **Attention leans left** | NN/g eye-tracking: over 120 people, over 130,000 fixations, 1920×1080. **80 % on the left half**, 20 % on the right; peak about 600 px from the left [R15] | **Strong for web pages**, not measured on editors | Main action at the far right of a wide screen starts at a disadvantage |
| **Right rail is ignored** | 26 people; on one page 1 of 132 fixations fell in a right column holding 25 % of the area [R16] | Medium; caused largely by ads | Do not place key actions alone at the right |
| **Scanning.** F-pattern appears when text has no structure; "layer-cake" (heading to heading) works best | NN/g eye-tracking [R17, R18] | Strong for text pages | Give each group a heading: "Your quizzes", "Sample quizzes". F is a symptom, not a layout to copy |
| **Fitts's law.** Time depends on distance and size | Well replicated; the relation is logarithmic, so twice as far is not twice as slow [R19, R20] | Strong, but **small effect here** | Use it for target size. The cost of distance is not being noticed, not travel time |
| **Hick's law.** More options, slower choice | MIT notes: applies to practised, skill-based reactions [R20]. A critical paper argues it does not support "less is better" [S] | **Weak** as a reason to remove buttons | Rank and group the five actions instead of quoting Hick |
| **Choice overload** | Jam study: 24 jams vs 6: 60 % vs 40 % stopped, but 3 % vs 30 % bought [R21]. A meta-analysis of 50 experiments, N = 5,036, found a mean effect near zero [S]. A later one, 99 observations, N = 7,202, found it depends on complexity, difficulty, unclear preferences and goal [R22] | **Disputed** | Five buttons are not "overload". Our problem is that nothing says which is first |
| **Serial position.** First and last are remembered best | Memory-of-lists research [R23] | **Weak for UI** | No rule built on it |
| **Line length** | Usual advice 50–75 characters [R24]; GOV.UK at most 75 [R25] | Medium | Cap help texts at 75 characters |
| **One-column forms** | CXL, n = 702: one column 15.5 s faster (102.3 vs 117.8 s, p = 0.004), one survey form [R26]; Baymard and NN/g agree from observation [R27, R28] | Medium | One column inside the form pane |
| **Labels above fields** | Small eye-tracking study: 50 ms jump for labels above, 500 ms for left-aligned labels beside [R29]. Wroblewski: above is best for familiar data, beside may suit rare settings, and German labels can be up to twice as long [R30]. MIT's older notes prefer labels beside [R2] | Medium | Labels above; it also protects the Bulgarian and German versions |
| **Progressive disclosure** | At most 2 levels; things compared back and forth belong on one screen [R31] | Medium | "More settings" is right; hiding the preview is not |
| **Beauty and usability** | People forgive small faults in attractive designs, not large ones [R32]; other work finds the influence can run the other way [R33] | **Disputed** | Beauty will not rescue a bad order |
| **Simple and familiar looks better** | 119 website screenshots: low complexity plus a typical layout was judged most appealing, within 50 ms or less [R34] | Medium to strong for first impressions | The best argument for a conventional layout: it is also the prettier one |
| **Very wide screens** | Baymard: scale up with larger pictures and more columns, not new content [R35]. Against tight caps: SharePoint users complain that about 25 % of the width stays unused [R36]; a Typeform user on a large monitor complained of "vast acres of negative space" while the list text was cut off [R37] | Medium / opinion | Cap reading and forms; let the slide and the grid grow, up to a limit |

## 3. What the design systems prescribe

| System | Title | Primary action | How many | Secondary | Width and panes |
|---|---|---|---|---|---|
| **Material 3** [R38–R41] | n/a | Filled button for the most important action | Too many buttons disrupt hierarchy | Lower priority goes to overflow | 840–1199: two panes, fixed pane **360 dp**, 24 dp margins. 1200+: fixed pane **412 dp**. 1600+: a third pane may be added. **Never more than three** |
| **Apple HIG** [R42–R45] | Leading (left) | Trailing side of the toolbar | **One** in a toolbar; prominent buttons "one or two per view" | At most 3 toolbar groups, rest in More | Canvas in the middle, navigator and inspector beside it, both hideable |
| **Fluent** [R46–R48] | Left | Right side of the command bar | n/a | Overflow "…" | List/details; form labels above; form's Save under the fields |
| **Carbon** [R49] | n/a | **Left** on full pages; bottom right in dialogs and wizards | **One per page** | Groups of 2–3; more goes to a menu | 2x grid |
| **GOV.UK** [R25, R50] | Left | Left edge of the form | Avoid several default buttons | Secondary style | Page 1020 px; two-thirds + one-third |
| **SAP Fiori** [S] | Left | Page actions top right; Save/Cancel in a footer bar at the right | **One per page** | Ordered by importance | Blocked, not read |
| **Atlassian** [R51] | Left, with breadcrumbs | Right, on the title row | One page header per page | Same group; filters below | n/a |
| **Shopify Polaris** [R52–R55] | Left, breadcrumb above | One primary slot in the page header | **One** | Secondary slot | Main ⅔ + aside ⅓. *"For visual editors, use a two-column layout"* so the result is seen in real time |

**Agreed by all that address it:** title on the left; one main action; the rest quieter or in a menu; form beside a live result.

**Where they disagree:** page action at the right of the header (Apple, Fluent, Atlassian, Polaris, SAP) or at the left near the content (Carbon, GOV.UK). What decides it:

- **What the action works on.** An action on the whole page goes in the header. One that finishes a form goes at the end of the form.
- **Container width.** The header-right place works only when the title, action and content share a capped container. On our 1680 px wide library it does not.
- **How full the page is.** With four or more cards in a row there is content beneath the right-hand button. With one card there is nothing.

## 4. What comparable tools do

| Tool | List | Centre | Settings | Add | Finish / play | Seen in |
|---|---|---|---|---|---|---|
| **Kahoot** | Left thumbnails | Large slide, edited in place | Right panel | Under the left list | Preview, Exit, Save top right; saves drafts | Screenshots [R56]; official help blocked [S] |
| **Mentimeter** | Left thumbnails | Large slide | Right rail with panels | Top of the left list | "Start presentation" top right | Help and screenshots [R57, R58] |
| **Slido** | Left list | Content | Slides in at the right | "Add new" at the top of the list | Share top right; control bar below; saves by itself | [R59, R60] |
| **Typeform** | Left list | Large canvas | Right sidebar | "+" at the top of the list | Preview and Publish top right | [R61, R62] |
| **AhaSlides** | n/a | Slide | Right panel: Content, Design, Audio, Settings | n/a | n/a | [R63] |
| **PowerPoint** | Left thumbnails, can be hidden | Large slide | n/a | n/a | n/a | [R64] |
| **Canva** | Tool panel left | Large canvas | Toolbar above | "Add page" under the canvas | Share top right | Screenshots [R65] |
| **Google Forms** | None | One column of cards | In the card | Toolbar beside the active card | Top right | [R66] |
| **Crowdpurr** | Tabs, scroll to Questions | Dashboard | Per question | Wizard | Control box at the top | [R67] |
| **Wayground (Quizizz)** | Editor layout **not confirmed** | | | | | [S] only |

**Shared pattern:** list left, large slide in the centre, settings right, play or share at the top right. An important difference: in these tools the user **types on the slide itself**. We type in a form, so copying their three panes would give us the look without the behaviour.

**Their libraries:** Typeform puts "Create a new form" at the top left, then a row of AI starts, then the grid. Mentimeter has one "New Menti +" button that opens a short menu with import inside. In an empty presentation it offers AI, "Start from scratch" and "Import slides" in the middle. None of them shows five equal buttons.

### What users and builders report

- **Typeform** moved to two always-visible sidebars after users failed to find options. It reports "clear evidence" of better discovery and faster learning, but publishes no numbers, and it is the vendor speaking. One partner asked to collapse the right one because the canvas felt squeezed [R61].
- **SurveyJS** is the counter-example: developers kept asking how to hide the right-hand properties pane because it did not help their end users. Testers also struggled to add a page until the "+" was made larger and more visible [R68]. So: show only the settings that matter.
- **Quizizz** reviewers: "Having quite a few options, Quizizz can be quite confusing with teachers" [R69].
- **UX StackExchange** (opinions, small votes): the accepted answer on submit buttons, score 68, places them bottom left because the eyes stay at the left of the form on a wide window [R70]. For a content editor, the accepted answer (score 13) is an always-visible footer with Save last [R71]. On much white space: leaving it is fine; use one centred container [R72, R73].
- **Reddit could not be read** (blocked), so r/UXDesign, r/userexperience and r/Teachers are missing. The Kahoot community and Trustpilot were blocked too.

## 5. Rules for our two screens

Each rule has a check a person or a script can run at 1280, 1440, 1920 and 2560 px.

| # | Rule | Based on | Check |
|---|---|---|---|
| 1 | **One accent-filled button per screen.** A selected option uses the tint and an outline, never the fill | Carbon, Polaris, Apple; NN/g [R1] | Count elements with the accent fill = 1 (editor now 3, quiz screen now 6) |
| 2 | **One centred container** for title, actions, cards and samples | MIT alignment; Atlassian, Polaris | Every block's left and right edge lies inside the container; its two margins are equal ±1 px |
| 3 | **Few alignment edges** | MIT [R2] | Distinct left edges of top-level blocks: library 1, plus grid columns; editor at most 2 (3 with the list) [OURS] |
| 4 | **"New quiz" stands beside the quizzes** and keeps its place with 0, 1 and 30 quizzes | NN/g closeness [R14]; attention left [R15]; Carbon | Gap to the nearest card is at most one grid gap (24 px); same x and y in all three states |
| 5 | **Rank, do not list.** At most 3 ways to start: New quiz (primary), Make with AI, Open a file (quiet). Joining a game and connecting an assistant leave this group | Information architecture [R5]; Carbon groups of 2–3 | At most 3 actions in the group, exactly 1 filled |
| 6 | **Status is small.** "Assistant connected" is a chip in the app bar, next to "Saved" | Common region [R4]; banner blindness [R16] | No coloured band wider than its text; height at most 32 px [OURS] |
| 7 | **Actions sit at what they change.** "Show answer" on the preview; previous/next beside "Question 2 of 6"; card actions on the card | NN/g [R3, R14] | Distance from action to its object is at most 24 px [OURS] |
| 8 | **Space groups before borders do** | NN/g [R4]; Refactoring UI [R8] | Gap between groups is at least 2× the gap inside a group [OURS]; Fluent uses 48 and 24 px |
| 9 | **One finishing place** at the end of the form, left-aligned with the fields and always visible. Done, Add another and Skip live there | GOV.UK, Fluent; forum [R70, R71]; "Skip" finding [R3] | All finishing actions share one parent; visible without scrolling at 1280×720; no button over 240 px wide on desktop [OURS] |
| 10 | **Form: one column, labels above.** Pane 412–480 px | CXL, NN/g; M3's 412 dp. The upper limit is [OURS], for long BG/DE labels | One field per row, except short pairs such as time and points; no cut-off label in en, bg, de |
| 11 | **The preview is the largest thing** and stays visible while typing | Center Stage [R6]; Polaris [R54] | Preview at least 1.5× the form width [OURS; "twice as large" is quoted as some experts' advice]; fully in view at 1280×720 while the form scrolls |
| 12 | **Reading path has no jumps:** title, content, next step | Scanning [R17, R18]; Apple | Keyboard order equals visual order; each step goes right or down, except one move from the end of the form to the top of the preview. Library: title, New quiz, cards, samples. Editor: back, title, form, finish bar, then preview |
| 13 | **Rare settings one level down**, never two; the label says what is inside | NN/g [R31] | Nested expanders = 0. The first view holds only kind, question, how answered, answer |
| 14 | **0 quizzes:** the message stands where the cards will be, with one primary, up to two quiet options, and samples below. **1–5 quizzes:** the same grid; cards keep their size and start at the left; samples have their own heading | NN/g and Carbon empty states [R74, R75]; NN/g sample-data advice [R14] | Same page structure at 0, 1, 5 and 30; cards never stretch to fill a row; no floating link |
| 15 | **Scaling has steps.** Library: more columns, then stop. Editor: the slide grows, the form does not; the question list may appear at 1600+ | M3 [R40, R41]; Baymard [R35] | Table below; help text at most 75 characters per line; never more than 3 panes |

**The blur test** covers rules 1, 4 and 11 in one step: blur a screenshot by 10 px. In the library you should still find the "New quiz" button and the row of cards. In the editor, the slide and one button.

### Sizes per window width

Values marked M3 come from Material; the rest are **[OURS]** and need a look on real screens.

| Window | Library container / columns | Editor |
|---|---|---|
| 1280 | 1200 / 4 (cards about 282 px, gap 24) | Form 412 (M3) + gap 24 + preview about 780×439 |
| 1440 | 1200 / 4 | Form 440 + 24 + preview about 912×513 |
| 1920 | 1440 / 5 | Form 460 + preview, plus an optional 240 px question list; preview about 1100×620 |
| 2560 | 1440 / 5, centred | Whole editor capped at about 1920, centred; the slide also limited by height |

The preview must also obey the height: about `(window height − 220 px) × 16/9`. At 1280×720 that allows 889 px, so the 780 px above fits.

## 6. Candidate layouts

### Library

**A. Page header with the action at the right** (Atlassian, Polaris, Apple)

```
|      Your quizzes                       [Open file] [AI] [+ New quiz]  |
|      [quiz] [quiz] [quiz] [quiz]                                       |
|      Sample quizzes                                                    |
|      [sample] [sample] [sample]                                        |
```
Plus: the most common convention; good for a full library. Minus: with 1–3 quizzes the button hangs over empty space, which is today's complaint again, only milder.

**B. "Start" tile first in the grid (recommended)**

```
|      Your quizzes   3 on this device                                   |
|      +----------------+ +----------+ +----------+ +----------+         |
|      | [+ New quiz]   | | Pub quiz | | Music    | | Friday   |         |
|      | Make with AI   | | 3 rounds | | 2 rounds | | 5 rounds |         |
|      | Open a file    | | [Play].. | | [Play].. | | [Play].. |         |
|      +----------------+ +----------+ +----------+ +----------+         |
|      Sample quizzes                                                    |
|      [sample]  [sample]  [sample]                                      |
```
(`[Play]` on the cards is quiet, not accent-filled.)

Plus: the ways to start form one group, next to the quizzes, on the attended left side; the place never moves; one quiz already gives a balanced row; on a phone the tile becomes the first full-width block. Minus: less conventional than A; it scrolls away in a long library; it must contain a real filled button, because a dashed empty card can be taken for content.

**C. Start row on top, quizzes below** (close to Typeform's workspace)

```
|      Make a quiz                                                       |
|      [+ New quiz      ] [ Make with AI    ] [ Open a file     ]        |
|      Your quizzes                                                      |
|      [quiz] [quiz] [quiz]                                              |
```
Plus: very clear for a first visit. Minus: a returning host meets the tools before the quizzes; three equal tiles weaken the ranking.

**Verdict:** B for a library that usually holds 0–5 quizzes. The support is proximity, left-side attention and stability, all of medium strength; no source tested B against A. If libraries grow past about 12 quizzes, A inside a capped container becomes equally good. A list with a detail pane is not worth it for so few items.

### Editor

**A. Two panes: form, then a large preview (recommended)**

```
| < General knowledge                                            Saved   |
| Question 2 of 6  [<] [>]                                               |
| +-- form 412-480 ------+  +-- how it will look ---------------------+  |
| | Kind                 |  |                                         |  |
| | Question             |  |              16:9 slide                 |  |
| | How it is answered   |  |                                         |  |
| | Answer               |  |                                         |  |
| | More settings v      |  +-----------------------------------------+  |
| |----------------------|  [Show answer]                                |
| | [Done] [Add another] |                                               |
| +----------------------+                                               |
```
Plus: smallest step from today; matches Polaris's rule for visual editors and M3's fixed + flexible panes; the form comes first by position, the slide leads by size. Minus: the four options in a row will not fit a 412 px pane in Bulgarian or German, so they become 2×2. For the first question, "Skip for now" takes the place of "Add another".

At 1600 px and up it can grow into:

```
| 1 Red Planet  | form 460 |            larger slide                 |
| 2 Paris    <  |          |                                         |
| + Question    | [Done]   |  [Show answer]                          |
```

**B. Three panes with typing on the slide** (Kahoot, Mentimeter, Typeform)

```
| 1 [thumb] |          slide, edited in place        | Kind        |
| 2 [thumb] |                                        | Time        |
| + Add     |                                        | Points      |
```
Plus: the industry convention, familiar to teachers. Minus: only works if text is edited on the slide itself, which is a rewrite; squeezes the slide at 1280; SurveyJS and one Typeform user report that a permanent right panel can be in the way.

**C. One column, preview on demand** (Google Forms)

Plus: simplest, and right for phones. Minus: loses the live slide on desktop, and NN/g advises keeping things that are compared back and forth on one screen.

**Verdict:** A now, with the question list from 1600 px. B is a later product decision, not a layout fix. C stays for narrow windows.

**Where opinion begins:** whether the form or the slide belongs on the left. The tools put the slide in the centre, but their slide is the input. Ours is the result, so the form goes first. That is our reasoning, not a finding.

### Open questions for the owner

1. The editor already saves by itself, so is "Done" really the main step, or is "Add another"? While a quiz is being written, the second is the usual next step.
2. Where should "Join a game" live: on Home, in the app bar, or both? It serves players, not quiz authors.
3. With an empty library, is the main action "Play a sample quiz" (today) or "New quiz"? Rule 4 needs one answer for its place.

### How to test it

Show the old and new screens to about five people who have not seen the app. Ask "start a new quiz", "finish this question", "show the answer". Note the first click and the hesitation. Run rules 1–4, 9 and 11 as a script on every build.

## 7. What could not be opened

Blocked or unreachable, and not worked around: SAP Fiori pages, O'Reilly book pages (Tidwell, Lidwell), designinginterfaces.com, W3C WCAG pages, Kahoot support, Typeform and Canva help centres, Reddit, Medium and uxdesign.cc, ScienceDirect, ACM, Trustpilot, MacRumors, the critical paper on Hick's law, and the full text of the 2010 choice-overload meta-analysis. NN/g pages on choice overload and serial position were not found at the addresses tried. Wayground's editor layout could not be confirmed.

Main limits: most NN/g findings are qualitative or come from content websites rather than editors; vendor claims have no published numbers; forum answers are opinions.

## 8. Sources (read 2026-12-27)

- R1 https://www.nngroup.com/articles/visual-hierarchy-ux-definition/
- R2 https://ocw.mit.edu/courses/6-831-user-interface-design-and-implementation-spring-2011/bb4015a05869c5d1838692fc018a800a_MIT6_831S11_lec18.pdf
- R3 https://www.nngroup.com/articles/gestalt-proximity/
- R4 https://www.nngroup.com/articles/common-region/
- R5 https://www.nngroup.com/articles/ia-vs-navigation/
- R6 https://ixdf.org/literature/article/center-stage-help-the-user-focus-on-what-s-important
- R7 https://www.mit.edu/~jtidwell/language/central_working_surface.html
- R8 https://www.refactoringui.com/
- R9 https://shop.elsevier.com/books/designing-with-the-mind-in-mind/johnson/978-0-12-407914-4
- R10 https://sensible.com/dont-make-me-think/
- R11 https://jnd.org/affordances-and-design/ (opened, not studied)
- R12 https://openlab.citytech.cuny.edu/langecomd3504fa2019/files/2018/10/MullerBrockmann_Grid_Des-Phil.pdf
- R13 https://ocw.mit.edu/courses/6-831-user-interface-design-and-implementation-spring-2011/pages/lecture-notes/
- R14 https://www.nngroup.com/articles/closeness-of-actions-and-objects-gui/
- R15 https://www.nngroup.com/articles/horizontal-attention-leans-left/
- R16 https://www.nngroup.com/articles/banner-blindness-old-and-new-findings/
- R17 https://www.nngroup.com/articles/text-scanning-patterns-eyetracking/
- R18 https://www.nngroup.com/articles/layer-cake-pattern-scanning/
- R19 https://www.nngroup.com/articles/fitts-law/
- R20 https://ocw.mit.edu/courses/6-831-user-interface-design-and-implementation-spring-2011/821f3aa658f9ea1ebcd06dafe7a5251d_MIT6_831S11_lec04.pdf
- R21 https://faculty.washington.edu/jdb/345/345%20Articles/Iyengar%20&%20Lepper%20(2000).pdf
- R22 https://www.kellogg.northwestern.edu/academics-research/research/detail/2015/when-product-assortment-leads-to-choice-overload-a-conceptual/ (abstract page)
- R23 https://ixdf.org/literature/article/serial-position-effect-how-to-create-better-user-interfaces
- R24 https://baymard.com/blog/line-length-readability
- R25 https://design-system.service.gov.uk/styles/layout/
- R26 https://cxl.com/research-study/form-field-usability/
- R27 https://baymard.com/blog/avoid-multi-column-forms
- R28 https://www.nngroup.com/articles/web-form-design/
- R29 https://www.uxmatters.com/mt/archives/2006/07/label-placement-in-forms.php
- R30 https://www.lukew.com/ff/entry.asp?504
- R31 https://www.nngroup.com/articles/progressive-disclosure/
- R32 https://www.nngroup.com/articles/aesthetic-usability-effect/
- R33 https://www.infoq.com/news/2012/05/Aesthetics-Usability (reports the study; the paper itself was blocked)
- R34 https://research.google.com/pubs/archive/38315.pdf
- R35 https://baymard.com/blog/responsive-upscaling
- R36 https://techcommunity.microsoft.com/discussions/sharepoint_general/why-do-modern-pages-leave-so-much-white-space/203119
- R37 https://community.typeform.com/questions/764
- R38 https://m3.material.io/foundations/layout/canonical-layouts/overview
- R39 https://m3.material.io/foundations/layout/canonical-layouts/supporting-pane and https://m3.material.io/components/buttons/guidelines
- R40 https://m3.material.io/foundations/layout/applying-layout/expanded
- R41 https://m3.material.io/foundations/layout/applying-layout/large-extra-large
- R42 https://developer.apple.com/design/human-interface-guidelines/toolbars
- R43 https://developer.apple.com/design/human-interface-guidelines/buttons
- R44 https://developer.apple.com/design/human-interface-guidelines/split-views
- R45 https://developer.apple.com/design/human-interface-guidelines/layout
- R46 https://learn.microsoft.com/en-us/windows/apps/design/controls/command-bar
- R47 https://learn.microsoft.com/en-us/windows/apps/design/controls/list-details
- R48 https://learn.microsoft.com/en-us/windows/apps/design/controls/forms
- R49 https://carbondesignsystem.com/components/button/usage/
- R50 https://design-system.service.gov.uk/components/button/
- R51 https://atlassian.design/components/page-header/usage
- R52 https://shopify.dev/docs/api/app-home/latest/web-components/layout-and-structure/page.md
- R53 https://shopify.dev/docs/api/app-home/patterns/templates/details
- R54 https://shopify.dev/docs/apps/design/layout
- R55 https://unpkg.com/@shopify/polaris@4.6.1/docs/components/Layout/README.md (old version, for the ⅔ + ⅓ rule)
- R56 https://surveysparrow.com/blog/how-to-create-a-quiz-in-kahoot/ (third party, screenshots)
- R57 https://help.mentimeter.com/en/articles/375437-create-an-interactive-menti
- R58 https://www.mentimeter.com/blog/menti-news/changes-in-the-editor-december-2023
- R59 https://community.slido.com/new-slido-interface-125/slido-has-a-new-look-introducing-our-improved-interface-4104
- R60 https://community.slido.com/new-slido-interface-125/new-slido-interface-faqs-3899
- R61 https://community.typeform.com/articles/138
- R62 https://community.typeform.com/typeform-updates-24/typeform-is-getting-a-glow-up-12822
- R63 https://ahaslides.com/blog/new-presentation-editor-interface/
- R64 https://support.microsoft.com/en-us/powerpoint/show-or-hide-slide-thumbnails
- R65 https://www.saasui.design/pattern/editor/canva (third party, screenshots)
- R66 https://support.google.com/docs/answer/2839737
- R67 https://help.crowdpurr.com/en/articles/10524820-editing-poll-questions-answers
- R68 https://hackernoon.com/surveyjs-improved-form-builder-usability-first-half-of-2018-3373f8577af3
- R69 https://www.capterra.com/p/207437/Quizizz/reviews/
- R70 https://ux.stackexchange.com/questions/8569
- R71 https://ux.stackexchange.com/questions/108083
- R72 https://ux.stackexchange.com/questions/15315
- R73 https://ux.stackexchange.com/questions/94205
- R74 https://www.nngroup.com/articles/empty-state-interface-design/
- R75 https://carbondesignsystem.com/patterns/empty-states-pattern/

Snippets only [S]:

- SAP action placement: https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/action-placement
- Hick's law critique: https://core.ac.uk/download/362232415.pdf
- Scheibehenne et al. 2010 meta-analysis: https://edoc.unibas.ch/48789
