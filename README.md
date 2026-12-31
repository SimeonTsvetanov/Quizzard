<div align="center">

<img src="brand/quizzard-logo.svg" alt="Quizmage wizard logo" width="140" height="140" />

# Quizmage

### The Quiz Toolkit

Quizmage (formerly Quizzard) is a free pub quiz toolkit by Simeon Tsvetanov: quiz maker, random team generator, score keeper and answer sheet. No account, works offline.<br />
Free tools for pub quizzes and game nights — a **quiz maker** that plays on a big screen (write the quiz yourself or let your own AI assistant write it), **random teams**, a **score keeper** and a **team answer sheet**.<br />
Works offline, needs no account, and everything you enter stays on your device unless you share it or play online. In English, Bulgarian and German (beta).<br />
Quizmage was called Quizzard until December 2026: the repository, the package names and the keys of the saved data keep that name.

<p>
  <a href="https://quizmage.com/"><img src="https://img.shields.io/badge/Open_the_app-00804F?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open the app" /></a>
</p>

<p>
  <a href="https://github.com/SimeonTsvetanov/Quizzard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/SimeonTsvetanov/Quizzard/ci.yml?branch=main&style=flat-square&label=tests&logo=github" alt="Test status" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/package-json/v/SimeonTsvetanov/Quizzard?style=flat-square&label=version&color=00804F" alt="Version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-00804F?style=flat-square" alt="MIT licence" /></a>
  <img src="https://img.shields.io/badge/PWA-installable-00804F?style=flat-square&logo=pwa&logoColor=white" alt="Installable web app" />
  <img src="https://img.shields.io/badge/offline-yes-00804F?style=flat-square" alt="Works offline" />
  <img src="https://img.shields.io/badge/languages-EN_%C2%B7_BG_%C2%B7_DE_beta-00804F?style=flat-square" alt="English, Bulgarian and German (beta)" />
</p>

<a href="https://quizmage.com/">App</a> ·
<a href="docs/index.md">User guide</a> ·
<a href="CHANGELOG.md">What changed</a> ·
<a href="https://github.com/SimeonTsvetanov/Quizzard/issues/new">Report a problem</a>

<br /><br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png" />
  <img src="docs/images/home-light.png" alt="Quizmage home screen: Quizzes as a large card, smaller cards for Teams, Scores and Answer sheet, and the line Free · No account · Works offline" width="300" />
</picture>

</div>

## What is in the toolkit

<table>
<tr>
<td width="33%" valign="top" align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/teams-result-dark.png" />
  <img src="docs/images/teams-result-light.png" alt="Teams tool showing two random teams made from a list of names" width="240" />
</picture>

### Teams

Paste the names, pick how many teams, tap once. Every split is equally likely and team sizes differ by at most one. Copy or share the result to any chat.

</td>
<td width="33%" valign="top" align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/scores-game-dark.png" />
  <img src="docs/images/scores-game-light.png" alt="Scores tool with players, their points and a leaderboard with medals" width="240" />
</picture>

### Scores

Keep score for any game: add players, tap + or −, or add any amount. A leaderboard with medals, a history of every change, a colour for each player's name, and a shareable result.

</td>
<td width="33%" valign="top" align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/answer-sheet-dark.png" />
  <img src="docs/images/answer-sheet-light.png" alt="Answer sheet tool with a round of answers marked right or wrong and the running total" width="240" />
</picture>

### Answer sheet

Your team's sheet at a pub quiz, instead of paper. Write the answers of each round, tap ✓ or ✗ when they are read out, and see the round and the total at once.

</td>
</tr>
</table>

### Quizzes

Create and play quizzes: build your own quiz night — by hand or with your own AI assistant — and run it from the same app. With no quizzes yet, **Play a sample quiz** opens one on the stage at once (two in English, two in Bulgarian, two in German; **Make my own copy** lets you change it).

