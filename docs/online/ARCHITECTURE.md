# Play online — ARCHITECTURE

> The design before the build, kept for its reasons. Built and public since 0.68.0; where it differs, the code and DECISIONS win. The servers as they run: `services/rooms/README.md`.

How SPEC.md and PLAN.md are built into this repo. Read at `cc17bd9` on 2026-12-15; nothing was built, installed or run. `path:line` = read and checked; "not verified" = not read, or not provable by reading; "ON-03" after a Cloudflare name = beyond STACK.md, to check in that task. `P/` = `miniapps/quiz/packages/player/`, `C/` = `miniapps/quiz/packages/core/`, `M/` = `miniapps/quiz/packages/miniapp/`.

## 1. Packages and folders

| New | What | May import | Never |
|---|---|---|---|
| `miniapps/quiz/packages/online-core` (`@simeonts/quizzard-quiz-online-core`) | Pure: protocol types and guards, limits, `phoneQuestion`, `isGivenFor`, `groupAnswers`, PIN / token / name rules, `roomStep`, the client models, `ONLINE_MARK` | `@simeonts/quizzard-quiz-core/play` | DOM, `WebSocket`, `fetch`, `crypto`, `Date.now` (random bytes and the clock are arguments) |
| `miniapps/quiz/packages/online` (`…-quiz-online`; exports `./link`, `./host`, `./phone`) | `link/`: `socketTransport`, reconnect. `host/`: the player extension, the online reducer, lobby / stage / marking views, own i18n. `phone/`: the join page's screens and pads, own i18n | online-core; `host/` also the player (`.` and the new `./kit`); `phone/` only the player's `./mascots` and the new `./hero-stills` | `phone/` → the player's root, `./kit`, `./heroes`; browser storage outside `phone/storage.ts` |
| `app/join/index.html`, `app/src/join/main.ts`, `app/vite.join.config.ts` | The `/join` page's own entry, as `/mascots` has (`app/vite.mascots.config.ts`) | `…-quiz-online/phone`, the tokens | the shell, `pwa.ts` |
| `services/rooms` (`quizmage-rooms`, private) | Worker, Durable Objects `Room` and `Gate`, `wrangler.jsonc`, own `vitest.config.ts` | online-core | everything else of ours |
| `M/src/play/online-offer.ts`, `host-slot.ts` | The switch, the button, the player's hooks until the host is there, the lazy `import()` of `online-host.ts` | player types | — |
| `M/src/play/online-host.ts` | The online host's chunk (`assets/miniapp-quiz-online-host-*.js`, not precached until ON-10): `…/host` built with the creator's words and helpers | `…/host`, the player's kit | — |

Shared configuration, each change an addition:
- **`pnpm-workspace.yaml`** lists `miniapps/*/packages/{core,miniapp,player}` only: add `miniapps/*/packages/online-core`, `miniapps/*/packages/online`, `services/*`. `allowBuilds` (esbuild, sharp) is not changed by a builder: `workerd` 1.20261208.1 (Apache-2.0) has `postinstall: node install.js` and its binaries as optional `@cloudflare/workerd-<platform>` packages — decision D2.
- **Dependencies**, dev only, in `services/rooms` only: `wrangler` 4.173.1 (MIT OR Apache-2.0; `wrangler dev`, deploy, types) and `@cloudflare/vitest-plugin` 1.11.3 (MIT; peer Vitest `^4.1.0 || ^5.0.0`; tests in workerd); transitive `miniflare` 5.20261208.1 (MIT), `esbuild` 0.28.2. Nothing is added to the browser or the Worker: guards are written by hand as `P/src/channel.ts:65-83` does; the QR code is `packages/core/src/qr/`. Whether `trustPolicy` / `blockExoticSubdeps` accept wrangler's tree: not verified (the first `pnpm i` of ON-03a).
- **`tsconfig.json`**: references for `online-core` and `online` (they extend `miniapps/quiz/tsconfig.base.json`). `services/rooms` has its own `tsconfig.json` and `typecheck` script (`wrangler types` under `tsc -b` / TS 7: not verified, STACK:179), no root reference, and **no `build` script** — `pnpm verify` runs `pnpm -r build` (`package.json`).
- **`vitest.config.ts`**: its include `miniapps/*/packages/*/test/**/*.test.ts` already matches both packages; `online-core/src/**` joins the coverage list (90 % lines). The Worker's tests are a Vitest project of their own (`pnpm rooms:test`).
- **`eslint.config.js`**: one block per row of the table (pattern: lines 80, 88); the player's list (line 92) gains "never an online package"; the mini-app's (line 88) gains `…-quiz-online/host` = only from `src/play/**`; `services/rooms/**` gets `no-console` except `src/log.ts`.
- **`packages/core/package.json:13`** exports `.` only and `src/index.ts` does not re-export `qr/`: ON-05b adds the export `./qr`.

## 2. The seam in the player

One optional object, `PlayerOptions.extension`; every use sits behind a constant that the template's build sets to `false`.

```ts
// P/src/game/extensible.ts (new). P/build.ts adds `define: { __QP_STANDALONE__: "true" }` to bundle() (P/build.ts:142)
declare const __QP_STANDALONE__: boolean | undefined;
export const EXTENSIBLE = typeof __QP_STANDALONE__ === "undefined";
// P/src/extension.ts (new, types only)
export type Step = (state: GameState, action: GameAction, kinds?: Kinds, quiz?: SoloQuiz) => GameState;
export interface ExtensionHost { getState(): GameState; adopt(state: GameState): void; dispatch(action: GameAction): void; onChange(listener: (now: GameState, before: GameState) => void): () => void }
export interface PlayerExtension {
  step?(inner: Step): Step;                                    // wraps the reducer called at player-session.ts:101
  views?(views: Registry<ViewEntry>): Registry<ViewEntry>;     // wraps `views: createViews()` (env.ts:90)
  saved?: { write(state: GameState): Record<string, unknown>; read(state: GameState, saved: unknown): GameState };
  teamsActions?(context: ViewContext): readonly HTMLElement[]; // appended to `.qp-teams-actions`
  face?(state: GameState): { icon: StageIcon; text: string; off?: boolean } | null;  // the bar's main button
  attach?(host: ExtensionHost): () => void;                    // once the session exists; returns its cleanup
}
```

