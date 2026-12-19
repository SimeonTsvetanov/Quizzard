# Mascot format — one mascot, made by hand or by an AI

A mascot (a hero of the quiz player) is **four small pieces of text**: a drawing on the shared rig, the paint classes
and the palette tokens it adds, and one registry entry (with the magic words when its family is new). This page is
the precise format of those pieces, the rules `pnpm mascot:check` holds them to, Stichy as the worked example, and a
prompt that asks an AI to make a new mascot in this format (§8). The steps to add a finished mascot to the app, and
the tests that pin the heroes on purpose, are in [MASCOTS.md](MASCOTS.md). Decisions: DECISIONS 2026-12-01.

## 1. The pieces

| Piece | Goes to | What it is |
|---|---|---|
| The drawing | `miniapps/quiz/packages/player/src/heroes/art/<id>.svg` | The mascot on the rig: the rig's parts by class (§2), colours by paint class (§3). |
| Paint additions | `heroes/styles/paint.css`, a block `/* \|\| <Name> … */` | One rule per new colour: `.s-f{fill:var(--qh-bear)}`. Left out when the art reuses existing classes. |
| Palette additions | `heroes/styles/palette.css`, a comment and its lines in `:root` | One token per new colour: `--qh-bear: #c98b55;`. Left out when no class is new. |
| The entry | `MASCOTS` in `miniapps/quiz/packages/player/src/mascots.ts` | `{ id, family, name, … }` (§4); `words: { en, bg, de }` when the family is new (§5, they go to `heroes/words/`). |

Everything else (the hero ids, the picker, the random cast, the default team names, the art bundle) derives from the
entry. The validator checks the four pieces together, before any of them is copied into the repo (§6).

## 2. The drawing on the rig

The animations (`heroes/styles/rig.css`, `pack.css`) move the parts of a drawing **by class**; a mascot never has
animations of its own. So every drawing has the same skeleton, and only the shapes inside differ.

**Root and frame.** `<svg class="ch" viewBox="0 0 200 240">` and nothing else on it. The figure stands on the
ground at y ≈ 228, roughly centred on x ≈ 88–100; the magic (§2, sparks) flies off to the right.

**Skeleton** (indentation = nesting; a part may sit deeper, inside a plain `<g>`, but always inside its parent part):

```text
svg.ch
  ellipse.ch-shadow                     the ground shadow
  g.ch-all            pivot             the whole body (most animations move it)
    g.ch-leg-l        pivot (hip)       g.ch-leg-r      pivot (hip)
    g.ch-body         pivot
      g.ch-fx-glow                      lit while casting; may sit anywhere in .ch-all (Stichy: in the prop)
    g.ch-head         pivot (neck)
      g.ch-hat        pivot             g.ch-hat-tip    pivot   (one or more of each; may be empty: Stichy's hat is)
      g.ch-face
        g.ch-eye-l    g.ch-eye-r        each holds .ch-eye-open, .ch-eye-happy, .ch-eye-dead (at least one of each overall)
        path.ch-brow-l path.ch-brow-r
        g.ch-mouth                      holds .ch-mouth-shut and .ch-mouth-open
      g.ch-beard      pivot             wobbles under the face (a beard, a bow tie, a collar)
    g.ch-arm-l        pivot (shoulder)
    g.ch-arm-r        pivot (shoulder)
      g.ch-prop       pivot             what the hand holds (wand, needle, banana); the trophy's default place
  g.ch-fx                               the effects, outside .ch-all
    g transform="translate(X Y)"        the cast origin: where the magic leaves (the prop's tip)
      path.ch-fx-flash                  1st child
      g.ch-fx-spark × 5                 2nd–6th children, each with style="--sx:…px;--sy:…px;--ss:…"
    g.ch-fx-daze > g.ch-fx-orbit        the stars round a dazed head
    g.ch-fx-soul                        the little ghost of a knocked-out hero
```

