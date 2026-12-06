# Mascots — how to add a hero

The heroes of the quiz player ("Heroes on stage", 0.42.0) are mascots drawn on one shared rig: eight now, in six
families (wizard, banana ×3, alien, duck, unicorn, bear; the last, Stichy, joined in 0.43.0). A mascot is
declared in **one place**: `miniapps/quiz/packages/player/src/mascots.ts` (DECISIONS 2026-11-30). Everything else
derives from that list: the hero ids (`HeroId`, `HERO_IDS`, `isHeroId`), the families of the random cast
(`game/cast.ts`), the default team names (`game/team-names.ts`), the picker's order, the heroes' catalogue and
its art (`heroes/catalogue.ts` finds `heroes/art/<id>.svg` by the id), and the tests that loop over heroes. What
the list cannot give is listed in the steps: the drawing, new colours (a paint class and its token) and a new
family's words.

The exact format of those pieces, the rules of the validator `pnpm mascot:check` and a ready-to-paste prompt that asks
an AI to make a new mascot are in [MASCOT-FORMAT.md](MASCOT-FORMAT.md); this page is the how-to around it.

## Add a mascot, step by step

1. **Draw it on the rig.** `heroes/art/<id>.svg`, `viewBox="0 0 200 240"`, root `<svg class="ch">`, the feet on
   y ≈ 228. Copy an existing drawing and keep its group structure: the animations move the rig's parts by
   class (below), so a part that is missing does not move. Only the small SVG subset of `heroes/art/markup.ts` is
   read (no `script`, no `on*`, no entities, no `href`); `style="…"` may only hold `transform-origin` and the
   sparks' `--sx`/`--sy` (it becomes CSSOM values, never an attribute). One tag a line keeps it readable; the
   build drops the line breaks. Colours are paint classes of `heroes/styles/paint.css` mapped to tokens of
   `heroes/styles/palette.css` (no hex in the art; the token check must stay at 0). The team's colour is
   `c-hat` / `c-hatd` (or the mascot's own class that uses `var(--c-hat)`). **New colours** → a paint class in
   `heroes/styles/paint.css` + its token in `heroes/styles/palette.css` (light and dark).
2. **Register it** in `MASCOTS` (`mascots.ts`): `id` (= the file name; never change it once released — saves
   carry it), `family` (a new family needs its magic words in `heroes/words/en.ts` and `bg.ts`, and the AI window's
   pictures wait needs `ai.waitMagic.<family>` in the creator's `i18n/en-ai.ts` and `bg-ai.ts`: TypeScript asks for both), `name` (a proper name, the same in every language; it is also a team's default name), and only
   what it needs of: `grumpy: true` (claps sourly), `parts` (optional rig parts its art has), `shot` (its magic
   is one projectile), `cup` (where the ceremony's trophy sits), `root` (per-character pack values such as
   `--fx-ox`, `--ch-wave-x`; see the header of `heroes/styles/pack.css`).
3. **Run the checks:** `pnpm mascot:check` (every registered mascot against the format: markup, rig parts and their
   places, sparks, pivots, paint classes and tokens, entry, words — [MASCOT-FORMAT.md §6](MASCOT-FORMAT.md#6-the-validator);
   part of `pnpm verify`), `pnpm exec vitest run miniapps/quiz/packages/player` (the art parses with every rig part,
   declared optional parts match the art, every drawing in `art/` is a mascot's and back, tokens, names unique),
   then `pnpm verify` — the heroes block has its own size budget (`scripts/size-heroes.ts`; a mascot adds about
   1–1.5 KB gzip). Check it in both themes on the teams screen, the board, the tie and the award ceremony.
   A missing drawing is caught by these tests only: `heroes/catalogue.ts` gives an empty figure in a build
   (`ART[id] ?? ""`), so the test run is the gate.
4. **Update the tests that pin the heroes on purpose** (they fail by design when the list changes):
   `test/mascots.test.ts` (the ids, names and families in order), `test/cast-draw.test.ts` (the draw with fixed
   random numbers), the cast lists in `test/game.test.ts`, `test/cast.test.ts`, `test/hero-of.test.ts` and
   `test/save.test.ts`, the default names in `test/team-names.test.ts`, the picker in `test/heroes/teams.test.ts`,
   `TEAM_PAINT` in `test/heroes/figure.test.ts` (every paint class on the team's colour: when the art has its own
   team-colour class), the docs draw in `tests/docs/shots.ts`, and the hero names the picker and the hero changes of
   `tests/e2e/quiz-heroes.spec.ts` read. The other e2e specs read a new game's team names through
   `castName` (`tests/e2e/support/quiz-ux.ts`, built from `firstTeams(12, String, () => 0)`), so they follow on
   their own.

## The rig

Every mascot has these parts (the eight drawings share them; `test/heroes/markup.test.ts` checks the main ones): `.ch-all` (the whole body, moved by most
animations), `.ch-body`, `.ch-head`, `.ch-face`, `.ch-eye-l`, `.ch-eye-r` (with `.ch-eye-open`, `.ch-eye-happy`,
`.ch-eye-dead`), `.ch-brow-l`, `.ch-brow-r`, `.ch-mouth` (`.ch-mouth-shut`, `.ch-mouth-open`), `.ch-arm-l`,
`.ch-arm-r`, `.ch-prop` (what the hand holds; the trophy's place), `.ch-leg-l`, `.ch-leg-r`, `.ch-shadow`,
`.ch-hat`, `.ch-hat-tip`, `.ch-beard`, and the effects `.ch-fx`, `.ch-fx-spark` (×5, the magic and the bursts),
`.ch-fx-glow`, `.ch-fx-flash`, `.ch-fx-orbit`, `.ch-fx-daze`, `.ch-fx-soul`.

Optional parts (`parts` in `mascots.ts`): `turn` — `.ch-turn` wraps `.ch-all`, so the hero turns round for its
magic (the duck); `horn` — `.ch-horn` in `.ch-head` and inside a `.ch-fx-spark` as the projectile (the unicorn).

## The animations

Set as `data-anim` on the root by `heroes/rig/play.ts` (`ANIMATIONS`); loops stay until replaced, "once" returns
to idle, "hold" ends in a pose:

| Loop | Once | Hold |
|---|---|---|
| `idle`, `walk`, `cheer`, `clap`, `clap-grumpy`, `sulk`, `trudge` | `push`, `pushed`, `cast`, `climb`, `getup`, `zapped`, `wave`, `shake-fist` | `land`, `win` |

The scenes (`heroes/scenes/`, `heroes/director/`) choose them; a mascot never needs its own.

## The /mascots playground (0.45.0)

An unlisted developer page, `https://simeontsvetanov.github.io/Quizzard/mascots/` (locally after `pnpm build`:
`pnpm preview`, then `http://localhost:4173/Quizzard/mascots/`), never indexed and in no sitemap, `llms.txt`, menu or
manifest. Everything on it comes from `MASCOTS` and the rig's `ANIMATIONS`, so a new mascot shows there with nothing
else to add:

- `#gallery` every mascot (name, family, id) in idle, in any of the twelve team colours;
- `#animations` one mascot in one animation: play, replay, 0.25× and a frame scrub (reduced motion: the end pose);
- `#scenes` the player's real stage, views and scenes on a small fake game of 2–12 teams with the mascots you pick:
  first points, a place swap (push first or magic first), level on one block, the tie standoff, the award ceremony
  and the tiebreak march, each with **Play again**;
- `#sheet` all mascots × all animations frozen at one moment (10–100 %), to check a new one at a glance;
- `#try` paste a mascot in the [format](MASCOT-FORMAT.md) (drawing, entry, paint, palette): the validator's findings,
  and the drawing on the rig when it has no errors. Nothing is saved or sent.

The header's **Motion** switch pauses every animation of the views; **Theme** follows the system or picks light/dark.
The page's CSP is the app's, tightened (no blob images, media or workers; `connect-src 'self'`).

Code: `miniapps/quiz/packages/miniapp/src/play/mascots/` (styles `src/styles/mascots.css`), the page
`app/mascots/index.html` + `app/src/mascots/main.ts`, built apart by `app/vite.mascots.config.ts` with its own size
budget (`scripts/size-check.ts`); e2e `tests/e2e/mascots.spec.ts`.

## Example: Stichy, a new family (the bear, 0.43.0)

Stichy is the one hero so far that needed every "new" in the steps, and nothing beyond them:

1. **Art:** `heroes/art/stichy.svg`, the rig's parts only and no optional part. Its paint classes have their own prefix `s-` (the
   others use `c-`, `b-`, `a-`, `d-`, `u-`, `l-`) in a block of `heroes/styles/paint.css`; the seams are `stroke-dasharray` in the classes
   (no new attribute in the art). Its eleven colours are tokens `--qh-bear*`, `--qh-thread`, `--qh-button*`, `--qh-heart*`, `--qh-needle` in
   `heroes/styles/palette.css`: one value each, as for every hero (the art does not follow the theme; only `--qh-halo` does). The team's colour
   is on the forehead patch, the bow tie (`.ch-beard`) and the tummy's heart.
2. **Register:** `{ id: "stichy", family: "bear", name: "Stichy", cup, root }`. `bear` is a new family, so `heroes/words/en.ts` and `bg.ts`
   have `magic.bear` ("throw stitched hearts at {{b}}" / "замеря {{b}} с плюшени сърчица"), and the random cast counts six families.
3. **Its magic needs no `shot`:** the five `.ch-fx-spark` groups are drawn as hearts, thrown from the needle's point (`--fx-ox` moves the
   land and win sparks back over the body). A hero whose magic is one projectile (the unicorn's horn) declares `shot` and its part instead.
4. **Tests** that pinned the seven heroes and now read eight: `test/mascots.test.ts`, `test/cast-draw.test.ts` (six families first, then the other
   bananas), `test/game.test.ts`, the cast lists in `test/cast.test.ts`, `test/hero-of.test.ts` and `test/save.test.ts`, the names in
   `test/team-names.test.ts`, the picker in `test/heroes/teams.test.ts` and `tests/e2e/quiz-heroes.spec.ts`, `TEAM_PAINT` in
   `test/heroes/figure.test.ts` (its team-colour classes `.s-t`, `.s-td`) and the docs draw in `tests/docs/shots.ts`. The heroes' size budget
   was raised for it (DECISIONS 2026-12-01).
