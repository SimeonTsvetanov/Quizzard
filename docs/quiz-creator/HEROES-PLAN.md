# Quiz player — Heroes on stage: PLAN (0.42.0)

Status: plan, 2026-11-30. Owner request (Moni, 2026-11-30): a hero for every team, podiums that act out the
standings with the approved animations, and more places where heroes show. Sources: the approved prototypes
(animation pack: 7 characters on one rig + 19 `data-anim` animations; scene director: planner, schedule, stage,
ceremony — stress-checked on 15 120 scenes, presets 3.3–5.5 s, longest chain 7.9 s). Behaviour, look, timings
and the planner's logic are kept; only the form changes (strict TS, tokens, no HTML sinks, i18n EN + BG).

Findings from reading the code that shape this plan:
- The player's CSS (`player/src/styles`) is NOT under the token check today (`node scripts/check-miniapp-tokens.ts
  miniapps/quiz/packages/player/src` → 134 findings): the Vite plugin checks only files inside a mini-app package
  folder, and the player is imported through `miniapp/src/styles/play.css`. The heroes CSS is held to the check by
  its own unit test (H-01), so it is clean from day one.
- `i18n/en.ts` has 287 counted lines of 300 → hero texts get their own dictionaries inside the heroes bundle.
- Vite 8 lib mode with `iife` sets `codeSplitting: false`: a dynamic `import()` would be inlined into the one
  player script and could not be measured apart → the template gets a SECOND bundle (below).
- Inline `style="…"` attributes are blocked by the template's CSP (hashed `style-src`); the 124 `style` attributes
  of the art (transform-origin, spark offsets) must be applied with `style.setProperty` (CSSOM is allowed).
- The stage canvas is scaled with `transform: scale()`: the director's `getBoundingClientRect` maths (`centre()`,
  `snapshot()`) would be off by the scale; the port computes positions from layout px and `getBBox()` only.
- Forge precedent (`miniapps/teams/.../dom/template.ts`): no `DOMParser` (an HTML sink under Trusted Types).

## 1. Architecture

### 1.1 Where the code lives — `miniapps/quiz/packages/player/src/heroes/` (decided)
A folder of the player, exported as `@simeonts/quizzard-quiz-player/heroes`, not a new workspace package.
Reasons: it shares `render/h.ts` and `render/svg.ts` (a package would copy them or import back into the player — a
cycle); the player's `build.ts` writes the one template that must carry it; the separation that matters (lazy,
measured apart, imported only through a seam) is a bundle boundary, which a package would not give for free either.
`Lang` and every type both sides need live in `hero-types.ts`. The heroes' own texts are in `heroes/words/` (not
`i18n/`, so the ban below cannot hit them). The boundary is enforced by ESLint (H-04). In flat config a later
`no-restricted-imports` / `no-restricted-globals` block for the same files REPLACES the earlier options, so every
new block repeats the player-wide paths (core → `/play`, `zod`), patterns (`**/miniapp/**`, …) and storage globals
(`PLAYER_PATHS`, `PLAYER_PATTERNS`, `STORAGE_GLOBALS` in `eslint.config.js`; the `game/**` and `render/**` blocks did
not until the review after H-04, and the lint test now holds them too):
- `player/src/**` except `heroes/**`: `@typescript-eslint/no-restricted-imports` pattern `**/heroes/**` with
  `allowTypeImports: true` — main code reaches heroes only through the injected API (`hero-types.ts`).
- `player/src/heroes/**`: never `**/ui/**`, `**/views/**`, `**/i18n/**`, `**/game/step.ts`, `**/player.ts`,
  `**/audience.ts`, `**/channel.ts`, `**/windows.ts` (it gets plain data, not the game).
- `heroes/director/{planner,route,schedule,schedule-context,schedule-steps,captions}.ts`: the `game/` globals ban (no document,
  window, performance, timers) — pure like the reducer.
- `miniapp/src/**` except `play/**`: `@simeonts/quizzard-quiz-player/heroes` joins the existing restricted path.
- A lint unit test (`test/heroes/lint.test.ts`, ESLint API) proves `heroes/words/en.ts` is allowed, `../ui/x.ts` is
  not, and `zod` is still banned inside `heroes/**`.

### 1.2 Modules (each ≤ 300 lines, functions ≤ 60, max-depth 3; the director's ~1000 ES5 lines are split)
| File | Purpose |
|---|---|
| `src/hero-types.ts` (main) | `HeroesApi`, its inputs/outputs and `Lang`: the only thing main code and heroes share |
| `src/hero-cast.ts` (main) | `createCast(source)`: holds the API or loads it once (`want()`), `onReady(fn)`; load failure = heroes stay off, kept (`hasFailed()`) and logged with its cause |
| `src/game/cast.ts` (main, pure) | `TEAM_COLOUR_COUNT = 12`, `drawHero` (random cast, H-13), `nextColour`, `castTeams`; `HERO_IDS` moved to `src/mascots.ts` (H-13) |
| `heroes/index.ts` | `export const heroes: HeroesApi` — wires the parts below |
| `heroes/standalone.ts` | entry of the template's heroes bundle: imports `styles/index.css`, re-exports `heroes` |
| `heroes/catalogue.ts` | per hero: id, art, `grumpy`, `shot`/`cup`, fx offsets (`--fx-ox/oy`, wave x/y), head crop; the 12 team colours (hex data) |
| `heroes/art/*.svg` | the 7 characters, imported `?raw`; stripped of comments/whitespace, no `aria-label` |
| `heroes/art/markup.ts` | strict SVG-subset reader → `createElementNS`; caches one parsed tree per hero WITHOUT `style` attributes plus the style values as data; each `cloneNode(true)` gets them with `style.setProperty` (no copied `style` attribute meets the CSP) |
| `heroes/rig/play.ts` | the pack's `play(el, name, opts)` typed: KIND/DUR tables, `--d`, `--ch-air`, reduced-motion safety timer; a `WeakMap` replaces `el._chStop` |
| `heroes/rig/figure.ts` | one hero element: team colour (`--c-hat`), modes `still` / `idle`, `head` crop, `wave()` |
| `heroes/director/planner.ts` | `plan(prev, next, opts)` + `planEntrance(next, V)` (pure); split into `cycleSteps`, `displacedSteps`, `bystanders`; logic unchanged (`pickHow` included) + `sceneSeed(roundId, prev, next)` |
| `test/heroes/simulate.ts` | `simulate(plan)` as a handler map per step kind (like `game/step.ts` HANDLERS); the planner's test oracle, so it lives with the tests (review after H-04) |
| `heroes/director/route.ts` | `slotModel(V)`, `T` timings, `WING`, `HALF`, `route()` (pure) |
| `heroes/director/schedule.ts` | `schedule(plan)` driver: cursor/cycles, bystander claps, rate (pure) |
| `heroes/director/schedule-steps.ts` | one function per step kind (enter, travel, takeover, thrown, land, bump, getup, fist, step-in, exit) |
| `heroes/director/captions.ts` | caption ops as keys + values (no text), the merge pass (dwell 900, lag 350, max two) (pure) |
| `heroes/director/stage.ts` | `createHeroStage`: blocks/spots, actors ONLY for teams on stage or entering/leaving (≤ 5 + movers, not 12 × ~300 nodes per copy), `layout`, `snap`, `applyOrder`, `settleSoft`, `run`/`end`/`skip`, tail; `data-scene` = `run`/`done`, `data-skipped` when skipped, `data-ops` = ops played |
| `heroes/director/stage-{actors,ops}.ts` | (H-05 split, 300-line rule) actors + hard/soft settle; one op on the DOM + captions |
| `heroes/resolve.ts` | `heroOf(team, index)`: a team without a known `hero` / valid `colour` (older host build, hand-made state) → `HERO_IDS[index % 7]`, colour `index` — never throws (H-10: moved to `game/cast.ts`, the small heads need it on the main side) |
| `heroes/director/motion.ts` | `moveFrames`, `arcFrames` (flight clears every head), `startMove` (WAAPI), layout-px geometry |
| `heroes/director/fx.ts` | bonk burst, zap, dust, magic projectiles (cloned sparks / the unicorn's horn) built with `svg()`; colours by class |
| `heroes/scenes/board.ts` | the board scene: entrance / change / empty row, `+N` badges, caption + live summary |
| `heroes/scenes/ceremony.ts` | final: trophy (data), confetti, wave → win, clap / clap-grumpy, last sulks |
| `heroes/scenes/standoff.ts` | tie: face each other, shake fists, winner cheers, others sulk |
| `heroes/scenes/teams.ts` | figures beside team names, wave on add / rename, the host's hero button |
| `heroes/picker.ts` | the heroes (8 since H-14) as buttons with `aria-pressed` in a labelled `role="group"` (roving tabindex: arrows move focus, Enter/Space choose) |
| `heroes/words/{en,bg,fill}.ts` | hero names, captions, picker texts; `{{x}}` fill + plural (a small copy in the IIFE, counted in the budget) |
| `heroes/styles/{index,palette,rig,paint,pack,stage,fx,figure,picker}.css` | see 1.4; `stage.css` + `fx.css` port the director's `page.css` (blocks, tags, caption; effects) — confetti with the ceremony (H-09) |

### 1.3 SVG art without HTML sinks
`art/markup.ts` reads only: elements `svg g path circle ellipse rect`, double-quoted attributes, no text, no
comments, no entities (the 7 sources use exactly this subset — checked). It throws on anything else (`on*`,
`href`, `<script>`, `<foreignObject>`, `&…;`). `style="a:b;c:d"` becomes `setProperty("a","b")`. Same idea as the
forge's `fragmentFromMarkup`, in the SVG namespace. Chosen over a build-time generator: no generated files to keep
in step, the art stays readable SVG in the repo, the reader is ~1 KB and parsed once per hero. Accessible names
never come from the art: the BG `aria-label`s are removed; figures are `aria-hidden`, the picker names heroes in
text.

Import of the prototypes (H-01, once, by the builder): rig, paint (wizard + 3 bananas + alien + duck +
`.ch-turn` + unicorn + `.ch-horn`), `pack.css`, the 7 templates, with the prototype build's fixes kept: alien
`.l-b` → `.l-ab`, goof `--sy:0` → `--sy:0px`, root custom properties (`--fx-ox`, `--fx-oy`, `--ch-wave-x/y`)
moved from the root `style` into `catalogue.ts` and set with `setProperty`. Not verbatim — the rig and paint carry
literals and read 42 custom properties no CSS declares (`--sx`, `--sy`, `--ss`, `--d`, `--fx-ox/oy`,
`--ch-wave-x/y`, `--b-y`, `--b-s`, `--c-lens`, `--c-skin`, `--c-ink`, the `--u-*`, `--a-*`, `--d-*` sets), so:
- literals → palette tokens: `.ch{stroke:var(--c-ink,#050D12)}` → `var(--qh-ink)`, `.ch-shadow{fill:#02040A}` →
  `var(--qh-shadow)`, paint `.l-w{stroke:#fff}` / `.c-wht{fill:#fff}` → `var(--qh-white)`;
- override hooks become plain tokens: `var(--b-y, …)` → `var(--qh-banana)`, `var(--c-skin, …)` → `var(--qh-skin)`, …;
- every per-figure property TS sets keeps a declared default on `.ch` in `rig.css` (`--sx:0px; --sy:0px; --ss:1;
  --d:0ms; --fx-ox:0px; …; --c-hat:var(--qh-team-0); --c-hatd:var(--qh-team-0-d)`), so the checker sees it defined.
The H-01 import note lists every rename; Moni sees no visual change (side-by-side shot vs the prototype).

### 1.4 CSS keyframes and colours vs the token checker
- `palette.css`: the ONLY literal colours, as custom properties on `:root` (allowed by
  `scripts/check-miniapp-tokens.ts`): the 46 paint colours (`--qh-banana`, `--qh-peel`, …), outline ink
  `--qh-ink`, `--qh-shadow`, `--qh-white`, `--qh-team-0`/`-0-d` (the `.ch` default), fx (burst, zap, dust), trophy, confetti ×6, silver/bronze blocks, the halo
  (`light-dark(transparent, …)` — the dark "Night sky" needs the prototype's light halo, the warm paper does not).
- `paint.css`: `fill: var(--qh-banana)` — no fallbacks (the checker flags every `var()` name, fallbacks too).
  Team colour reaches the art through `--c-hat`, set per figure from catalogue data (TS data, not CSS), and
  through a team-colour ring under every figure and head (`.qh-ring`, `--c-hat`): grump and goof paint no part
  with `--c-hat` (checked in the pack templates), so the ring is what tells duplicates apart (Risk 11).
- `rig.css` + `pack.css`: the 161+ `@keyframes ch-*` unchanged (no colours in them); `!important` only inside the
  `prefers-reduced-motion` blocks (allowed). Keyframe names are global: the app's CSS transform fails the build on
  a clash with the shell or another mini-app.
- `stage.css`, `figure.css`, `picker.css`: tokens only (`--qp-ink`, `--qp-dim`, `--qp-chip`, `--qp-gold`,
  `--qp-medal`, `--qp-lift`, `--qp-touch`, `--quiz-stage-*`, `--qh-*`). Class prefix `qh-`; rig parts keep `ch-*`.
- Check: `test/heroes/tokens.test.ts` runs `checkMiniAppCss` over `src/heroes/styles/*.css` with Quizmage's tokens
  + `render/tokens.css` + `styles/frame.css` + `styles/panel.css` (`--qp-touch`, set by TS on the canvas and
  declared only there) as defined names → zero findings. New layout names (`--g`, `--qh-fit`) are declared too.

### 1.5 Lazy in the app, inline in the template (one seam: `PlayerOptions.heroes` / `AudienceOptions.heroes`)
`heroes?: HeroesApi | (() => Promise<HeroesApi>)`.
- App: `miniapp/src/play/run.ts` and `play/audience.ts` pass `() => import("./heroes.ts").then((m) => m.heroes)`;
  `play/heroes.ts` = `import "../styles/heroes.css"` (`@import` of `player/src/heroes/styles/index.css`, so the
  build scopes it under `[data-miniapp="quiz"]`) + re-export. Chunk name `miniapp-quiz-heroes-<hash>.js`.
  Loaded when a game starts with heroes on (`cast.want()` in `createSession` / on every audience `init` or `state`
  with heroes on), or when the host switches them on (host side: H-06's switch calls `want()`). Until it arrives the views draw today's screens; on arrival the stage redraws (end
  state, never a scene).
- Template: `build.ts` runs a second Vite lib build of `heroes/standalone.ts` (`iife`, name `QuizzardHeroes`) and
  writes `<style id="qp-heroes-style">…</style>` after the main style and `<script id="qp-heroes">…</script>` before
  the main script; the policy gets both hashes (`script-src 'sha256-main' 'sha256-heroes'`, same for style).
  `standalone.ts` passes `heroes: QuizzardHeroes.heroes` (synchronous: no first frame without heroes).
- `build.ts` checks: `check()` (eval, `</script`, `<!--`, `url(`, data mark) runs on the heroes JS and CSS too;
  each bundle one script + one style; the main script must NOT contain `HEROES_MARK` (`"quizzard-heroes"`, the
  `data-qh` value on every heroes root) and the heroes script must. `test/build.test.ts` today expects exactly one
  `<script>`/`<style>` and one hash each: it changes to two of each (a changed expectation, not a weaker one —
  DECISIONS entry in H-04, before the edit).

### 1.6 Size: counted apart under a new budget
`scripts/size-check.ts` runs them; the heroes' checks live in `scripts/size-heroes.ts` (shared verdict and rounding
in `scripts/size-budget.ts`, review after H-04):
- `PLAYER_HEROES_BUDGET_KB = 45` — "the heroes block of the player template (art, rig + pack keyframes, director,
  scenes, picker, hero texts EN + BG), gzip". Measured 2026-11-30 on the approved prototypes, minified
  (lightningcss 1.33, terser 5.51): CSS 13.8 KB + art 9.4 KB + director 10.8 KB = 34.0 KB gzip. Left out of
  that: the director's stage CSS (`page.css`, 3.1 KB), second copies of `h`/`svg`/the `{{x}}` filler in the IIFE,
  texts EN + BG, picker, scenes → honest estimate 40–46 KB: tight. Gate: H-01 builds and measures a stub heroes
  bundle (art + CSS), H-02 adds the director; above 38 KB at H-02 the Risk-1 cuts are applied before H-05. Over 45
  after the cuts → stop and ask Moni; never raise it silently. (H-09, DECISIONS) The template's bundles are minified with
  terser (as this estimate was) and the art's line breaks are dropped in the template: 45.77 → 44.98 KB with H-09.
  (H-13, DECISIONS) Raised to **48 KB** with Moni's leave: the block measured 45.07 KB with the random cast and the
  mascots' list; 45.07 + 2 KB headroom, rounded up. (H-14, DECISIONS) Raised to **51 KB**: 48.72 KB measured with
  Stichy, + 2 KB headroom, rounded up. (DECISIONS 2026-12-10) Raised to **52 KB** with Moni's leave: 51.5 KB
  measured with the heroes' German texts. (DECISIONS 2026-12-14) Raised to **100 KB** by Moni: 54.2 KB measured with
  MonkY and MishiMaus (ten heroes), the rest is room for later heroes.
- `checkTemplateBudget` strips the two heroes blocks (like the fonts) before measuring; `PLAYER_TEMPLATE_BUDGET_KB`
  stays 80 (today 74.4; main-side hero code — cast holder, switch, view hooks, board/final/tie layouts in
  `player/src/styles`, menu, 3 texts — expected 2–3 KB of the 5.6 KB headroom; measured at H-06 and H-08).
- `checkHeroesBudget(html)`: gzip of the two blocks' contents; FAILS when either block is missing (a budget that
  silently passes is no budget). Report line: `Quiz player heroes … KB gzip (budget 45 KB)`.
- `checkNoHeroesUpFront(distDir, files)`: Home's first load and the quiz first open contain no `HEROES_MARK`
  (the 75 KB first-open budget holds because the heroes sit behind two dynamic imports; this keeps it so), AND the
  app build has an `assets/miniapp-quiz-heroes-*.js` chunk containing `HEROES_MARK` (else the check proves nothing).
- Tests in `scripts/size-heroes.test.ts` (both checks, missing block fails, marker found fails).

## 2. Data
- `Team` gains required `hero: string` (an id of `HERO_IDS`) and `colour: number` (0–11, an index into the
  catalogue's 12 colours; distinct per game). Index, not hex: theme-free, easy to validate, art stays in heroes/.
- `GameState.heroes?: false` — left out = on (like `sound`); saved only when off. **Since H-15 (0.44.0, DECISIONS 2026-12-01):**
  `GameState.heroes?: true` — left out = off; a new game is off unless this device's last choice was on; "Heroes" on the Teams screen.
- Actions: `{ type: "setHero"; teamId; hero }` (unknown id or same hero → same state) and
  `{ type: "setHeroes"; value: boolean }`. Colours are not picked by hand in 0.42.0 (Open question 4).
- Assignment (`game/cast.ts`): a new team gets the least-used hero (ties → catalogue order: wizard, banana-nerd,
  banana-grump, banana-goof, alien, duck, unicorn) and the lowest unused colour. Teams 1–7 therefore get the
  prototype's pairs (wizard blue, nerd red, …); teams 8–12 repeat heroes in new colours. `firstTeams`, `addTeam`
  use it; `removeTeam` and `restart` keep everyone's hero. **Changed by H-13 (DECISIONS 2026-11-30):** a new game's
  and an added team's hero is drawn at random on the host's side (distinct families first, then the other bananas,
  then fewest uses), the move carries it; team names default to the heroes' names; every mascot is declared once in
  `player/src/mascots.ts` (`docs/quiz-creator/MASCOTS.md`).
- `save.ts`: `SAVE_VERSION` stays 1 (optional additions, as `sound`/`lang` were). `readTeams` keeps a known
  `hero` and an in-range `colour`; then `castTeams(teams)` walks in team order and fills a missing / unknown hero
  and a missing / out-of-range / duplicate colour by the rule above — so an old save gets heroes by team order
  (team i → `HERO_IDS[i % 7]`, colour i). `heroes: false` is read only when exactly `false`.
- Channel / audience: no protocol change (`CHANNEL_VERSION` 1): the state already travels whole; teams now carry
  `hero`/`colour`. A state without them (older host build after a service-worker update, hand-made e2e states)
  still draws: every view resolves heroes with `heroOf(team, index)` (1.2; unit-tested).
- Redraw keys: `ui/stage.ts`, the panel's previews (`stage.ts:148`) and controls (`panel.ts:58`) add
  `heroes:<on|off>:<cast ready>` to their key, so the switch and the chunk's arrival redraw every view (new
  `Stage.redraw()` and `Panel.redraw()`). `scoreDigest` (teams included) already redraws board/final/tie on a hero
  change. `teamDigest` (teams, score entry, panel controls) holds only ids, and stays so (rebuilding would drop the
  field being typed in): those views mark each hero slot `data-qh-key="<hero>:<colour>"` and their `sync` swaps the
  figure inside the slot when it differs — the slot and the hero button stay, so focus stays.

## 3. Screens, lifecycle, layout

### 3.1 Main-side seams (H-06)
- `ViewContext` gains `arrived: boolean` (live stage, a previous draw of ANOTHER screen index) and
  `before: GameState | null` (the state this stage showed last). `DrawnView` gains `destroy?()`, called wherever a
  view is dropped: the stage on replace and in `Stage.destroy`, the panel when it replaces controls or previews
  and in its own destroy (today none of these frees a view). This is how "next during a scene" stops timers, WAAPI
  animations and the 600 ms rename-wave timer; unit tests for all four places.
- Scene start: a view never runs its scene in `stage()` (it is built outside the page, `stage.ts:156`). It runs from
  the first `layout()` after the rAF pass (`stage.ts:165`), once the board fit is final; the hero stage's width is
  read then and is the width later resizes are compared with (`skip` only on a real change after that).
- Presenter mode (`player.ts:79-82` shows only the panel): `startPresenting` calls `destroy` on the live view's
  scene (end state); the first `stage.show` after presenting ends is a first draw (`arrived` false), not a replay.
- Reactions: a redraw of the SAME screen on the live stage (scoreDigest / teamDigest changed) gets
  `reactions(before, state)` → tiebreak point added, winner picked, team added, hero changed; they play in `end`
  mode (one short animation on that hero, no scene). Pure function, unit-tested; e2e in H-07/H-09.
- `PlayEnv` gains `cast` (1.5) and `openDialog?` (host only; `player.ts` wires `toggleDialog`). `player.ts` has 246
  counted lines: new wiring goes to `ui/heroes-wiring.ts`, not into `player.ts`.
- `Stage.redraw()` / `Panel.redraw()` (cast ready, switch) redraw the current state without `arrived`.
- `views/heroes.ts` (main): `heroesOn(context)`, `heroMode(context)` → `"play" | "end" | "still"` and thin calls
  into the API returning `null` when off / not loaded — today's DOM is then untouched.
- (H-06, DECISIONS) `ViewContext.isLive` too (`heroMode` needs live vs preview/panel); `Stage.rest()` (in `attach()`)
  ends the live view and makes the next show a first draw; while heroes are on and loaded each drawn view root carries
  `data-hero-mode` (`play`/`end`/`still`); `Cast.onFailed()` feeds the one "Heroes did not load…" toast (wording: review after H-08).

### 3.2 Modes (every hero element)
| Mode | When | Behaviour |
|---|---|---|
| `play` | live stage, `arrived` | the screen's scene plays once; `next`/`back`/jump destroys it at once |
| `end` | live stage, first draw (reload, language change, audience opened mid-game, presenting ended), redraw of the same screen (score fixed in the S dialog, cast just loaded, switch toggled), `sync` | end state; idle loops only, no tail; reactions (3.1) allowed |
| `still` | host panel previews (`isLive: false`), score/scoreboard heads, picker options not focused | `.qh-still` — no CSS animation at all, end pose |
| reduced motion | `prefers-reduced-motion: reduce` | `play` → `end` with a 250 ms opacity cross-fade of the hero stage; poses held by the pack's `--ch-pose`; captions show the final line; no confetti (review after H-11; it falls only a few times with motion too) |

Both windows play from the same state with a deterministic plan; timing may drift by the message's latency only.
A resize that changes the hero stage's width during a scene skips to the end (prototype rule), so nothing the
heroes do may change that width: the fit (3.4) never touches it, the caption reserves two lines from the start, a
font load changes text only. The scenes never touch the game: no ticks, no state, the reducer stays pure.

### 3.3 Teams screen (stage + host panel list)
The figure (idle off: `still`, one `wave` at a time) takes the number badge's slot; the number becomes a small
overlay on its corner — no extra width, so the name keeps today's room (M9: every field ≥ 180 px with 12 teams on a
360 px phone; the upright two-column audience list). M9 is measured with a stub figure before any styling. Host
(`canEdit`): the slot is a button `qh-pick` (≥ `--qp-touch`, `data-focus="hero-<id>"`), `aria-label` "1. Hero of
Team 1: Quizmage the Wizard. Change" (the number it shows first: WCAG 2.5.3, review after H-08; replaced by H-13 and
its review: "1. Hero of Owls: B1. Change", or "1. B1. Change hero" when the team bears its hero's name); it opens the dialog "Choose a hero" with the picker (1.2: buttons with
`aria-pressed`; arrows move focus, Enter/Space choose; each option idle when focused or hovered, else `still`).
Choosing closes the dialog FIRST, then dispatches `setHero`; `sync` swaps the figure inside the same button (2), so
focus returns to it. Audience: figures only. Wave (a reaction, 3.1): an added team waves; a rename waves once the
name has been unchanged for 600 ms (no wave per keystroke). Hint line (host): "Tap a hero to change it." (since the H-13 review "Select a hero to change it." — a mouse too)
(H-07, DECISIONS) The hint is `picker.hint` of the heroes' words (AC6's character bound), the added-team wave compares
`before` ids inside the heroes; the host's button is a finger high and ¾ of it wide; the options use the menu's buttons.

### 3.4 Board ("Standings") — the hero stage
`V = 5`: blocks 1–3, ground spots 4–5 (fewer teams → fewer places), others off stage; the list stays (rank, name,
bar, total, movement) and is the only place of 6th+. Order on stage = `standings()` order (ties keep entry order);
blocks keep their position numbers, the list shows shared ranks.
- prev = `standings(state, previousRound)` order. No previous round, or every previous total 0 → **entrance**
  (`planEntrance`: from 5th to 1st, each walks in through the right door, waves, steps into its place — the leader
  last). Totals all 0 now → **row**: the first `min(teams, 5)` in entry order on the ground, waving in turn.
- Change → `plan(prev, next, { V: 5, how: "mixed", seed })`, `seed = sceneSeed(roundId, prev, next)` = FNV-1a 32
  of `roundId|prev.join()|next.join()`; the planner's own `pickHow` alternates push/magic per takeover from it
  (logic unchanged). Same input, same scene on every window; a test shows both kinds occur and are stable.
- Order unchanged (common) → **standings** scene: `+N` bubbles, the others clap (grumpy ones sourly), caption
  `scene.standings`. No points at all this round → end state only.
- `+N`: at scene start a gold bubble pops over every hero that gained points (staggered 120 ms), rides with the
  actor, stays in the end state over the name tag. No bubble for 0.
- Caption under the stage (visible, `aria-hidden`, height of 2 lines reserved, the prototype's merge rules; 40-char
  names wrap inside it). Announcement: one persistent visually hidden `role="status"` element on the stage (beside
  `.qp-cue`, `stage.ts:119`), its text set after the view is in the page, once per arrival: "After History: 1.
  Owls, 2. Foxes, 3. Bears" (a live region inserted with its text is not announced).
- Headroom: the hero stage reserves above the podium the largest keyframe lift (`win` jump, arcs to place 1) and
  clips its layer to its own box, so no peak covers the heading; boxes are checked at the animation peak (e2e
  seeks `getAnimations()` to the peak), not only in the end state.
- Layout (root gets `data-heroes`):
  - wide, ≤ 8 teams: head on top; `grid-template-columns: minmax(0,1.25fr) minmax(0,1fr)` — hero stage + caption
    left, list right in one column (split off).
  - wide, 9–12 teams: hero stage on top (≤ 42 % of the canvas height), list below in the existing two columns.
  - tall (upright phone): head, hero stage (width-bound, ≤ 46 % of height), caption, list.
  - compact (landscape phone, scale < 0.46): as wide; actor height from the pane's height too:
    `--h: min(16.5cqw, calc((100cqh - var(--g)) / 3.1))` — `container-type: size` on a pane with a DEFINITE height
    (its grid row is `minmax(0,1fr)`; size containment ignores content, an auto row would collapse to 0); `--g` is
    declared on the pane.
  - Fit: the board view's `layout()` steps `--qh-fit` (1 → 0.6, 0.05 steps) on the LIST and head only, while the
    list overflows or the head, hero stage, caption and list boxes overlap (`partsOverlap` exported from
    `render/fit.ts`, the slide fit's own test); the hero stage's width never depends on `--qh-fit` (3.2). Nothing
    of the hero stage covers text; flights stay inside the stage box (prototype cap).
(H-08, DECISIONS) `prev` = totals before the round in the heroes (`total − gained`); the status line is made by the
heroes beside the live canvas; the heroes' grid holds stage, caption and list (side ≤ 8 / top 9–12, caption beside the
stage in top); the list beside the stage reuses the upright list (`data-shape="tall"`, unlayered main CSS); no `cqh`:
a wide canvas is ≥ 900 high, so a phone on its side is laid out as wide.
(H-14, DECISIONS 2026-12-01) **Points and shared places.** Every actor shows its team's points in a chip under its name
tag (`.qh-points`, the same on a block and on the ground; on a `data-small` stage the number alone, larger); block 3
is 0.48 of an actor high and the ground 0.42, so tag and points stand over the place's number. Teams that share a
`standings()` rank stand side by side on that rank's block: `slotModel(V, ranks)` keeps one slot per place and lays
the places out by rank groups (rank 2's · rank 1's · rank 3's · the ground's, within a group as without ties), one
block or ground mark per group, a rank nobody holds has none (1, 1, 3: no block 2). A scene's steps play on the blocks
of the ranks before the round (`Plan.ranks.prev`), then `regroup.ts` reshapes the blocks and hops the heroes onto
those after (650 ms, before the scene's end); the planner keeps level teams in their order before (`levelInOrder`), so
nobody fights over a shared place. The caption's height is held at its tallest text of the scene before the board's
fit (`reserveCaption`), so a caption never cuts the list mid-scene.

### 3.5 Tie
Each `.qp-tie-card` gets a hero figure at its top, above the name; today's crown keeps its meaning and moves onto
the picked winner's hero head. Arrival: cards left of the middle face right, right of it face left; each shakes a
fist toward its neighbour (staggered), then sulks between fists. Reactions (3.1, the tie screen redraws on each
change): tiebreak point added → that hero cheers 1.6 s; winner picked → winner cheers (loop), the others sulk.
Previews: `still`.

### 3.6 Final ceremony
The hero stands in `.qp-podium-team` in place of the trophy/points icon (1st larger). Arrival: winner waves, at
900 ms the win jump with the trophy in hand (unicorn: on its horn — `cup` data) and confetti (layer behind the
texts: never over a name or points); 2nd claps, 3rd claps grumpily (grumpy heroes always clap grumpily), places 4+
in the rest list get small figures that clap; the last place sulks when there are more than 3 teams. Caption line
under the podium: "Award ceremony! Owls win the cup, Foxes applaud, Bears clap sourly and Moles sulk." Shared
first place (`finalStandings` gives several rank-1 lines when no tiebreak winner was picked; the view already
titles it `final.winners`): all rank-1 heroes wave and jump together, nobody holds the trophy — it stands on the
block between them; caption `ceremony.share` "Owls and Foxes share the win"; then 2nd/3rd as above by rank. A game
without points: no ceremony, heroes `end`. Fit: `layout()` steps the figure size down until the body fits.
(H-14, DECISIONS 2026-12-01) The podium holds every team ranked 1–3, one step per rank: level teams stand side by side
on one step and one block (a shared win's cup stands at the top of that block, its number at the foot); places 4+ stay
in the list.
(H-09, DECISIONS) One door for every scene: `HeroesApi.scene(context, view, mode)` (replaces `board()`), called by the screen
slot; views hand plain data in `DrawnView.heroes`. The final's fit zooms every part but the confetti (`--qh-fit` 1 → 0.5), the
figures keep their size; the tie keeps the figure fit; an upright tie of four or more shows two columns (main CSS).

### 3.7 Small heroes elsewhere (restrained) and where never
Allowed: a head (catalogue crop, `still`) beside each team name in score entry (stage + host panel), board list
rows, the S scoreboard dialog, the break's standings card; small figures in the final's rest list. Score entry
extra: when a team's points go up on a live stage its head hops once (400 ms transform; none under reduced
motion). Never: title, rules, question, answers, pyramid, Safe, the cue, the black screen, the menu, the creator
(thumbnails, preview, print), the slide renderer (`render/` stays hero-free), and nothing animated in previews.
(Amended 2026-12-01, tiebreak TB-08, DECISIONS) Also allowed: the shootout's opening (`shootout`: the level teams'
heroes on a gold block "1" march to a chalk line, ≤ 5 idle after, more still) and a tiebreak answer (`shootout-answer`:
a score-entry screen — a small full `still` figure in each team row; at the reveal scorers cheer and missers sulk
1.6 s, a team knocked out trudges one cycle; the winner cheers on, the one loop there). Never the tiebreak question.
(H-10, DECISIONS) The heads are made on the main side from the heroes' own `figure()` (`views/heroes.ts` `heroHead`,
`styles/heads.css`: one crop for every hero in a disc of the team colour), so the heroes block (75 bytes left) does not grow;
the break's standings carry the head after the place and leave it out in a row under 7em (12 teams, two columns, wide).

### 3.8 Themes and shapes
Both stage themes through tokens (ink, chip, gold, medal on `light-dark`); halo only on the dark sky. Checked at
1280×720, 1920×1080, 390×844, 844×390, in the app and in the exported file (H-11, docs images).

## 4. Texts (EN · BG). Grammar: EN names bare with plural verbs (British collective); BG names in „…" with
singular verbs („Левски" победи) — correct for any typed team name. `{{a}}`, `{{b}}` are filled with that quoting.
Main (`i18n/en.ts`, `bg.ts`): `menu.heroes` "Heroes on stage" · "Герои на сцената"; `menu.heroesHint` "Each team
has a hero that acts out the standings and the award ceremony." · "Всеки отбор има герой, който разиграва
класирането и награждаването."; `teams.heroHint` "Tap a hero to change it." · "Докосни героя, за да го смениш." (H-13 review: "Select a hero to change it." · "Изберете героя, за да го смените.", polite plural)
Heroes (`heroes/words`):
| Key | EN | BG |
|---|---|---|
| ~~name.wizard … unicorn~~ | H-13: hero names are proper names, the same in EN and BG, in `mascots.ts`: Quizmage · B1 · B2 · B3 · Resident · Big Quizzard · Horny | |
| magic.wizard | cast stars at {{b}} | омагьосва {{b}} със звезди |
| magic.banana (3 bananas) | pelt {{b}} with bananas | замерва {{b}} с банани |
| magic.alien | fire hearts at {{b}} | обстрелва {{b}} със сърчица |
| magic.duck | turn round and splash {{b}} with water | се обръща и напръсква {{b}} с вода |
| magic.unicorn | fire their horn at {{b}} | изстрелва рога си по {{b}} |
| scene.magic | {{a}} {{magic}} and take {{place}} | {{a}} {{magic}} и взема {{place}} |
| scene.push | {{a}} push {{b}} off {{place}} | {{a}} избутва {{b}} от {{place}} |
| scene.enter | {{a}} walk on and wave to everyone | {{a}} излиза на сцената и маха на всички |
| scene.stepIn | {{a}} take {{place}} | {{a}} заема {{place}} |
| scene.off / edge / toPlace | {{a}} fly off the stage / all the way to the edge / straight to {{place}} | {{a}} изхвърча от сцената / отлита чак до ръба / отлита право на {{place}} |
| scene.landOn | {{a}} land right on {{b}} | {{a}} тупва право върху {{b}} |
| scene.getup / sulk / fist | {{a}} get up dazed / sulk: off the podium / get up angry and swear revenge on {{b}} | {{a}} става замаян / се цупи: вън от подиума / става ядосан и се заканва на {{b}} |
| scene.exit | {{a}} leave the stage, heads down | {{a}} напуска сцената с наведена глава |
| scene.row | Everyone is here. Waiting for the first points. | Всички са тук. Чакаме първите точки. |
| scene.standings | Standings: {{list}} | Класиране: {{list}} |
| live.after | After {{round}}: {{list}} | След {{round}}: {{list}} |
| place (`{{nth}}` = ordinal, H-05) | 1st place … 5th place | 1-во място · 2-ро място · 3-то място · 4-то място · 5-о място |
| gained | +{{n}} | +{{n}} |
| ceremony.win / clap / grumpy / sulk | {{a}} win the cup / {{a}} applaud / {{a}} clap sourly / {{a}} sulk (H-09: one part per team, joined as a list) | {{a}} печели купата / {{a}} ръкопляска / {{a}} ръкопляска неохотно / {{a}} се цупи |
| ceremony.line | Award ceremony! {{parts}}. | Награждаване! {{parts}}. |
| ceremony.share | {{list}} share the win | {{list}} делят победата |
| ~~tie.standoff / tie.won~~ | removed in H-09: the tie has no caption (§3.5) | |
| picker.title / button / short / team / current | Choose a hero / {{n}}. Hero of {{team}}: {{hero}}. Change / {{n}}. {{team}}. Change hero / Team {{n}} / chosen | Изберете герой / {{n}}. Героят на {{team}}: {{hero}}. Смени / {{n}}. {{team}}. Смени героя / Отбор {{n}} / избран |
A test holds `bg` to `en` (same keys) like `test/relang.test.ts`; Moni reads the BG lines at the gate.

## 5. Tasks (one builder each; every task ends with `pnpm verify` green; e2e as named)
| # | Task | Files | Tests / checks |
|---|---|---|---|
| H-01 | Art, rig and pack into the repo; SVG reader; `play()`; figure | `heroes/art/*.svg`, `art/markup.ts`, `rig/{play,figure}.ts`, `catalogue.ts`, `styles/{palette,rig,paint,pack,figure}.css` | `heroes/markup.test.ts` (each hero parses, has `.ch .ch-all .ch-body .ch-head .ch-prop .ch-fx-spark`, `style` → CSSOM, rejects `on*`/entities/`script`/`href`); clones carry the style values, not a `style` attribute; `heroes/tokens.test.ts` (0 findings, rig/paint literals and hooks replaced, `.ch` defaults); `play.test.ts` (jsdom: kinds, `--d`, `--ch-air`, stop); a ring test (each hero shows its team colour, grump/goof by `.qh-ring`); stub bundle (art + CSS) built and measured |
| H-02 | Planner, simulate, route, schedule, captions (pure) | `heroes/director/{planner,simulate,route,schedule,schedule-steps,captions}.ts` | `planner.test.ts`: the prototype self-test ported — all 120 perms of 5 and 720 of 6 (V 5) × push/magic/mixed, 300 seeded 7/8-team (V 3–5), 600 seeded 7-team (V 5, rng 7) → `simulate` ok; presets swap12, magic31, intoTop3, dropOut, shuffle (rng 172) give the recorded step strings; ids `__proto__`/`constructor`; `planEntrance` simulates; `sceneSeed` stable and over a sample both push and magic occur; stub bundle + director measured (≤ 38 KB, else Risk-1 cuts). `schedule.test.ts`: ops sorted, t ≥ 0, every moved team arrives once, rate makes played time ≤ `T.LIMIT/T.BASE` (longest 6/7-team chain ≈ 7.9 s), ≤ 2 merged captions |
| H-03 | Data: cast, Team fields, switch, actions, save | `game/{cast,state,step,create,save}.ts`, `test/helpers.ts` | `cast.test.ts` (least-used + catalogue order, 8th team = wizard colour 7, colours distinct to 12, `castTeams` dedupes); `game.test.ts` (setHero, setHeroes, add/remove/restart keep heroes, same-state returns); `heroOf` (missing / unknown fields); `save.test.ts` (old save → heroes by order, unknown id falls back, bad/duplicate colour fixed, `heroes:false` round-trip, left out = on); `game.property.test.ts` gains `setHero` / `setHeroes` in its action generator |
| H-04 | Seam, bundles, budgets, lint | `hero-types.ts`, `hero-cast.ts`, `player-types.ts`, `audience.ts`, `standalone.ts`, `heroes/{index,standalone}.ts` (API stubs), `build.ts`, player `package.json` export, `miniapp/src/play/{run,audience,heroes}.ts`, `miniapp/src/styles/heroes.css`, `scripts/size-check.ts`, `eslint.config.js` | DECISIONS entry first, then `build.test.ts` (two blocks of each, policy lists both pairs of hashes, `check()` on the heroes bundle, main script lacks `HEROES_MARK`, heroes script has it); `lint.test.ts` (1.1); no `securitypolicyviolation` on the template with cloned figures in chromium, firefox, webkit; `size-check.test.ts` (missing block fails, no heroes chunk in the app build fails); `hero-cast.test.ts` (sync value, lazy once, failure → null); `pnpm build && pnpm size` shows both lines |
| H-05 | Stage runtime, motion, fx, hero texts | `heroes/director/{stage,motion,fx}.ts`, `heroes/words/*`, `styles/stage.css` | `stage.test.ts` (jsdom, fake timers; WAAPI, `getBBox`, `matchMedia`, `ResizeObserver` stubbed; `run` only after the settled layout, a width change after start skips and sets `data-skipped`; `run` resolves, `skip` → end state, `destroy` clears every timer, reduced motion → end + final caption); `words.test.ts` (keys match, BG quoting, ordinals) |
| H-06 | Main seams + menu switch | `views/context.ts`, `views/heroes.ts`, `ui/stage.ts`, `ui/panel.ts`, `ui/menu.ts`, `ui/heroes-wiring.ts`, `env.ts`, `player.ts`, `i18n/{en,bg}.ts` | unit: `arrived` only on a live stage after another index and false on the first show after presenting; `destroy` called by stage replace, `Stage.destroy`, panel replace, panel destroy; stage + panel keys change with switch and cast; `reactions(before, state)`; switching on calls `cast.want()` on the host; a failed load (`cast.hasFailed()`) is reported once through `notify` + `t()` ("Heroes could not be loaded"); the `cast` wiring leaves `player.ts` for `ui/heroes-wiring.ts` (player.ts is over 300 lines); e2e: opening the audience window mid-scene ends the host scene, closing it does not replay; e2e: switch off → no `[data-qh]` anywhere, saved over reload |
| H-07 | Teams screen + picker (stage and host panel) | `heroes/{scenes/teams,picker}.ts`, `styles/picker.css`, `views/teams.ts` | e2e `quiz-heroes.spec.ts`: pick by mouse and by keyboard (arrows, Enter, Escape), panel list too, focus back on the hero button, stage + panel + audience show the new hero (sync swap), wave on add; M9 still green (measured first with a stub figure); axe on the open picker |
| H-08 | Board scene | `heroes/scenes/board.ts`, `views/board.ts`, `styles/board.css` (data-heroes layouts), `render/fit.ts` (`partsOverlap` export) | e2e: scene reaches `data-scene="done"` with no `data-skipped` and `data-ops` = planned ops; actors' `data-place` = standings on the audience window's live stage, host `still` preview in its end state; unchanged order → standings scene; live text announced once (persistent status element); next during the scene moves on and leaves no running animation; previews `still` (0 animations inside `[data-card="now"]`); entrance after round 1; empty row; reduced motion → done at once; no overlap / nothing outside the canvas at 1280×720, 1920×1080, 390×844, 844×390 with 4, 8 and 12 teams and 40-character names, checked at the animation peak too |
| H-09 | Tie standoff + final ceremony | `heroes/scenes/{standoff,ceremony}.ts`, `views/{tie,final}.ts`, `styles/final.css` | e2e: tie heroes face each other; winner pick → cheer/sulk; final: trophy in the winner's figure, confetti count > 0 (a few falls; none under reduced motion, review after H-11), last place sulks with 5 teams; shared first (no tiebreak winner) → all winners jump, trophy on the block, `ceremony.share`; tiebreak point → reaction cheer; fit at the 4 viewports with 40-char names |
| H-10 | Small heroes | `views/{score,board,final}.ts`, `ui/{scoreboard,curtain}.ts`, `heroes/rig/figure.ts` (head) | e2e: heads in score entry, board rows, S dialog, break card; hop on +1 (none under reduced motion); no head covers text (box checks) |
| H-11 | Whole-feature e2e + export | `tests/e2e/quiz-heroes.spec.ts`, `quiz-heroes-export.spec.ts`, `scripts/a11y-screens.ts` | exported file offline: no request, no `securitypolicyviolation`, board scene plays, audience window from the file; axe on teams, picker, board, tie, final (both themes); existing `quiz-*.spec.ts` unchanged and green |
| H-13 | Random cast, hero names, team names from heroes, one mascot registry (Moni 2026-11-30; runs before H-12's docs) | `mascots.ts`, `game/{cast,create,team-names,heroes-step,step}.ts`, `heroes/{catalogue,picker}.ts`, `heroes/words/*`, `views/teams.ts`, `docs/quiz-creator/MASCOTS.md` | `cast-draw.test.ts`, `team-names.test.ts`, `mascots.test.ts`; e2e: a new game's four teams of four families named after their heroes, a new hero renames an untyped name, a typed one stays; other specs fix the cast (`fixedCast`) |
| H-14 | Points on the podium, shared places together on their block, Farty, Stichy (Moni 2026-12-01; H-14a = names and Stichy, H-14b = points and shared places) | `heroes/director/{route,planner,order,regroup,stage,stage-actors,stage-ops,motion}.ts`, `heroes/scenes/{board,board-plan}.ts`, `views/final.ts`, `styles/final.css`, `heroes/styles/{stage,final}.css` | planner/slot model/stage tests for shared ranks at 1, 2, 3, all level, 12 teams; e2e: points on every hero, level teams on one block, no text over another, the list whole after every caption (also on a slow network) at 4 sizes with 2/3/6 sharing; final with 2/3/6/12 level |
| H-12 | Docs, records, release 0.42.0 | §6 | shots under reduced motion and after `data-scene="done"`; `pnpm docs:check`, `pnpm docs:images`, `pnpm verify`, five-browser `ci.yml` run on the PR |

Checks per task: `pnpm verify` (generate + lint + typecheck + test + docs:check + build + size). E2E locally after
`pnpm build`: `pnpm exec playwright test tests/e2e/quiz-heroes*.spec.ts --project=chromium --project=mobile-chrome`
(+ `--project=webkit --project=firefox` from H-08), and from H-06 on the whole `tests/e2e/quiz-*.spec.ts` in `chromium` +
`mobile-chrome` (projects `chromium`, `webkit`, `firefox`, `mobile-chrome`, `mobile-safari` in CI). An existing
spec that fails is a hero bug to fix in hero code; changing one needs a DECISIONS entry first. `quiz-walk.spec.ts`
fingerprints the page text, and a caption changes over time: from H-08 the walk emulates reduced motion (caption
shows its final line at once) — a setup change recorded in DECISIONS, not a weaker check.

## 6. Docs and records (H-12; English; Moni reviews in Bulgarian)
- `docs/DECISIONS.md` (2026-11-30): heroes folder + bundle seam; `PLAYER_HEROES_BUDGET_KB` 45 and the template's two
  blocks; art imported from the approved prototypes (renames, palette on `:root`, BG labels removed); SVG subset
  reader instead of DOMParser; `Team.hero/colour`, `GameState.heroes` left out = on, save v1, assignment rule;
  push/magic via `sceneSeed` (round + both orders) into the unchanged planner; the two-block `build.test.ts` expectation; the walk spec's reduced motion; the team-colour ring; play-once / end / still rule; caption grammar EN/BG; V = 5, entrance and row
  rules, ties; where heroes never show; the token-check gap of `player/src/styles` (finding, not fixed here).
- `CHANGELOG.md` `[0.42.0] - <date>`: Added — heroes for teams, picker, standings scene, tie standoff, award
  ceremony, small heroes, menu switch; Changed — board layout with heroes, exported file carries heroes.
- `docs/quiz-creator/SPEC.md` new §11 "Heroes on stage (2026-11-30)" (rules, screens, acceptance criteria: the e2e
  list of H-11); §6 flow line mentions heroes; `PLAN.md` "Slice 8 — heroes (0.42.0)" → this file.
- User docs (docs-writer): `docs/how-to/play-a-quiz.md` (choose heroes, what plays when, switch off),
  `docs/reference/settings.md` ("Heroes on stage"), `docs/reference/limits.md` (8 heroes since H-14, 12 team colours, 5 places
  on stage); images by `tests/docs/shots.ts` → `pnpm docs:images` (teams with heroes, picker, board end state,
  ceremony under reduced motion — light + dark); wiki follows from docs.
- Help EN/BG (`miniapp/src/help.ts`, both languages in that file, `bg:` from line 76): "Heroes" entry; `README.md` feature line; `docs/ASSETS.md`
  hero art provenance; `app.config.ts` + root `package.json` → 0.42.0; `STATUS.md`.

## 7. Risks and open questions (recommended answers; Moni delegated)
1. **Heroes block over 45 KB.** Strip path numbers to one decimal in the imported SVGs, drop keyframes no scene
   uses (`pull`; `fall` only if `land` does not borrow from it). Never raise either budget silently.
2. **Phones with 12 heroes.** Idle loops only on board/tie/final and the shootout's opening (≤ 5 on the podium stage
   or the shootout's line, ≤ 12 small `still` figures elsewhere); on a tiebreak answer only the winner's cheer loops
   (amended 2026-12-01, TB-08); teams screen `still` + one wave; the picker animates the focused option only.
3. **Existing e2e with heroes on by default.** Heroes are additive, `aria-hidden`, and keep every selector and text;
   failures are layout bugs in hero code. Off is proven by H-06's "no `[data-qh]`" check.
4. **Team colour picking.** Not in 0.42.0 (auto, distinct); a later picker can reuse `colour`. Recommended.
5. **Ties on the podium.** Stage order = `standings()` order; blocks numbered by position; list and live text show
   shared ranks. Recommended — a block per shared rank would break the prototype's layout.
6. **Replays.** A scene plays on every arrival (also after Back → Next); first draws and redraws never play.
7. **Audience drift.** Accepted: same plan, end state identical, no timing sync messages.
8. **Firefox** (not WebKit, as first written): `getBBox` on non-rendered SVG throws → prototype fallbacks kept, and
   scenes never run in a hidden stage (3.1). Prototype ran in Chromium only: H-08 adds `webkit` + `firefox` locally.
9. **Offline in the app**: the heroes chunk is precached like every asset; a failed load leaves today's screens.
10. **Taste (Moni at the gate, not blocking):** EN hero names, the five extra team colours (violet `#7C5CFF`,
    orange `#FF8A3D`, teal `#1FB5A8`, brown `#B07A4F`, silver `#C8CED9`), BG caption wording.
11. **Grump and goof show no team colour** (no part painted with `--c-hat`; teams 10–11 repeat them). Plan: the
    `.qh-ring` under every figure and head (no art change). Alternative for Moni at the gate: give both a
    team-colour accessory (scarf / band) — an art change, so only with his approval.

## 8. Critique log (independent review, 2026-11-30; each finding checked against the code / prototypes)
1. Hero change redraws nothing on `teamDigest` views — applied: `sync` swaps the figure by `data-qh-key` (§2, H-07).
2. ESLint blocks own imports, later blocks drop bans — applied: `heroes/words/`, `Lang` in `hero-types.ts`, bans repeated, lint test.
3. Token test cannot reach 0 — applied: literals → `--qh-ink/shadow/white`, hooks → tokens, `.ch` defaults, `panel.css` defined (§1.3–1.4).
4. Grump/goof show no team colour (confirmed in templates) — applied: `.qh-ring` on every figure/head; accessory is Risk 11 for Moni.
5. `chooseHow` impossible before `plan()` (confirmed `director.js:66-89`) — applied: `sceneSeed` + `how: "mixed"`, planner unchanged.
6. Scenes start before layout settles / resize skips — applied: run after the rAF layout, fit never changes stage width, `data-skipped`.
7. Presenter mode hides running scenes and replays — applied: end scene on `startPresenting`, first show after is not `arrived`, H-08 split.
8. Tie / Teams reactions contradict `end` mode — applied: `reactions(before, state)` on same-screen redraws (§3.1).
9. Inserted live region not announced — applied: one persistent status element, text set after insertion.
10. Shared first place undefined — applied: joint jump, trophy on the block, `ceremony.share`, e2e (§3.6, H-09).
11. Hero button would break M9 — applied: figure takes the number badge slot; M9 measured with a stub first.
12. `container-type: size` collapse — applied: definite `minmax(0,1fr)` row, `--g` declared.
13. Views not destroyed in panel / `Stage.destroy` — applied (confirmed `panel.ts:50-70`, `stage.ts:171-176`).
14. Late chunk does not reach the panel — applied: switch + cast in stage and panel keys, `Panel.redraw()`.
15. Size estimate optimistic — applied: 40–46 KB estimate, stub bundles measured in H-01/H-02, cuts before H-05; 45 kept.
16. Cloned `style` attributes vs CSP — applied: styles kept as data and set per clone; three-engine CSP check in H-04.
17. Build checks / `build.test.ts` — applied: `check()` on heroes bundle; changed expectation recorded in DECISIONS first.
18. State without hero/colour — applied: `heroOf(team, index)`, unit-tested.
19. Radio pattern misuse — applied: `aria-pressed` buttons in a group.
20. Unchanged order had no scene — applied: standings scene (bubbles, claps, `scene.standings`).
21. Peaks cover text — applied: reserved headroom, clipped layer, box checks at the peak.
22. Long names untested — applied: 40-char names in H-08/H-09 fit tests and the two-line caption.
23. jsdom stubs / browser — applied: four stubs; Risk 8 corrected to Firefox, firefox runs locally.
24. Docs and walk — applied: help BG in `help.ts`, shots under reduced motion, walk emulates reduced motion (DECISIONS).
25. `checkNoHeroesUpFront` vacuous — applied: requires the heroes chunk with `HEROES_MARK`.
26. Actors for every team ×3 — applied: actors only for teams on stage or entering/leaving.
27. Small gaps — applied: property test actions, crown wording, new wiring in `ui/heroes-wiring.ts` (player.ts 246 lines).

### Review after H-04 (2026-11-30; 12 findings, each checked against the code; DECISIONS 2026-11-30)
28. Plan file untracked — committed with the fixes. 29. STATUS stale — updated.
30. Silent load failure — `Cast.hasFailed()` + `console.warn` with the cause; the menu's message is H-06.
31. `game/**` (and `render/**`) blocks lifted the player-wide bans — repeated; lint test covers `game/cast.ts`, `render/slide.ts`.
32. `placesOn` unbounded (Infinity hung `slotModel`) — V held to 1–12, Infinity → 5; `slotModel` throws on a non-whole V.
33. `setHeroes` with no boolean `value` turned heroes off — ignored now (reducer test).
34. Audience wanted heroes only on `init` — every state with heroes on asks (unit test).
35. `simulate` was a test-only file in `src/` — moved to `test/heroes/`.
36. `size-check.ts` over 300 lines — heroes checks in `size-heroes.ts`; `player.ts` wiring moves in H-06.
37. `heroes/standalone.ts` "not imported" — a build entry like `src/standalone.ts`; warning accepted (DECISIONS).
38. Heroes could import `windows.ts` — banned. 39. `pack.css`/`rig.css` over the CSS size rule — DECISIONS exception.

### Review after H-08 (2026-11-30; 2 reviews, 20 findings, each checked against the code and the shots; DECISIONS 2026-11-30)
40. Heroes 44.3 KB of 45 — Risk-1 cuts: path data to one decimal, "pull", "fall" (but `ch-fall-twitch`, used by "land")
    and the unused `ch-on`/`ch-off` gone; a test holds every `data-anim` to `play()`'s table and every keyframe to a rule → 43.0 KB.
41. AC6 had ~60 characters → H-09/H-10 put their main-side work behind the heroes API; a task that still crosses the bound stops
    and asks Moni (re-baseline, or one OFL text for both fonts). This review's fixes left 12 characters.
42. `ui/stage.ts` 304 lines → `ui/screen-slot.ts` (pure move, own commit). 43. Failed load: text with a next step, shown as the
    switch's note (`cast.hasFailed()`). 44. Hero button label starts with its number (label in name). 45. Board scene starts on
    the first layout after a frame, not on any second layout. 46. Teams `destroy` ends a running wave. 47. The page's heroes
    global must have every API function; a missing one is logged. 48. `reactions()` (unused) removed; H-09 writes the tie's in
    the heroes. 49. Name tags hidden where a hero is < 80 px on the screen (phones, previews), a little larger elsewhere; the
    upright stage is lower from nine teams. 50. Canvas-px literals in the heroes' CSS: DECISIONS exception (like `player/src/styles`).
    Not changed: endless idle loops (Moni: the switch stops them), 33 × 44 hero button (H-07), picker scroll cue in landscape,
    stage size at 16:9 (grid of the plan); WebKit/Firefox e2e not runnable here (CI before H-09).

### Review after H-11 (2026-11-30; code review 10 findings + UX/a11y review 11, each checked against the code and the shots; DECISIONS 2026-11-30)
51. `player.ts` back under 300 lines: the redraw moves into `wireHeroes` (`shown()` getter). 52. `setHero`/`setHeroes` → `game/heroes-step.ts`.
53. The fit measured during the entrance: the player's `qp-rise` transform reached past the tie's cards and the final's list, so the
    heroes shrank to their smallest on every arrival (tie 17 × 20 px at 844 × 390). The screen slot runs the heroes' layout with the
    entrance at its end (`withEntranceDone`, main side: 0 bytes of the heroes block); tie step 0.05; rest-line heroes 2em (the row's height).
54. Confetti: painted under the view (checked), yet it shows between letters and through the dark theme's see-through surfaces →
    two falls per bit, then gone; none under reduced motion (was 40 static streaks). 55. Audience destroy stops the cast listener and
    drops its stage. 56. Teams: the wave queue recovers from a failed wave (logged); a swapped hero's running wave is ended.
57. `HEROES_API_PARTS` derived from a `Record<keyof HeroesApi, true>`. 58. `playedMs` → `test/heroes/director-helpers.ts`.
59. Ring a wider band (team colour reads on three bananas, Moni's ring kept); ground 0.3 × the hero, so tags at places 4–5 clear the
    numbers. 60. BG `ceremony.grumpy` „…" ръкопляска неохотно (was "пляска кисело").
    Not changed: 33 × 44 hero button and idle loops (as after H-08); picker heading / radio pattern (aria-pressed is the plan's §8 19;
    the group is named by the team; the heading would cost the heroes block bytes it does not have); app toasts over the hint.
    Open: heroes 46 064 of 46 080 bytes (16 left) — Moni chooses before H-12 (STATUS); five-browser `ci.yml` (WebKit, Firefox, Risk 8).