**Pivots.** Every part marked *pivot* (`.ch-all`, `.ch-body`, `.ch-head`, `.ch-arm-l`, `.ch-arm-r`, `.ch-prop`,
`.ch-leg-l`, `.ch-leg-r`, `.ch-hat`, `.ch-hat-tip`) has `style="transform-origin:<x>px <y>px"`: the point it turns
round in the frame's units (the feet for `.ch-all`, a shoulder for an arm, a hip for a leg, the neck for the head).

**Sparks.** Exactly five `.ch-fx-spark`, each a shape or a group of shapes, each with `--sx`/`--sy` (where it flies,
px from the cast origin) and `--ss` (how big it grows, around 1–2). They are the magic and the bursts of landing and
winning; pack.css sends the n-th one by its place, so they are the 2nd to 6th children of the cast-origin group,
right after the `.ch-fx-flash`. Draw a spark round (0, 0): the group moves it.

**Optional parts** (declared in the entry's `parts`): `turn` — a `g.ch-turn` right under the root that wraps
`.ch-all`, so the hero turns round for its magic (the duck); `horn` — a `.ch-horn` in `.ch-head` and one inside a
spark as the projectile (the unicorn; its entry also has `shot`); `tail` — one `g.ch-tail`, a pivot (`transform-origin` at the tail's
root), that sways in idle, walk and cheer and whips round in cast (MonkY; put the cast origin where its tip ends after
the whip). The tail is a **direct child of `.ch-all`** (not in a plain `<g>`, the head or an arm), comes **before
`.ch-leg-l` and `.ch-body`** (it is drawn behind the body) and holds **no rig part but `.ch-fx-glow`** (what it
fetched): the cast swings all it holds 100° and scales it 1.5×. Any other class starting `ch-` is not allowed.

**The SVG subset** (`heroes/art/subset.ts`, the same reader the app uses): elements `svg g path circle ellipse rect`;
attributes `class viewBox d cx cy r rx ry x y width height stroke-width opacity transform style`, double-quoted;
no text, comments, entities, `id`, `href` or `on*`. `style` holds only `transform-origin` (pivots) and
`--sx`/`--sy`/`--ss` (sparks). No `fill` or `stroke` attribute and no colour anywhere in the art (§3). One tag a
line keeps it readable (the build drops the line breaks). Arc flags are single `0`/`1`.

**Size.** At most 9,000 characters (line breaks dropped) and 160 elements; the ten are 6,000–8,300 and 82–124.
Whole numbers or `.5` for coordinates keep it small: every mascot is shipped in the heroes' bundle (its budget,
`scripts/size-heroes.ts`, rises by about 1–1.5 KB gzip per mascot, with a DECISIONS entry).

## 3. Colours: paint classes and tokens

- An element without a paint class is an **outline**: the root's default is `fill:none; stroke:var(--qh-ink)`,
  4.5 wide (`rig.css`). `stroke-width="2.5"` makes a finer line.
- A filled shape has a **paint class** that sets `fill` (and `.ns` for no outline: `class="s-f ns"`). A seam or a
  coloured line has a class that sets `stroke` (and may set `stroke-width`, `stroke-dasharray`, `opacity`).
- **Reuse** any class of `paint.css` (`.ns`, `.l-w` = white line, `.c-ink` = ink …). A new colour is a new class with
  the mascot's own prefix (Stichy `s-`; taken: `c- b- a- d- u- l- s- m- r- g- k- v-`), reading a new token `--qh-…` (best
  `--qh-<family>-…`) with `var()`. Never a literal colour in the paint, never a class or token that another mascot
  already defines.