- **Make it:** on a computer everything is on one screen: the rounds and questions at the left, the question you write in the middle, its slide at the right; on a phone it goes step by step. Rounds and questions with open, multiple-choice, true/false or number answers; pictures, audio and video; cut and shrink a clip on the device while you add it; a picture or a clip shown with the answer; music under the questions — one song each, a whole folder handed out over the quiz, or **Use Quizmage's music**: 60 free CC0 songs from the Free Music Archive, downloaded only when you press it (about half a megabyte a song), a different song for every question, cut to its time, title, artist and licence shown in the question; when a question or a break lasts longer than its song, the next song follows, never the same one twice in a row; time and points per round or per question; a live preview of every slide. The eye over the list hides the questions from people who look at your screen; on a phone they start hidden.
- **Or let AI write it:** **Make a quiz with AI** starts with a topic, who plays and one button; difficulty, the quiz's language (English, Bulgarian or German), rounds, questions, time, points, kinds of answer and special rounds are under **More options**. Pick ChatGPT, Gemini, Claude or another assistant once; one press (**Copy and open ChatGPT**, for example) copies the instructions and opens it, and you paste its answer back with one press. Quizmage checks the answer, lists what must be fixed in words you can copy back to the assistant, and makes the quiz in the language chosen in the form; numbers are read the way that language writes them. **Pictures from free sources** is ticked from the start: with two or more standard rounds, one of them is all picture questions and about one in four of the other questions gets a picture too. The assistant opens no web page: it only names what a picture shows — a Wikipedia article's title (English Wikipedia; Bulgarian or German by the article's address), a country's flag by its code, an article's flag, logo, coat of arms or map, or a painting of the Art Institute of Chicago — and the instructions tell it which way fits. Quizmage downloads each picture itself from free sources only (Wikimedia Commons through Wikipedia and Wikidata, FlagCDN, the Art Institute of Chicago), sends back what it cannot find, and keeps the author and licence in the question's editor; the slide shows the picture alone. Album covers, film posters and most modern logos are not free — add your own with **Choose a picture**. In a quiz, **Write rounds with AI** and **Write questions with AI** add to what you have (**Undo** takes them away), and **Check the answers with AI** lists the answers your assistant doubts. On Android, with Quizmage installed, **Share** the assistant's answer to Quizmage. Quizmage sends nothing to any AI service: you carry the text.
- **Round kinds:** *Standard*, *Golden pyramid* (4 questions that ask for 1, 2, 3 and 4 answers — 10 points), *Safe* (5 one-digit answers that open a vault, with a bonus for the full code), *Make the quizmaster laugh* (one ready-made screen: every team tells a joke; the two funniest score) and *Free game* (your own task — draw, build, sing — with a timer and points).
- **Play it:** a calm stage for the big screen, dark or light as your theme, where long texts are drawn smaller so nothing on a slide overlaps; a timer, the answers of each round — one by one or all at once, as the round is set — points entry (one column of teams, two from seven teams on a wide screen; a long team name is drawn smaller so it shows in full), standings and a break with music; questions that follow by themselves, clips that start with their timer; an audience window with a host panel beside it (timer, break, scores, your notes); the stage in English, Bulgarian or German, whatever the quiz's language.
- **Play it alone:** keep one team, or select **Play alone** on **Teams**. Select your answer on the slide, or type it when the question asks for a written one; after each round you mark every typed answer ✓ or ✗, the answers you selected are scored for you, and the game ends with "X of Y points". It works in the exported quiz file too.
- **Play online (Beta):** the teams answer on their own phones. **Play online** on **Teams** opens a room with a PIN and a QR code, and **Share** or **Copy invitation** sends it as a link; a team scans the code, opens the link, or presses **Join a game (Beta)** in **Quizzes**, picks a name and a hero, and gets every question on its phone. Tapped answers are scored, you mark the typed ones, a team can change its answers until you close the round, and the phones follow the whole show. Up to 13 teams, no account; it needs internet. Up to 90 rooms a day (10 from one internet address); a room is deleted 30 minutes after the game, at the latest 10 hours after it opened.
- **Tiebreak questions:** when two or more teams finish level on first place, a shootout settles it. In the creator, **Add tiebreak questions** adds a set that stays apart from the rounds (three to start with, up to 50, no points); a new answer kind, **Number**, reads what you type in the app's language. **Make a quiz with AI** always asks for 5; **Add a round with AI** adds 3 more after the quiz's own each time, and **Write tiebreak questions with AI** asks for them alone, at any time. On the stage, **Tiebreak!** opens and only the level teams play one question at a time: the host types each team's number, and the closest wins — the first team to win a question alone wins the quiz; from three teams, a team that misses while others score is out. The heroes march to a chalk line and react to every result. **Skip to the tie screen** leaves the shootout, and a shootout that uses up its questions ends on **A tie for first place**.
- **Heroes on stage:** every team gets a hero — Quizmage, B1, B2, B3, Resident, Farty, Horny, Stichy, MonkY, MishiMaus, Drago, Presteak or Bóbr Curvy — drawn at random and named after it. After each round the heroes act out the standings on a podium (they push each other off their places or take them by magic, and the points a team gained pop up over its hero), face each other in a tie, and play an award ceremony with a cup and confetti at the end. Tap a team's hero to choose another; **Heroes** at the top of **Teams** — or **Heroes on stage** in the player's menu, the same setting — turns them off. They also play in the audience window and in the exported file, offline, and stand still when your device asks for reduced motion.
- **Take it with you:** export the quiz as one HTML file that plays offline in any browser, or save it as a quiz file to move it to another device.

## Why people use it

| | |
|---|---|
| **Free** | No price, no ads, no "pro" tier. Open source under MIT. |
| **Private** | No account, no cookies, no tracking of people; page openings are counted without knowing whose they are, and Settings turns it off. What you type never leaves the browser unless you share it yourself or play a quiz online. |
| **Offline** | After the first visit it works without a connection — also in a basement pub. |
| **An app, not a web page** | Install it on Android, iPhone or a computer; each tool is one screen made for a phone held in one hand. |
| **Three languages** | English, Bulgarian and German (beta), switched in Settings. Each has its own address: `quizmage.com`, `quizmage.com/bg/` and `quizmage.com/de/`. |
| **Light and dark** | Follows the device, or pick one. |

## Use it

<!-- forge:usage:start -->
- **Browser:** https://quizmage.com/
- **For AI agents:** [llms.txt](https://quizmage.com/llms.txt) · [llms-full.txt](https://quizmage.com/llms-full.txt)
<!-- forge:usage:end -->

**A page for each tool:** [Pub quiz maker](https://quizmage.com/quiz-maker/) · [Random team generator](https://quizmage.com/team-generator/) · [Score keeper](https://quizmage.com/score-keeper/) · [Quiz answer sheet](https://quizmage.com/answer-sheet/). Each says what the tool does, how to use it and its limits, with a button that opens the tool. The Bulgarian pages start with `quizmage.com/bg/` and the German ones with `quizmage.com/de/`.

**Install it as an app**

- **Android / Chrome / Edge:** open the menu and choose **Install app**.
- **iPhone / iPad:** tap Share, then **Add to Home Screen**.
- **Computer:** use the install icon in the address bar.

Long-press the installed icon to jump straight to Teams, Scores, Answer sheet or Quizzes.

## Guide

The user guide lives in [`docs/`](docs/index.md) and is mirrored to the [Wiki](https://github.com/SimeonTsvetanov/Quizzard/wiki) every time it changes.

- [Make random teams](docs/how-to/make-teams.md)
- [Keep score](docs/how-to/keep-score.md)
- [Use the answer sheet](docs/how-to/use-the-answer-sheet.md)
- [Make a quiz](docs/how-to/make-a-quiz.md) — by hand or with your own AI assistant
- [Play a quiz](docs/how-to/play-a-quiz.md)
- [Play a quiz alone](docs/how-to/play-a-quiz-alone.md)
- [Play online](docs/how-to/play-online.md) — the teams answer on their own phones (Beta)
- [Install the app](docs/how-to/install-the-app.md)
- [Change the language and theme](docs/how-to/change-language-and-theme.md)
- [Back up and move your data](docs/how-to/back-up-and-move-your-data.md) — also from the old Quizzard address
- [Settings](docs/reference/settings.md) · [Limits](docs/reference/limits.md) · [Heroes](docs/reference/heroes.md) · [Tiebreak questions](docs/reference/tiebreak.md) · [Pictures for a quiz made with AI](docs/reference/ai-pictures.md) · [Privacy and your data](docs/about/privacy-and-data.md)

## How it is built

One installable web app (the *shell*) that hosts small tools (*mini-apps*) behind a tiny contract: each tool exports `mount(element, context)` and gets the shell's language, theme, messages, sharing and its own storage area. A tool's code is downloaded only when it is opened, then kept for offline use.

```mermaid
flowchart LR
  subgraph Shell["Shell — no framework"]
    Home["Home · menu · Help · Settings"]
    SW["Service worker · offline"]
  end
  Home -->|"#/teams"| Teams["Teams<br/>plain TypeScript"]
  Home -->|"#/scores"| Scores["Scores<br/>React"]
  Home -->|"#/sheet"| Sheet["Answer sheet<br/>plain TypeScript"]
  Home -->|"#/quiz"| Quiz["Quizzes<br/>plain TypeScript"]
  Teams --- T[("quizzard-teams")]
  Scores --- S[("quizzard-scores")]
  Sheet --- A[("quizzard-sheet")]
  Quiz --- Q[("quizzard-quiz<br/>IndexedDB")]
  Quiz -->|export| File["one HTML file<br/>plays offline"]
  Quiz -.->|"Play online"| Rooms["Room server<br/>rooms.quizmage.com"]
  Quiz -.->|"pictures an AI answer names"| Pictures["Wikipedia · Wikidata → Wikimedia Commons<br/>FlagCDN · Art Institute of Chicago"]
```

- **TypeScript, strict.** Vite, pnpm workspace, hosted on GitHub Pages. The app needs no backend; a small server (`services/rooms`, a Cloudflare Worker) runs the rooms of **Play online** and counts opened pages.
- **One address per language.** English at `/`, Bulgarian at `/bg/`, German at `/de/`, each with its own static page and a page for each tool, all written by the build from the one `app/index.html`. The address decides the language.
- **Each tool owns its data.** Separate storage areas in the browser; Settings shows, exports, imports and clears them per tool.
- **Tested where it matters.** Every push runs the unit tests of what it changed and 11 key browser tests, on a computer and a phone size, before it goes live. The whole suite, on Chromium, Firefox and WebKit, runs on pull requests and on demand.
- **Accessible by default.** WCAG 2.2 AA checks run in the browser tests; 44 px touch targets; keyboard and screen-reader paths.
- **Strict Content Security Policy,** pinned GitHub Actions, CodeQL, and a supply-chain policy for dependencies.

```
app/              the shell: Home, menu, dialogs, router, service worker
packages/core/    the mini-app contract, registry and route parser (pure logic)
miniapps/teams/   Teams        miniapps/scores/   Scores        miniapps/sheet/   Answer sheet
miniapps/quiz/    Quizzes (the quiz creator): core (model, round and question kinds), player (the stage, also the exported file), miniapp (editor), online (Play online)
services/         the servers on Cloudflare Workers: rooms (Play online, the visit count), agents (a relay, in test)
content/legal/    Terms, Privacy and the other policy texts
docs/             user guide (mirrored to the Wiki) + SPEC, PLAN, DECISIONS
tests/e2e/        browser tests of the shell and of each tool
```

More detail: [ARCHITECTURE](docs/ARCHITECTURE.md) · [SPEC](docs/SPEC.md) · [DECISIONS](docs/DECISIONS.md) · [Mascot format](docs/quiz-creator/MASCOT-FORMAT.md) · Ideas: [VISION](docs/VISION.md) (an idea, not a plan).

## Development

```bash
pnpm install
pnpm dev        # http://localhost:5173/
pnpm verify     # generate + lint + typecheck + unit tests of what changed + docs check + build + size budgets
pnpm verify:all # the same with every unit test and the mascot check
pnpm e2e        # browser tests against the production build
```

Node 24 and pnpm (via Corepack). Contributor notes for people and coding agents are in [AGENTS.md](AGENTS.md).

## Privacy

Runs in your browser — what you enter never leaves your device unless you share it yourself or play a quiz online. No accounts, no cookies, no tracking of people; page openings are counted without knowing whose they are.
**Make a quiz with AI** contacts no AI service: you copy the instructions to your assistant and paste its answer back. Only the pictures that answer names are downloaded, from free sources: Wikimedia (Wikipedia, Wikidata, Commons), FlagCDN and the Art Institute of Chicago.
The site is hosted on GitHub Pages; Cloudflare runs the name `quizmage.com`.
Details: [Privacy](https://quizmage.com/privacy/) · [Security policy](SECURITY.md).

## Support

Free and open source. If it helped your quiz night, you can [buy me a coffee ☕](https://buymeacoffee.com/simeontsvetanov).

## Licence

MIT — see [LICENSE](LICENSE). Made by [Simeon Tsvetanov](https://github.com/SimeonTsvetanov) in Bulgaria.