| Existing file | Added — inert without `extension`, dead code when `EXTENSIBLE` is false | Task |
|---|---|---|
| `P/src/player-types.ts:23` | `readonly extension?: PlayerExtension` | ON-04a |
| `P/src/game/state.ts:136,255` | `readonly online?: { readonly v: 1 }` (the online package narrows it); `isSolo(state: Pick<GameState, "teams" \| "online">)` = `teams.length === 1 && !(EXTENSIBLE && state.online !== undefined)` | ON-04a |
| `P/src/player-session.ts:65,90,99` | `save`: `...extension.saved.write(state)` beside `music`; `adopt`: tells the `onChange` listeners; `move`: calls `session.step` (= `extension.step(step)`, else `step`) | ON-04a |
| `P/src/player-solo.ts:31` | `firstGame`: `extension.saved.read(restored, saved)` after `restore` | ON-04a |
| `P/src/env.ts:79,90`, `P/src/views/context.ts` | `EnvOptions.extension?` → `PlayEnv.extension?`; `views: extension.views(createViews())` | ON-04a |
| `P/src/player.ts:59-70` | hands `extension` to `createEnv`, builds `session.step`, calls `attach` and keeps its cleanup | ON-04a |
| `P/src/views/teams.ts:104-118` | `row.append(...env.extension.teamsActions(context))` after "Play alone" | ON-04a |
| `P/src/ui/bar.ts:87` | `face()` is asked first; else today's `primaryFace`, whose label union (`P/src/ui/primary-face.ts:10`) is not widened | ON-04a |
| `P/src/audience.ts:20,130` | `AudienceOptions.extension?` — only `views` is used (lobby, "who answered", "checking") | ON-04a |
| `P/src/kit.ts` (new), `P/package.json` export `./kit` | Re-exports for `online/host`: `withLocks`, `withSoloPoints`, `soloMark`, `scoreIndex` (`P/src/game/solo-step.ts:32,129,190,60`), `cleanGiven`, `soloQuiz`, `withSolo` (`game/solo.ts:101,30,191`), `takesAnswer`, `unmarkedHere` (`game/solo-screen.ts:37,63`), `h`, `icon`, `pillButton` (`views/parts.ts:139`), `barButton`, `confirmDialog`, `heroHead`, types | ON-04a |
| `P/build.ts:142,171` | The `define`; `checkSplit` also throws when the script contains `"quizzard-online"` or `"teamsActions"` | ON-04a |
| `M/src/play/run.ts:27`, `M/src/play/audience.ts` | `extension: onlineOffer(context, …)`, only when the switch is on | ON-05a |
| `app.config.ts:367`, `app/vite.config.ts:100,347` | `csp.connect` gains the room's origin; `appHtml("join")`; `globIgnores` gains `"join/**"` | ON-05a, ON-06a |
| `C/src/solo.ts:75`, `C/src/play.ts` | `export` for `folded` (in every bundle already, through `judge`) | ON-02b |

**Cost.** Export template: **0 bytes** expected — `EXTENSIBLE` folds to `false` under the present terser options (`P/build.ts:143`), every hook is then unreachable, the type field costs nothing. Not verified by a build: ON-04a's done-when is `dist/template.html` before and after (the same bytes; or the same length ± a few bytes of renamed variables and no new identifier), and the build check keeps it so. Hosted player: about 350–450 bytes minified, 200–250 gzip (estimate), in the lazy Play chunk (`M/src/screens/play.ts` → `import("../play/run.ts")`), so the quiz's first open (75 KB, `scripts/size-check.ts:44`) and Home (65, `:27`) do not move. `online-offer.ts` (about 0.6 KB gzip, estimate) is in the Play chunk too; `…/host` is its own chunk (`M/src/play/online-host.ts`), fetched on the tap — or before `createPlayer` when the saved game has an `online` key; offline it cannot come (the service worker leaves it out until ON-10, `scripts/precache-online.ts`): after `HOST_WAIT_MS` at most the saved game opens as the game by hand, with the offline note. That chunk reaches the quiz core through its main entry (`format.ts`) and the slide's code through the render entry (the kit's `h` and `icon`), as the creator's first open does: the bundler groups modules by the entries that reach them, so a lazy chunk that reaches only part of an eager chunk cuts it in two (measured: 73.7 → 74.7 KB gzip, three more chunks in the first open). **No `GameAction` is added**: `HANDLERS` is exhaustive (`P/src/game/step.ts:119`), so a new type would put a handler into the template.

## 3. The game model (ON-04)

Today `isSolo` is `teams.length === 1` (`P/src/game/state.ts:255`; 47 uses in 18 source files, by grep) and `state.solo` holds answers, marks, item marks, locks, `byHand` and `closed`, by question or round id, for `teams[0]`. **New: one solo sheet per team inside the optional `online` field; `state.solo` is untouched.**