- **The paint format, exactly:** plain rules `.class{…}`, one class per rule; only `fill`, `stroke`, `stroke-width`,
  `stroke-dasharray`, `stroke-linecap`, `stroke-linejoin`, `opacity`, `fill-opacity`, `stroke-opacity`; each value is one
  `var(--qh-…)`, `var(--c-hat)`, `var(--c-hatd)`, numbers or `none`. No `@`-rules, escapes (`\`), `url()`,
  `image-set()` or named colours. The palette: `:root { --qh-<name>: #rrggbb; … }` and nothing else.
- The **team colour** is `var(--c-hat)` (and the darker `var(--c-hatd)`): put it on what should show the team (a
  hat, a bow tie, a patch). The figure sets both per team; one of the 12 team colours.
- Tokens hold one hex value each, in `:root` of `palette.css`. The heroes do not follow the light or dark theme: a
  hero looks the same on the night sky and on warm paper.

## 4. The registry entry

One object literal in `MASCOTS` (double-quoted strings; the validator also reads JSON):

| Key | Rule |
|---|---|
| `id` | Lowercase words joined by hyphens, ≤ 24 characters, = the file name `<id>.svg`. Never changed once released: saves carry it. |
| `family` | One lowercase word (or hyphenated words), ≤ 16 characters. The random cast gives the first teams different families; a family shares its magic words. |
| `name` | 1–14 letters, digits, spaces, hyphens or apostrophes, starting and ending with a letter or digit; unique (case-insensitive). The same in every language; also a team's default name. |
| `grumpy` | `true` or left out: claps sourly. |
| `parts` | Optional rig parts its art has: a list of `"turn"`, `"horn"`, `"tail"` (§2). |
| `shot` | `{ selector, nose }`: its magic is one projectile, the part `selector` inside a spark, drawn pointing at `nose` degrees (0 = right, -90 = up). |
| `cup` | `{ selector, dx }`: where the ceremony's trophy sits instead of on the prop (a part found inside `.ch-all`), moved `dx` units (−60…60). |
| `root` | Per-mascot values of the pack: `--fx-ox`, `--fx-oy` (move the body sparks back over the body when the cast origin is far from it), `--ch-wave-x`, `--ch-wave-y` (lift the waving arm clear of a big head); each `"<n>px"`. |

Selectors are classes joined by a space or `>` (`.ch-head > .ch-horn`), nothing else.

## 5. A new family's magic words

A family that is not registered yet brings `words: { en, bg, de }` in the entry: what its magic does to the hero it hits,
as a verb phrase for a team (plural), with that hero once as `{{b}}`, under 60 characters. The scene reads
"`<team>` `<words>` and take 2nd place". Example: `"throw stitched hearts at {{b}}"` / `"замеря {{b}} с плюшени
сърчица"` / `"bewirft {{b}} mit Plüschherzen"` (German: a verb for one team, `{{b}}` in the accusative). They go to `magic` in
`heroes/words/en.ts`, `bg.ts` and `de.ts`. A known family's words are reused: leave them out.

## 6. The validator

```bash
pnpm mascot:check                                   # every registered mascot and the registry (part of pnpm verify)
pnpm mascot:check new.svg --paint new-paint.css --palette new-palette.css --entry entry.ts   # one new mascot
pnpm mascot:check miniapps/quiz/packages/player/src/heroes/art/duck.svg                    # one registered mascot
```

The core is pure and browser-safe (`@simeonts/quizzard-quiz-player/mascot-check`, files in `heroes/check/`; no Node,
no DOM — ESLint holds it), so the `/mascots` playground runs the same rules on a pasted drawing;
`scripts/mascot-check.ts` only reads the files. Exit code 0 = no error (warnings are allowed), 1 = errors, 2 = bad
arguments. Every finding names its rule and says what to fix:

| Rule | Checks |
|---|---|
| `markup` | The SVG subset: elements, attributes, one `<svg>` root, no text, comments or entities. |
| `root` | `<svg class="ch" viewBox="0 0 200 240">`. |
| `colour` | No `fill`/`stroke` attribute and no literal colour in the art; never a `url()` or an escape in any attribute. |
| `style` | Inline styles hold only `transform-origin` and a spark's `--sx`/`--sy`/`--ss`. |
| `part` | Every rig part, the right number of times; no unknown `ch-*` class. |
| `place` | Every part inside the part that moves it (§2 skeleton). |
| `spark` | Five sparks right after the flash in the cast-origin group, each drawn, each with its three values. |
| `pivot` | Every pivot part has its `transform-origin`. |
| `optional` | The optional parts are exactly the entry's `parts`, in their places; a tail once, a direct child of `.ch-all` before `.ch-leg-l` and `.ch-body`, holding no rig part but `.ch-fx-glow` (its pivot: rule `pivot`). |
| `path` | Path data is well formed (an arc's flags are single 0s or 1s). |
| `size` | ≤ 9,000 characters and ≤ 160 elements. |
| `class` | Every paint class the art uses is defined. |
| `token` | Every token the paint reads is defined; new paint has no literal colour; new tokens are `--qh-…` and used. |
| `sheet` | New paint and palette are exactly the format of §3: `.class{…}` rules of paint properties with tokens or numbers; `:root{--qh-…: #hex}`. |
| `clash` | New classes and tokens redefine nothing of another mascot; the repo defines each once. |
| `entry` | id, family, name and options (§4); the file is `<id>.svg`; `shot`/`cup` selectors find their part. |
| `words` | A new family brings its words in English and Bulgarian (§5). |

The seven mascots drawn before the format (wizard, the bananas, alien, duck, unicorn) still carry literal
`fill`/`stroke` attributes from their prototypes: for them `colour` is a warning, not an error — only when the
registered file itself is checked (`<id>.svg`, no entry given); a pasted or new drawing never borrows that exception. Every mascot since
Stichy follows the format in full. Without `--entry`, a drawing whose file name is a registered id is checked with
that mascot's entry; any other drawing skips the entry rules with a warning.

## 7. Worked example: Stichy

Stichy, the stitched teddy bear (0.43.0), is the first mascot made in this format; the validator's tests check him
as a new mascot handed in these four pieces (`test/heroes/check.test.ts`).

**The drawing** (`heroes/art/stichy.svg`, 59 lines, 120 elements; the skeleton with a few of its shapes):

```svg
<svg class="ch" viewBox="0 0 200 240">
<ellipse class="ch-shadow" cx="88" cy="229" rx="48" ry="6"/>
<g class="ch-all" style="transform-origin:88px 228px">
<g class="ch-leg-l" style="transform-origin:76px 204px"><path class="s-f" d="M67 194H85V213Q88 215 88 220Q88 228 80 228H71Q63 228 63 220Q63 215 67 213Z"/><path stroke-width="2.5" d="M73 227v-4M79 227v-4"/></g>
…
<g class="ch-head" style="transform-origin:88px 165px">
<g class="ch-hat" style="transform-origin:88px 64px"></g>
<g class="ch-hat-tip" style="transform-origin:46px 78px"><circle class="s-f" cx="37" cy="58" r="20"/>…</g>
…
</g>
</g>
<g class="ch-fx">
<g transform="translate(198 172)"><path class="ch-fx-flash s-w ns" d="…"/>
<g class="ch-fx-spark" style="--sx:175px;--sy:-30px;--ss:1.5"><path class="s-h" stroke-width="2.5" d="M0 11C-7 6 -13 1 -13 -4A6.7 6.7 0 0 1 0 -7A6.7 6.7 0 0 1 13 -4C13 1 7 6 0 11Z"/>…</g>
… four more sparks …
</g>
<g class="ch-fx-daze" transform="translate(88 94)scale(1 .4)"><g class="ch-fx-orbit">…</g></g>
<g transform="translate(150 118)scale(1.5)"><g class="ch-fx-soul">…</g></g>
</g>
</svg>
```

**Paint additions** (prefix `s-`; the team colour on the forehead patch, the bow tie and the tummy's heart; seams are
dashed thread):

```css
.s-f{fill:var(--qh-bear)}.s-d{fill:var(--qh-bear-d)}.s-l{fill:var(--qh-bear-l)}.s-p{fill:var(--qh-bear-pink)}
.s-k{fill:var(--qh-bear-pink);opacity:.7}.s-n{fill:var(--qh-bear-nose)}.s-b{fill:var(--qh-button)}
.s-h{fill:var(--qh-heart)}.s-hl{fill:var(--qh-heart-l)}.s-m{fill:var(--qh-needle)}.s-w{fill:var(--qh-white)}
.s-t{fill:var(--c-hat)}.s-td{fill:var(--c-hatd)}
.s-st{stroke:var(--qh-thread);stroke-width:2.5;stroke-dasharray:3 5}.s-sw{stroke:var(--qh-white);stroke-width:2.5;stroke-dasharray:3 4.5}
.s-x{stroke:var(--qh-thread);stroke-width:4.5}
.s-bl{stroke:var(--qh-button-l);stroke-width:2.5}.s-th{stroke:var(--qh-heart);stroke-width:3}
```

**Palette additions:**

```css
:root {
  --qh-bear: #c98b55; --qh-bear-d: #a8693a; --qh-bear-l: #f6e0bd; --qh-bear-pink: #f4a3a6; --qh-bear-nose: #4a2a17;
  --qh-thread: #5c3418; --qh-button: #3a2b5e; --qh-button-l: #7d68b3; --qh-heart: #f2465e; --qh-heart-l: #ff9db4;
  --qh-needle: #b9c3d3;
}
```

**The entry** (a new family, so with its words; the trophy floats over the big head, the sparks start at the
needle's point and are moved back over the body, the short paw waves a little lifted):

```ts
{
  id: "stichy", family: "bear", name: "Stichy",
  cup: { selector: ".ch-head", dx: 0 },
  root: { "--fx-ox": "26px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  words: { en: "throw stitched hearts at {{b}}", bg: "замеря {{b}} с плюшени сърчица", de: "bewirft {{b}} mit Plüschherzen" },
},
```

## 8. The prompt for an AI

Copy the block below into an AI assistant, fill in the three lines at the top, and **attach `stichy.svg`** (or paste
it after the prompt) as the example drawing. Save the four answers as files and check them (§9).

````text
You are drawing a new mascot for Quizmage, a quiz app whose teams are played by cartoon heroes. Every hero is an SVG
on one shared animation rig; the app animates the parts by their class names, so you must keep the rig exactly.

THE NEW MASCOT
- Description: <what it looks like, its character, what it holds, what its magic throws>
- Family: <one lowercase word, e.g. "robot"; a known family: wizard, banana, alien, duck, unicorn, bear, monkey, rat, dragon, cow, beaver>
- Name: <a proper name, 1–14 characters, the same in every language>

THE EXAMPLE
The attached stichy.svg is a finished hero in this format. Use it as your template: keep its group structure,
classes, nesting and the order of the effect groups; replace the shapes inside with the new mascot.

RULES FOR THE DRAWING (file <id>.svg)
1. Root: <svg class="ch" viewBox="0 0 200 240">. Feet on y ≈ 228, body centred near x ≈ 90, about 150–200 units tall.
2. Only these elements: svg, g, path, circle, ellipse, rect. Only these attributes: class, viewBox, d, cx, cy, r, rx,
   ry, x, y, width, height, stroke-width, opacity, transform, style. Double quotes. No text, comments, ids, entities.
3. No fill or stroke attributes and no colour values anywhere in the SVG. Colours come only from CSS classes:
   - an element with no paint class is drawn as a dark outline (no fill);
   - a filled shape gets a paint class; add "ns" to drop its outline (class="k-f ns");
   - a coloured line gets a stroke paint class.
4. The rig parts, each exactly once unless noted, nested like this:
   ch-shadow (ellipse); ch-all > { ch-leg-l, ch-leg-r, ch-body, ch-head, ch-arm-l, ch-arm-r };
   ch-head > { ch-hat (1+, may be empty), ch-hat-tip (1+), ch-face, ch-beard };
   ch-face > { ch-eye-l, ch-eye-r, ch-brow-l, ch-brow-r, ch-mouth };
   each eye holds ch-eye-open, ch-eye-happy, ch-eye-dead; ch-mouth holds ch-mouth-shut and ch-mouth-open;
   ch-arm-r > ch-prop (the thing it holds); ch-fx-glow somewhere inside ch-all (a glow at the prop or hands);
   ch-fx (outside ch-all) > { a <g transform="translate(X Y)"> at the prop's tip holding ch-fx-flash first and then
   exactly five ch-fx-spark, ch-fx-daze > ch-fx-orbit, ch-fx-soul }.
   Optional parts, only when the entry declares them in parts: ch-turn (wraps ch-all), ch-horn (in ch-head and in a
   spark), ch-tail (a pivot; a direct child of ch-all before ch-leg-l and ch-body, holding no ch- class but ch-fx-glow).
   No other class may start with "ch".
5. Pivots: ch-all, ch-body, ch-head, ch-arm-l, ch-arm-r, ch-prop, ch-leg-l, ch-leg-r, every ch-hat and ch-hat-tip
   have style="transform-origin:Xpx Ypx" (feet, hips, shoulders, neck, wrist); a ch-tail too (the tail's root).
6. Each ch-fx-spark has style="--sx:Xpx;--sy:Ypx;--ss:S" (where it flies from the cast origin, how big it grows,
   1–2) and is drawn round (0, 0). The sparks are what the magic throws (stars, hearts, bananas, drops …).
7. At most 9,000 characters and 160 elements. Use whole numbers or .5. One tag per line.

RULES FOR THE COLOURS
- Name new paint classes with a two-letter prefix of your own (not c-, b-, a-, d-, u-, l-, s-, m-, r-, g-, k-, v-), e.g. x-f, x-d.
- Each class reads one token: .k-f{fill:var(--qh-robot)}; a line: .k-st{stroke:var(--qh-robot-d);stroke-width:3}.
- Tokens are named --qh-<family>-… and hold one hex colour each, in :root.
- The team's colour is var(--c-hat) and its darker shade var(--c-hatd): use them on what should show the team
  (a hat, a scarf, a badge). You may reuse: .ns (no outline), .l-w (white line), .c-ink (ink fill).

RULES FOR THE ENTRY
{ id, family, name } plus only what it needs:
- id: lowercase words joined by hyphens (≤ 24 characters), the file name without .svg;
- parts: ["turn" | "horn" | "tail"] only when the drawing has those optional parts (rule 4), and then all of them;
- cup: { selector: ".ch-…", dx: 0 } when the trophy should sit on a part other than the prop;
- root: { "--fx-ox": "Npx", "--fx-oy": "Npx" } when the cast origin is far from the body (moves the body sparks back
  over it); { "--ch-wave-x": "Npx", "--ch-wave-y": "Npx" } to lift the waving left arm clear of a big head;
- words (only for a new family): { en: "…{{b}}…", bg: "…{{b}}…", de: "…{{b}}…" } — what the magic does to the hero it
  hits, a verb phrase for a team (English plural, Bulgarian and German singular), {{b}} once, under 60 characters
  ("throw stitched hearts at {{b}}").

ANSWER WITH EXACTLY FOUR CODE BLOCKS, nothing else in them:
1. ```svg — the drawing (<id>.svg)
2. ```css — the new paint classes (one rule per class)
3. ```css — the new tokens, inside :root { … }
4. ```ts — the entry object
````

## 9. Check what the AI made

1. Save the blocks as `<id>.svg`, `paint.css`, `palette.css` and `entry.ts` (anywhere outside the repo is fine).
2. Run `pnpm mascot:check <id>.svg --paint paint.css --palette palette.css --entry entry.ts`. Hand the messages back
   to the AI ("fix these: …") until it prints `mascot-check OK`.
3. Look at it: open **Try a new mascot** on the unlisted playground (`/mascots/#try`, from 0.45.0 on; locally
   `pnpm build && pnpm preview`, then `http://localhost:4173/mascots/#try`), paste the four pieces and press
   **Check and show**: the same validator's messages, and a drawing without errors on the rig in every animation and
   team colour. Nothing is saved or sent.
4. Add it to the app with [MASCOTS.md](MASCOTS.md) steps 1–4 (the pieces go where §1 says), then `pnpm verify`.
