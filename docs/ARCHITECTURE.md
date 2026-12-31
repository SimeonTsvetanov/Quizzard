# Architecture — Quizmage

How the app is put together today (2026-12-27). Why it is so: [DECISIONS.md](DECISIONS.md). How it was first planned:
[PLAN.md](PLAN.md). The folder tree is in the repo's README and `AGENTS.md`.

## The parts
| Part | Where | What it does |
|---|---|---|
| Shell | `app/` | Home, menu, Settings, Help, languages, install and updates. No framework, strict TypeScript, Vite |
| Shell logic | `packages/core` | The mini-app contract, the registry check, the hash routes. Pure, no DOM |
| Teams | `miniapps/teams` | Random teams |
| Scores | `miniapps/scores` | Score keeper; React and Tailwind, only inside its own files |
| Answer sheet | `miniapps/sheet` | A team's own answers and points |
| Quizzes | `miniapps/quiz` | The quiz creator and player (below) |
| Room server | `services/rooms` | Play online: `rooms.quizmage.com`, a Cloudflare Worker with Durable Objects; also the site's visit count (`POST /visit`, Workers Analytics Engine) |
| Assistant relay | `services/agents` | Connect an assistant, a beta behind a hidden switch: `agents.quizmage.com`, a Cloudflare Worker |

The site itself is static files on GitHub Pages. Everything except the things in "What needs a connection" works without a server.

## A mini-app
- The shell knows a mini-app only by its contract (`packages/core/src/contract.ts`): `mount`, `unmount`, `meta`, help. The one
  list of them is `app/src/miniapps/registry.ts`.
- Each one is loaded when it is opened, and its files are kept for offline use. Its CSS is scoped at build time
  (`app/build/miniapp-css.ts`), so it cannot change the shell or another mini-app.
- It never touches `<html>`, `<body>`, the title or the service worker; theme, language and messages come from the shell.
- Routes: `#/`, `#/teams`, `#/scores`, `#/sheet`, `#/quiz`. The phone of a team in an online game has a small page of its
  own, `/join/`.

## Inside Quizzes (`miniapps/quiz/packages`)
| Package | What |
|---|---|
| `core` | The quiz model, kinds of round, question and answer, limits, migrations, the file format. Pure |
| `player` | The stage and its game (a state machine); also built into the one-file exported quiz |
| `miniapp` | The library and the editor; on a computer both are one screen (`screens/workspace/`, [WORKSPACE.md](quiz-creator/WORKSPACE.md)) |
| `online-core` | Play online's messages, limits and room rules, shared by the site and the room server. Pure |
| `online` | Play online in the app: the host's side and the team's phone |
| `agent-tools`, `agent-link` | The assistant beta: the list of tools, and the link to the relay |

## Data
- Settings, teams, scores and answers: `localStorage`, under a prefix of each tool (`quizzard:v1:*`, `quizzard-teams:v1:*`,
  `quizzard-scores:v1:*`, `quizzard-sheet:v1:*`).
- Quizzes with their pictures, audio and video: IndexedDB `quizzard-quiz`. A quiz moves between devices only as a file
  ([FORMAT.md](quiz-creator/FORMAT.md)).
- The id `quizzard` in keys, packages and the repo's name is the app's name until 0.54.0 and stays: a new one would lose saved data.

## What needs a connection
The first visit and updates; the pictures an AI answer names (Wikimedia, FlagCDN, Art Institute of Chicago); downloading Quizmage's
own music; Play online; the assistant beta. What each one sends is in `content/legal/privacy.md`.

## Generated, never edited by hand
`pnpm generate` writes the texts for search and AI readers, the policy pages, the tokens and the licences from `app.config*.ts`,
`content/` and `design/tokens.css`. The build writes one HTML page a language from one template (`app/build/language-pages.ts`).
The GitHub wiki is written from the user guide in `docs/` at every push to `main` (`.github/workflows/docs-wiki.yml`).

## From a push to the site
A push to `main` runs `verify` (lint, types, the unit tests of the change, docs, build, sizes) and 11 key browser tests, then
deploys. The two servers have workflows of their own and are deployed only on purpose (`services/*/README.md`).