```ts
// online/src/host/game/online.ts
export interface Online { readonly v: 1; readonly pin: string; readonly joinUrl: string; readonly lang: Lang; readonly link: "on" | "away";
  readonly phase: "lobby" | "play" | "open" | "locking" | "revealed";
  readonly lobby: readonly { readonly seat: number; readonly name: string; readonly hero: string }[];   // the teams before Start
  readonly seats: Readonly<Record<string, number>>;    // team id → seat
  readonly sheets: Readonly<Record<string, Solo>>;     // team id → answers, marks, itemMarks, locked, byHand, closed
  readonly open?: { readonly q: string; readonly answered: readonly string[] };   // team ids — never what they wrote
  readonly pending?: GameAction }                      // the move that waits for the room's frozen answers
export type OnlineAction =                             // not GameActions: only the online reducer reads them
  | { type: "opened"; pin: string; joinUrl: string } | { type: "seat"; seat: number; name: string; hero: string; state: "in" | "away" | "gone" }
  | { type: "answered"; q: string; seat: number } | { type: "frozen"; q: string; by: Readonly<Record<number, Given>> }
  | { type: "mark"; q: string; teams: readonly string[]; right: boolean; item?: number } | { type: "undoMark" }
  | { type: "link"; link: "on" | "away" } | { type: "byHand" } | { type: "closed" };
export function onlineStep(state: GameState, action: OnlineAction, quiz: SoloQuiz, kinds?: Kinds): GameState;
export function onlineMove(inner: Step): Step;                          // = PlayerExtension.step
export function asTeam(state: GameState, teamId: string): GameState;    // { ...state, teams: [team], solo: sheets[teamId], online: undefined }
export function fold(state: GameState, teamId: string, alone: GameState): GameState;   // alone.solo → sheets[teamId]; alone.scores[round][teamId] → state.scores
```

- **Generalised:** only `isSolo` (signature in §2; calls with `{ teams }` still type-check, so no test changes). Everything else is reused as it is through `asTeam` → the existing function → `fold`: `cleanGiven(question, value, asks)` cleans what a phone sent; `withLocks`; `soloMark`; `withSoloPoints(state, quiz, kinds)` — the one function that turns marks into `scores[round][team]` (it writes for `teams[0]`, `P/src/game/solo-step.ts:92`); under them the core's `judge`, `questionMarks`, `unmarked`, `soloRoundPoints` (`C/src/solo.ts:111`, `C/src/solo-round.ts:54,73,91`), which take a sheet, not a team. Inside `asTeam` the game has one team and no `online`, so `isSolo` is true and the solo code runs unchanged; outside, a one-team online game is not solo and the host's screen never draws answer pads.
- **Unchanged:** `step` and `settleSolo` (`P/src/game/step.ts:166-169`), `soloAnswer`, every solo view, `SAVE_VERSION = 1` (`P/src/game/save.ts:15`).
- **`byHand` per team:** `sheets[teamId].byHand[roundId]`. Alone, `settleSolo` refuses `setScore` on a marks round (`solo-step.ts:241`); online the inner step lets it through (`isSolo` is false) and `onlineMove` then sets that team's `byHand`: its round is no longer recomputed, the other teams' still are (B3).
- **Saved games: no migration.** `toSaved` / `restore` pick fields by name (`game/save.ts:61,141`), so `online` is written and read only through `extension.saved`. A 0.66 save has no `online` and opens as today. A build without the extension drops the key and plays on as a team game with its points — the same state as "play on by hand".
- **Teams:** the lobby keeps the default teams in `state.teams` (`MIN_TEAMS = 1`, `C/src/limits.ts:54`) and draws `online.lobby`; Start runs today's `addTeam { name, hero }` per joined team, then `removeTeam` per default one (`P/src/game/step-teams.ts:29,38`); a late join is `addTeam` plus an empty sheet (B7); rename and remove are today's actions, and `onlineMove` tells the room.
- **One question's points, for the phone:** `soloRoundPoints` of the round with the sheet cut to that question. That round points add up per question in every round kind (pyramid, Safe): not verified — ON-04b writes it as a property test first; if it fails, the core gets `questionPoints` beside `soloRoundPoints`.
- **Order, each commit green:** (1) `extensible.ts`, `extension.ts`, the `online?` field, `isSolo`; (2) the hooks of §2, with a fake extension in new unit tests; (3) `kit.ts` and the build check; (4) the `online` package: `asTeam`, `fold`, `onlineStep`, and the property "a team's online points equal a game alone with the same answers and marks".

## 4. Protocol (ON-02) — `online-core/src/protocol.ts`

```ts
export const PROTOCOL = 1; export const ONLINE_MARK = "quizzard-online";   // every frame: { mark, v, ...message }
export type Seat = number;                                                 // 1…, never used twice in a room
export type RoomState = "lobby" | "idle" | "open" | "locked" | "ended";
export interface PhoneQuestion { id: string; no: number; of: number; text: string; type: Given["type"]; options?: readonly { id: string; text: string }[]; several?: true; asks?: number; unit?: string }
export type Clock = { run: boolean; leftMs: number } | null;               // from the host; the room stamps `ends` with its own clock (O5)
export type Show = { at: "lobby" } | { at: "wait" } | { at: "question"; q: PhoneQuestion; clock: Clock } | { at: "end" };
export interface Result { q: string; right: string; own: Given | null; mark: "right" | "wrong" | "wait"; points: number | null }
export type HostUp = { t: "host"; key: string }                            // the first frame after the upgrade
  | { t: "show"; n: number; show: Show } | { t: "lock"; n: number; q: string } | { t: "result"; n: number; to: Readonly<Record<Seat, Result>> }
  | { t: "seat"; n: number; seat: Seat; name?: string; remove?: true } | { t: "end"; n: number } | { t: "close"; n: number };
export type HostDown = { t: "room"; picture: HostPicture } | { t: "ack"; n: number }
  | { t: "seat"; seat: Seat; name: string; hero: string; state: "in" | "away" | "gone" } | { t: "answered"; q: string; seat: Seat }
  | { t: "answers"; q: string; by: Readonly<Record<Seat, Given>> } | { t: "bye"; why: "expired" | "replaced" | "version" };
export type PhoneUp = { t: "look" }                                        // before joining: is there a room, which heroes are taken
  | { t: "join"; name: string; hero: string } | { t: "back"; seat: Seat; token: string; n: number } | { t: "edit"; name: string; hero: string }
  | { t: "answer"; q: string; n: number; given: Given | null } | { t: "leave" };
export type PhoneDown = { t: "lobby"; lang: Lang; taken: readonly string[]; state: RoomState } | { t: "joined"; seat: Seat; token: string; picture: PhonePicture }
  | { t: "picture"; picture: PhonePicture } | { t: "saved"; q: string; n: number } | { t: "refused"; q: string; n: number; why: "late" | "shape" | "size" }
  | { t: "result"; result: Result } | { t: "bye"; why: "none" | "removed" | "ended" | "expired" | "replaced" | "version" | "busy" };
export interface HostPicture { v: number; state: RoomState; hostN: number; now: number; seats: readonly { seat: Seat; name: string; hero: string; state: "in" | "away" }[];
  open?: { q: string; ends: number | null; answered: readonly Seat[] }; frozen?: { q: string; by: Readonly<Record<Seat, Given>> } }
export interface PhonePicture { v: number; state: RoomState; now: number; lang: Lang; name: string; hero: string; n: number; show: Show; ends: number | null; own?: { q: string; given: Given | null; final: boolean } }
export function readHostUp(raw: unknown): HostUp | null;    // and readHostDown, readPhoneUp, readPhoneDown: allowlist by `t`, every field checked
export function phoneQuestion(placed: PlacedQuestion, asks: number, lang: Lang): PhoneQuestion;
export function isGivenFor(question: PhoneQuestion, given: unknown): given is Given;
export function roomStep(room: RoomData, event: RoomEvent, now: number): { room: RoomData; out: readonly Out[]; store: readonly StoreOp[] };
```

- **Allowlist per role:** a socket is a host or a phone from its first frame (`host` | `look` / `join` / `back`); after that only that role's union is read. Anything else, or a frame over the limit, is dropped and counted; five in a row close the socket.
- **Limits** (`limits.ts`): a frame phone → room 4,096 bytes, host → room 16,384, measured on the string before `JSON.parse`; name ≤ 40 (`TEAM_NAME_MAX`, `P/src/game/state.ts:184`); answer text ≤ 300 (`ANSWER_TEXT_MAX`, `C/src/limits.ts:17`); `list` items ≤ the open question's `asks`; `choice` ids ⊂ the options shown; `digit` 0–9; 13 seats in play (`MAX_TEAMS`; 12 until 0.77.0); a phone socket 20 frames per 10 s, counted in its attachment (O9).
- **Version (B5):** the frame's `v`. The room keeps the host's from creation; every end speaks `PROTOCOL` and `PROTOCOL − 1`. A phone older than both gets `bye version` at `look`, before it has a seat: the page reloads once (a `sessionStorage` flag, `location.replace` with `?v=`) and joins. A phone newer than the room speaks the room's version.
- **Running numbers, whole picture (B4):** a phone numbers its answers (`n`, per seat); the room applies an `n` above the seat's and answers `saved { q, n }` for exactly that one. The host numbers its frames; the room applies `hostN + 1`, else answers `room` with the whole `HostPicture`. Every (re)connection — `host`, `back`, `joined` — gets a whole picture, never a patch; a phone that comes `back` holding a higher `n` than the picture's sends that answer again.
- **A question as a phone sees it:** number, text, type, option ids and texts, `several` (a choice with more than one right option — never which; ON-06c), `asks`, a number's unit. Stripped: `correct`, accepted texts, the number and its tolerance, a list's items, the note, every media reference (O3: media stay on the big screen). Property: `JSON.stringify` of every frame a phone can get before `result` contains no right answer of the quiz.
- **Three answer states:** *sending* = sent, no `saved` for that `n` yet; *saved* = `saved` for that `n`; *final* = the room is `locked`, or the room's clock has passed `ends`; in a declared round with `soft` only the lock with `last` makes the round's answers final, `ends` does not. Late (after that) → `refused late`, and the phone shows the saved answer that counts (P5b). A phone counts down with `ends − now` of the picture plus its own elapsed time, never its wall clock.
- **PIN:** six random digits (`pinFrom(bytes)`, rejection sampling); the Worker draws, the `Room` of that name says whether it is free; five tries. **Host key, seat token:** 16 random bytes, base64url; the room stores their SHA-256. The key lives in the host's saved game only (`extension.saved`), not in `GameState`, which goes whole to the audience window (`P/src/channel.ts:62,69`). The token lives in the phone's `localStorage`, one key `quizzard:v1:join` = `{ pin, seat, token, until }`, deleted at `bye` or after `until` (a fact for the privacy text, ON-09). `back` with a live token replaces the older socket (`bye replaced`); a removed seat's token is dead; a name given twice gets a number (`uniqueName`, B7).
- **Room states:** `lobby → idle → open → locked → idle … → ended`. `show question` opens, the host's `lock` freezes, the next `show` returns to `idle`, `end` leaves thirty minutes; ten hours after creation the room is gone whatever its state (O7). **The questions of an opening are fixed (2026-12-26):** a `show` of the question the room is open or locked on changes the clock and the paused mark only — its `q` and `more` stay as they were opened, so every confirmed answer is frozen at the lock; the host keeps the same list with its open question (`OpenQuestion.more`) and never reads it off the teams' sheets, which the time running out makes final before the room has frozen anything. **A declared round (2026-12-27; EARLIER-ANSWERS §2; `online.earlierAnswers` in `app.config.ts` turns it off):** a `show` with `round` keeps one opening for the round's questions; every `lock` gathers all of their answers, each with its running number, and answers are taken until the lock with `last`. The host then tells each phone which versions it holds (`receipt`), and only that makes "the quizmaster has your answers".

| In SQLite | Only in a socket's attachment (≤ 16,384 bytes, STACK §5) | Never in the room |
|---|---|---|
| `room` (one row): v, key hash, created, until, lang, state, hostN, the `Show` on show, `ends`, the frozen answers of the last lock (of a declared round: all of its answers so far, with their numbers) | role, seat, frame counter, the seat's confirmed answers to the questions asked now (`q`, `n`, `given`) | the quiz, right answers (also after the reveal: `result` is relayed, not stored), points, media, addresses |
| `seats`: seat, name, hero, token hash, state, last `n`, an answer saved when its socket closed | | |

**Rows written, 12 teams × 40 questions:** create 3 (`room`, `setAlarm`, the `Gate` counter) · lobby 12 joins + about 6 edits · start 1 · per question `show` 1 + `lock` 1 + a clock change now and then ≈ 2.5 → 100 · an answer: 0 when confirmed, 1 only if its phone's socket closes before the lock (assume 1 in 10: 48) · late joins and removals 4 · end 2 · delete about 14 (how `deleteAll()` counts: not verified, STACK:174). **About 190 rows; ceiling 142 + 480 = 622** if every phone drops inside every question. STACK §8 counted 1,700–3,400 for a row per message. 100,000 a day ÷ 622 = 160 games, so the cap is 120 rooms a day. Incoming frames stay as STACK §8 has them: 1,680 = 84 requests. Since ON-08d (2026-12-16) the phones mirror the stage's screens: each answer adds a `show`, and each round its opening, "Pens down", points and leaderboard — `pnpm rooms:measure` counts 222 rows with no drops and 702 with every phone dropping every question (162 and 642 before), still under `ROOM_ROWS_MAX` (1,000). With 13 teams (0.77.0, 2026-12-19) it counts 224, 264 with one drop a question and 744 with every phone dropping every question.

## 5. The room (ON-03) — `services/rooms`

- **Worker routes** (`src/worker.ts`): `OPTIONS *` (preflight) · `POST /rooms` `{ v, lang }` → `201 { pin, key, until }`, or `503 { error: "full" }` (O9, the host's message H1c), or `429` · `GET /rooms/:pin/socket` with `Upgrade: websocket` → the `Room` named by the PIN · else `404`. No route lists rooms.
- **Before any object is touched:** the `Origin` must be in `ORIGINS`, also for the upgrade (a browser check, not a secret); the PIN must match `^\d{6}$`; the Rate Limiting binding (STACK §4: `ratelimits`, `env.X.limit({ key })`, period 10 or 60 s) — `CREATE` 5 per 60 s, `JOIN` 30 per 60 s — keyed by the connecting address, which is a key and nothing else. That the binding exists on Free is inferred (STACK "Not verified").
- **Daily cap, own counter:** a second class `Gate` (one object named `"gate"`), table `days(day TEXT PRIMARY KEY, rooms INTEGER)`. `POST /rooms` asks it first (2 rows); over `ROOMS_PER_DAY`, or over `ROOMS_PER_ADDRESS` (10) for the caller's salted address hash (`openers`, `salts`, since 2026-12-17) → `503 full`. At `ROOMS_ALERT_AT` (70) and the last room the owner gets an e-mail (`alert.ts`). The day is UTC, as the allowance's reset (STACK contradiction 2). No API tells what is left of the allowance (STACK "Not verified"), so the cap counts rooms.
- **`Room`:** tables `room` (one row) and `seats` (`seat INTEGER PRIMARY KEY`), as in §4. A shell around `roomStep`: read the row (from memory after the first read), `roomStep`, apply the `StoreOp`s, send the `Out`s. Hibernation API; tags `host`, `phone`, `s:<seat>` (≤ 10, STACK §5); attachments for answers not yet frozen; `ping` / `pong` by `setWebSocketAutoResponse` (STACK §5). The names `acceptWebSocket`, `getWebSockets`, `serializeAttachment`, `webSocketMessage`, `webSocketClose`: ON-03. No `setTimeout` — it blocks hibernation (STACK §2).
- **Alarm:** set at creation to `created + 10 h` (`ROOM_LIFETIME_MS`; ten hours since Moni's change of 2026-12-15), moved once by `end` to `now + 30 min` (1 row each). Its handler says `bye expired`, then `deleteAll()` + `deleteAlarm()` (STACK §2). **The second way to delete:** every entry (`fetch`, a frame, a close) first compares the row's `until` with the clock and wipes when it has passed; a PIN drawn again wipes what it finds. So an alarm retried six times in vain (STACK contradiction 3) leaves a room only until something addresses it. Whether the 30-day recovery history keeps deleted rows: not verified (contradiction 3b) — for ON-09's privacy text.
- **Logged:** `log(event, numbers)` with a closed list of event names and counts (rooms today, seats, frames dropped, rows). Never a PIN, name, answer, token, address or frame body.
- **Config** — `wrangler.jsonc`, the current flow (STACK contradiction 9), not `new_sqlite_classes`:
  ```jsonc
  { "name": "quizmage-rooms", "main": "src/worker.ts", "compatibility_date": "2026-12-15",
    "exports": { "Room": { "type": "durable-object", "storage": "sqlite" }, "Gate": { "type": "durable-object", "storage": "sqlite" } },
    "ratelimits": [{ "name": "CREATE", "namespace_id": "1001", "simple": { "limit": 5, "period": 60 } }, { "name": "JOIN", "namespace_id": "1002", "simple": { "limit": 30, "period": 60 } }],
    "vars": { "ORIGINS": "https://quizmage.com", "ROOMS_PER_DAY": "90" }
    /* ON-10, on Moni's go: "routes": [{ "pattern": "rooms.quizmage.com", "custom_domain": true }] */ }
  ```
  Found in ON-03a: `exports` alone gives the Worker no handle on a class — `durable_objects.bindings` (`ROOMS` → `Room`, `GATE` → `Gate`) are added beside it. Until the Custom Domain step the room is deployed with `wrangler deploy` to its `workers.dev` address by `.github/workflows/rooms.yml` — tests on every push that touches the room, a deploy only when asked (a manual run, or a commit that carries the deploy marker; `services/rooms/README.md`); `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are Moni's Actions secrets and no builder sees them. The site's `deploy.yml` is not touched (fence 5).

## 6. Who is the authority — the host's device is the game

The host's side is declarative: after every change `showOf(state, quiz): Show` is compared with the last one sent (`ExtensionHost.onChange`); a difference is one `show` frame. A reconnection therefore replays nothing.

1. **Open.** A tap on „Играй онлайн“ → `import("…/host")` → `POST /rooms` → socket, `host { key }` → `room` picture → `onlineStep opened` (`phase: "lobby"`), `shell.holdUpdates?.()` (`M/src/contract.ts:109`); the lobby view shows the PIN and the QR code.
2. **Join.** Phone `look` → `lobby { taken }` → `join` → the room writes the seat, answers `joined { seat, token, picture }`, tells the host `seat … in` → `onlineStep seat`. Rename or remove on the lobby: `seat { n, seat, name | remove }` → the phone gets `picture` or `bye removed`.
3. **Start.** The bar's button („Започни“, from `face()`) dispatches `next`; `onlineMove` turns the lobby into teams (§3), `phase: "play"`.
4. **Question.** The screen takes answers (`takesAnswer`, `P/src/game/solo-screen.ts:37`) → `show question` with the clock → the room is `open`, stamps `ends`, sends `picture` to every phone.
5. **Answers.** `answer { q, n, given }` → `isGivenFor`, in time → attachment → `saved { q, n }` to that phone, `answered { q, seat }` to the host (the first time only) → the team's hero lights up. What was written does not leave the room.
6. **Lock.** (Any move off an open question — Next, Back, a jump, the timer's end — is held the same way; DECISIONS 2026-12-15.) `next` on an open question (the button says „Затвори въпроса“ once all have answered, „Затвори рунда“ where the press ends an open round), or the host's timer ends → the move is kept as `pending`, `lock { n, q }` → the room gathers attachments and saved rows, writes the frozen set, is `locked`, sends `picture` to the phones and `answers { q, by }` to the host → `onlineStep frozen`: per team `cleanGiven`, `withLocks`. In a declared round a move to another of its questions is a lock too, but its answers stay open; the lock with `last`, sent when the host leaves the round's questions, ends them. The timer's own step never leaves such a round: `withRoundKept` (`host/game/round-wait.ts`) keeps its last question on the screen until the host's press.
7. **Reveal.** The pending `next` runs in the inner reducer. Tapped answers are judged by `judge`; `result` goes to each seat, with `mark: "wait"` where the host still has to mark (P6c).
8. **Marking.** The grouped answers come from the host's own game: `groupAnswers(question, sheets, rules)` over the frozen set it was sent. `next` is held while `unmarkedHere(asTeam(state, id))` is not empty for some team — the question solo asks (`solo-screen.ts:63`), asked per team. A `mark` marks every team of a group through `soloMark`.
9. **Points.** `withSoloPoints` per team → `scores`; `result` again, now with the mark and the question's points; H5c shows them; `next` moves on, and the next `show` puts the room back to `idle`.
10. **End.** The final screen → `end` → phones get `picture` with `show: { at: "end" }`; thirty minutes later the room is gone.

- **The host reloads mid-question:** the saved game has `online` → `run.ts` loads `…/host` before `createPlayer` → `saved.read` → socket, `host { key }` → the `room` picture (seats, `answered`, `frozen` if the lock had happened) → `onlineStep` brings `online` in line; `showOf` equals what the room shows, so nothing is sent. Meanwhile the room stayed `open` and its clock ran: phones went on answering.
- **A phone reloads:** `quizzard:v1:join` → `back { seat, token, n }` → `picture` with `own`; it sends a newer answer again if it holds one.
- **The host is offline:** its socket closes → `link: "away"`, then the banner H6. The room keeps taking answers until `ends`. „Продължи с точки на ръка“ = `onlineStep byHand`: `online` is dropped; `teams`, `scores`, `bonus` stay as they are; `close` is sent if the room can be reached (else it expires). Lost: the answers of the question that was open and not yet frozen on the host. From there it is today's team game.

## 7. The phone page `/join`

- **Build:** `app/vite.join.config.ts` (root `app/join`, base `${basePath}join/`, out `dist/join`, and `test/dist/join` in mode e2e) joins the build chain of `app/package.json`; `appHtml("join")` is a third page kind beside `"app" | "mascots"` (`app/vite.config.ts:100`); `noindex`, not in the sitemap.
- **Imports:** `…-quiz-online/phone`, and through it online-core, `link/` and the tokens — **not** the player's bundle. Shared: the heroes' ids from the player's light `./mascots`; their art through a new `./hero-stills` (the ten SVGs and `TEAM_COLOURS` of `P/src/heroes/catalogue.ts`, no rig, no scenes; whether the catalogue imports without the rig: not verified, ON-06a). The answer pads are **written anew** in `phone/pads/` (choice, true/false, text, number, digit, list): the player's are bound to the slide's DOM and to `GameState` (`P/src/views/solo-slide.ts`; `pyramid-entry.ts` opens through `env.openDialog`), so only class names and CSS rules are shared, with `docs/online/screens` as the reference. The cleaning is shared: `isGivenFor` on the phone and in the room, `cleanGiven` on the host.
- **The open round (EARLIER-ANSWERS §4):** `phone/viewing.ts` says which question the phone shows — the big screen's, or one the team stays on: the host's move never takes away an earlier question, a field in use or an open window — and what the strip says of each; `handed.ts` the list of the round that is over and what the quizmaster lacks. Both are pure and read the phone's model; `views/strip.ts`, `views/round-ways.ts` and `views/handed.ts` draw them. What is typed is sent before another screen takes the place (`render.ts` `flushLeft`). `pads/keyboard.ts` keeps the way back over an iPhone's keyboard.
- **Weight:** the ten heroes are 13,242 bytes gzip together (measured, `gzip -9`): a chunk of their own, fetched while the PIN is typed (the hero grid is the second screen). Proposal: `JOIN_PAGE_BUDGET_KB = 40` first-load JS gzip, a new check in `scripts/size-check.ts` beside `MASCOTS_PAGE_BUDGET_KB` (`:65`). Estimate 25–30: screens and pads 12, protocol and link 5, one language 2, icons 3, the rest 5. With CSS and the heroes about 60 KB over the air — about a second on a slow pub connection. ON-06a measures, Moni sets the number (D5).
- **i18n:** `phone/i18n/{en,bg,de}.ts`, one loaded. The language is the room's (`lobby.lang`, the host's game); before a room is known, the browser's. One address for the three languages is an exception to the languages rule of AGENTS.md (D3).
- **Service worker and updates:** the page registers none and has no update code, so it never reloads inside a room; its only reload is the one before joining (§4 Version). The app's worker has scope `/`: navigations are `NetworkOnly` (`app/vite.config.ts:389`) and `"join/**"` joins `globIgnores` (`:347`). Whether an update of that worker can reload a `/join` tab on a phone that also uses Quizmage: not verified — ON-B5 tests it.
- **CSP:** the page's meta is the `/mascots` one (`app/mascots/index.html:4`) with `connect-src 'self' https://<rooms> wss://<rooms>`. The app gets the same two sources, once, in `csp.connect` (`app.config.ts:367`; applied at `app/vite.config.ts:103,154`) from one constant `online.rooms`; the e2e build (`app/test/vite.e2e.config.ts`) puts `localhost:8787` there instead.

## 8. Testing

| Task | Unit and property (Vitest, root config) | In workerd (`pnpm rooms:test`) | e2e |
|---|---|---|---|
| ON-02 | Guards per role, limits, `phoneQuestion` leaks nothing (fast-check over generated quizzes), `roomStep`, late answers; **B4:** 10,000 random games of typing, locking, dropping and reconnecting — phone model, room and host model agree | — | — |
| ON-03 | — | Join, `back`, host re-attach; `evictDurableObject` (hibernate, close), then the picture is whole; `runDurableObjectAlarm` wipes; the second delete path; cap, rate limit, origins; a script plays 12 × 40 and prints rows, requests, frames | — |
| ON-04 | A fake extension: every hook called, or not; `isSolo`; the projection property (§3); a 0.66 saved game as a fixture; the template check | — | the present solo and play suites, unedited |
| ON-05…07 | `showOf`, `groupAnswers` → `MarkingModel`, key parity of the three languages | — | the online suite |
| ON-08 | Clock skew of ± 2 min in the phone model | room gone, cap | the online suite, a test per case |

- **Online e2e:** `playwright.online.config.ts` (the pattern of `playwright.docs.config.ts`), `testDir: "tests/online"`, two `webServer`s: `pnpm -F app preview --port 4273 --strictPort` with `QUIZZARD_E2E=1`, and `pnpm -F quizmage-rooms dev --port 8787` (`wrangler dev` with `--persist-to` a temp folder, STACK §6). The host is a desktop page; each phone is a `browser.newContext()` with a phone profile; until ON-06 a Node client that speaks the protocol stands in. Script `pnpm e2e:online`; workflow `.github/workflows/online-e2e.yml` (pull requests that touch online paths, and manual). `playwright.config.ts` (`testDir: "tests/e2e"`, one server; `:68,75`) and the fourteen shards of `ci.yml:57` are not touched.
- **"No online code, no request":** (1) the check in `P/build.ts` (§2), at every build; `P/test/imports.test.ts:55` already fails when the template's entry reaches any package but `lucide`. (2) A new `tests/e2e/online-off.spec.ts` in the present suite, switch off: a whole normal game and a whole game alone — no `[data-play-online]`, no request and no WebSocket to the room's host (the watcher of `tests/e2e/quiz-play.spec.ts:93-98`), and an exported file without `quizzard-online`. The exported file's present test (`:303`: size, and `requests` empty) stays as it is.

## 9. Revised task list

Each is one session, ends with `pnpm verify` green (and `pnpm rooms:test` / `pnpm e2e:online` where it has them) and does nothing with the switch off.

| # | Task | Creates | Touches | Done when |
|---|---|---|---|---|
| 1 | **ON-02a** protocol | `online-core`: `protocol.ts`, `guards.ts`, `limits.ts`, tests | `pnpm-workspace.yaml`, `tsconfig.json`, `eslint.config.js`, `vitest.config.ts` | unknown, oversized and wrong-role frames are dropped |
| 2 | **ON-02b** the phone's question | `phone-question.ts`, `given.ts`, `group.ts`, `names.ts`, `pin.ts` | `C/src/solo.ts`, `C/src/play.ts` | the no-right-answer property; grouping tests |
| 3 | **ON-04a** the seam | `P/src/extension.ts`, `game/extensible.ts`, `kit.ts`, tests | the files of §2 marked ON-04a | the template compared; fake-extension tests |
| 4 | **ON-02c** room machine (= ON-B4) | `room.ts`, `models.ts`, the property test | — | 10,000 games agree |
| 5 | **ON-04b** the online game (= ON-B3) | the package `online`: `host/game/*`, tests | `tsconfig.json`, `eslint.config.js` | the projection property; `byHand` per team; the 0.66 fixture |
| 6 | **ON-03a** Worker | `services/rooms`: worker, `Gate`, config, test project | `pnpm-workspace.yaml` (D2), root `package.json` scripts | routes, origins, limit and cap in workerd |
| 7 | **ON-03b** `Room` | `room-object.ts`, `store.ts`, `log.ts`, the 12 × 40 script | — | the ON-03 row of §8; rows reported against §4 |
| 8 | **ON-05a** link and switch | `online/src/link/*`, `host/session.ts`, `online-offer.ts`, `online-off.spec.ts`, the online e2e config and workflow | `M/src/play/run.ts`, `M/src/play/audience.ts`, `app.config.ts`, `app/test/vite.e2e.config.ts` | a room opens against the local server; switch off = nothing |
| 9 | **ON-03c** deploy | `.github/workflows/rooms.yml` | — | a preview from a manual run, once Moni's token is set |
| 10 | **ON-05b** lobby and stage | `host/views/{lobby,answered,lost}.ts`, host i18n, CSS | `packages/core/package.json` (`./qr`) | e2e: lobby, a round with a stand-in phone, "by hand" |
| 11 | **ON-06a** phone page | `app/join/*`, `app/src/join/*`, `app/vite.join.config.ts`, `phone/{main,join,storage}.ts`, `P/src/hero-stills.ts` | `app/vite.config.ts`, `app/package.json`, `scripts/size-check.ts`, `P/package.json` | PIN, name, hero, lobby, `back`; the size measured |
| 12 | **ON-06b** answer pads | `phone/pads/*`, `phone/states.ts` | — | every kind at 320–430 px, light and dark, axe |
| 13 | **ON-07a** marking view (= ON-B6) | `host/views/marking.ts`, `marking-model.ts`, a probe page in the e2e build | — | unit tests, axe, pictures against H4a–H5c |
| 14 | **ON-B5** updates | tests | `host/session.ts`, `phone/main.ts` | a new version during a room: no reload; an old phone page reloads once |
| 15 | **ON-07b** marking in the game | — | `host/session.ts`, `host/game/*`, `phone/states.ts` | e2e: 3 teams, same and different answers, a pyramid. **Stop for Moni** |
| 16, 17 | **ON-08a** reloads, two phones, a removal · **ON-08b** cap, room gone, skew, slow network | tests | fixes where a test finds one | a test per case; the list of what is not covered |

**Parallel in two worktrees (no file in common): 2 ∥ 3 · 4 ∥ 5 · 7 ∥ 8 · 10 ∥ 11 · 12 ∥ 13.** Alone: 1 and 6 (root configuration, the lockfile), 9, 14, 15, 16, 17. The pair 4 ∥ 5 adds a package on one side only; after joining any pair run `pnpm i` so `pnpm-lock.yaml` is whole. ON-09 and ON-10 follow as in PLAN.

**Changes proposed to PLAN / SPEC**
1. **ON-B6 becomes its own view and moves after the phone page** (PLAN §1a builds it on playing alone first). Solo's score screen is one list per round with a row per question (`P/src/views/solo-score.ts`, `solo-rows.ts`); B6 is one question at a time with grouped answers. Rebuilding solo's screen would edit the tests that pin it (10–16 `data-solo` / `qp-solo` references in each `tests/e2e/quiz-solo*.spec.ts`), against fence 3, and add bytes to the export. The view takes a plain `MarkingModel`, is tested on a probe page without a room, and can be offered to playing alone once Moni has seen it.
2. **ON-B5 moves after ON-06a:** before a room and a phone page exist there is nothing to hold. The shell needs no change — a played game already blocks the self-update (`setBusy`, `M/src/play/run.ts:26`; `app/src/update-moment.ts:86-87`).
3. **ON-04 is split and its first half moves before ON-03.** "Core + player game" becomes "the player's seam + the online package": the core's model does not change and no `GameAction` is added.
4. **SPEC §4 "the room holds … the answers":** until the lock they are in socket attachments, written when a socket closes or at the lock (D1). **SPEC O4** becomes stronger: the room never holds a right answer, also after the reveal.
5. **SPEC B5(b)** gains: a phone page newer than its room speaks the room's version.
6. **PLAN fence 3**, "asserted by size and by a search of the file": the search is the check in `P/build.ts`; the size is today's e2e limit.

## 10. Open decisions for Moni, and risks

| | Decision | Recommendation |
|---|---|---|
| D1 | A confirmed answer before the lock: kept in the socket's attachment and written only when the socket closes (about 190 rows a game) — or a row for every confirmed answer (about 720 rows, 138 games a day, nothing rests on how Cloudflare closes sockets) | The first; ON-03b's eviction test decides. One constant in `store.ts` switches it |
| D2 | `workerd`'s install script | `services/rooms` in the workspace; first try with `allowBuilds` untouched (the platform package may be enough, STACK:180); if not, allow `workerd` — one line, on Moni's yes |
| D3 | `/join`: one address in the room's language — or `/join`, `/bg/join`, `/de/join` | One address (the QR code stays `quizmage.com/join#PIN`); the exception is recorded |
| D4 | The marking view apart from playing alone (change 1) | Yes |
| D5 | The phone page's budget | 40 KB first-load JS, set after ON-06a's measurement |
| D6 | Room tests and online e2e outside `pnpm verify`, in their own workflows; 90 rooms a day, each with a budget of 1,000 rows written (90,450 a day at most, under the free 100,000; DECISIONS 2026-12-16) | Yes: the site's verify and Deploy never need workerd (fence 5) |

Risks
1. `EXTENSIBLE` may not fold across modules under terser, and the template grows. The build check fails at once; the fallback is the `typeof __QP_STANDALONE__` test written into each use.
2. D1 rests on close handlers running when Cloudflare resets a room (STACK contradiction 4). If they do not, a „Записано“ answer of a sleeping phone can be missing at the lock. An awake phone sends it again on `back`; the row-per-answer switch is ready.
3. `asTeam` assumes the solo functions read only `teams[0]`, `solo` and `scores`. A later solo change that reads another field breaks online without a failing solo test: the projection property (§3) is the guard.
4. A one-team online game differs from playing alone only by the `isSolo` guard, across 47 uses. A place that reads `teams.length === 1` directly would draw solo's pads on the host: a grep in ON-04a, an e2e with one phone in ON-07b.
5. A `workers.dev` preview runs Browser Integrity Check (STACK:56): phones on mobile networks may be challenged before the WebSocket opens. If Moni's test shows it, the Custom Domain comes before the stop, not at ON-10.
6. The app's service worker controls `/join` on phones that use Quizmage; what its update does to that tab is not verified (§7).
7. Rows: how `deleteAll()` and index writes count is unknown; previews share the account's allowance (STACK contradiction 8); over the limit running rooms fail too (contradiction 2). The cap counts rooms, not rows.
8. The host's timer and the room's `ends` differ by the network delay: an answer between them is accepted and is in the frozen set. The host marks what the room froze, never what its own clock expected.
