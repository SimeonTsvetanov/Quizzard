// The mascots: the ONE place a hero is declared (docs/quiz-creator/MASCOTS.md, DECISIONS 2026-11-30). Its id, its
// family, its name and what the rig and the scenes need to know of it; its drawing is `heroes/art/<id>.svg` on the
// shared rig, found by its id. Derived from this list: the hero ids, the picker's order, the families of the
// random cast (game/cast.ts), the art bundle (heroes/catalogue.ts) and the tests that loop over heroes. Not derived
// (MASCOTS.md lists them): the drawing, new paint classes and tokens, a new family's words, the tests that pin the
// ten. Shared by main code and the heroes (like hero-types.ts): plain data, no art, no code.

/** A custom property set on the art's root (`--fx-ox`, `--ch-wave-x` …). */
export type RootProperty = `--${string}`;

/** A part of the shared rig that only some heroes have; their art must carry it (`.ch-<part>`). */
export type RigPart = "turn" | "horn" | "tail";

/** One mascot as it is declared. */
export interface Mascot {
  /** Its id: the file name of its art and what a team stores (never change it once released: saves carry it). */
  readonly id: string;
  /** Its family: the random cast gives the first teams heroes of different families; a family shares its magic's words. */
  readonly family: string;
  /** Its name: the same in every language (a proper name); a team's default name. */
  readonly name: string;
  /** Claps sourly whenever a scene makes it clap. */
  readonly grumpy?: true;
  /** Rig parts its art has beyond the common ones (the duck turns round, the unicorn fires its horn, MonkY throws with its tail). */
  readonly parts?: readonly RigPart[];
  /** Its magic is one projectile, not three sparks: the part `selector` inside a `.ch-fx-spark`, drawn pointing at `nose` degrees (0 = right, -90 = up). */
  readonly shot?: { readonly selector: string; readonly nose: number };
  /** Where the ceremony's trophy sits instead of on its prop: the part `selector`, moved `dx` SVG units. */
  readonly cup?: { readonly selector: string; readonly dx: number };
  /** Per-character values of the pack (pack.css header), set on the art's root; the rest keep the defaults on `.ch`. */
  readonly root?: Readonly<Record<RootProperty, string>>;
}

/** The waving arm of "wave" clears the head without the wizard's lift (pack.css header). */
const LEVEL_WAVE = { "--ch-wave-x": "0px", "--ch-wave-y": "0px" } as const;

/** Every mascot, in catalogue order (the picker's order). Values of the tuning come from the approved prototypes. */
export const MASCOTS = [
  { id: "wizard", family: "wizard", name: "Quizmage" },
  { id: "banana-nerd", family: "banana", name: "B1", root: LEVEL_WAVE },
  { id: "banana-grump", family: "banana", name: "B2", grumpy: true, root: LEVEL_WAVE },
  // Its body sparks start far left of the body: moved back over it.
  { id: "banana-goof", family: "banana", name: "B3", root: { "--fx-ox": "-24px", ...LEVEL_WAVE } },
  { id: "alien", family: "alien", name: "Resident", root: { "--ch-wave-x": "-40px", "--ch-wave-y": "-40px" } },
  // Its drops start at the tail, far right of the body.
  { id: "duck", family: "duck", name: "Farty", parts: ["turn"], root: { "--fx-ox": "40px", "--ch-wave-x": "-10px", "--ch-wave-y": "-16px" } },
  // Its cast origin is the horn tip, far above and right of the body; the trophy balances on that tip, as its huge
  // head would hide a cup held in the little hoof (the horn leans right, dx moves the cup over it).
  {
    id: "unicorn", family: "unicorn", name: "Horny", parts: ["horn"],
    shot: { selector: ".ch-horn", nose: -21 },
    cup: { selector: ".ch-head > .ch-horn", dx: 10 },
    root: { "--fx-ox": "105px", "--fx-oy": "115px", "--ch-wave-x": "-70px", "--ch-wave-y": "-50px" },
  },
  // A stitched teddy bear: its magic is the five sparks drawn as stitched hearts (no shot, no optional parts). They
  // start at the needle's point, right of the body: moved back over it. The trophy floats over its big head (on the
  // needle's box, which holds the hidden glow heart, it would cover the face); its short paw waves a little lifted.
  {
    id: "stichy", family: "bear", name: "Stichy",
    cup: { selector: ".ch-head", dx: 0 },
    root: { "--fx-ox": "26px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  },
  // A plush monkey in a Shaolin robe whose tail fetches a banana from behind and throws it: the tail is the rig part
  // that sways and whips in "cast", the banana in its curl is the glow, the five sparks are bananas. They start at
  // the tail's tip after the whip (x 160), right of the body: moved back over it. The trophy floats over its big head;
  // its short arm waves a little lifted, as Stichy's.
  {
    id: "monkey", family: "monkey", name: "MonkY", parts: ["tail"],
    cup: { selector: ".ch-head", dx: 0 },
    root: { "--fx-ox": "64px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  },
  // A plush rat with two big front teeth: its sparks are cheese wedges thrown from the cheese in its paw (x 190),
  // moved back over the body. Its tail is plain art that moves with the body, not the rig part: the cheese is thrown
  // by hand, so the tail has nothing to do on its own. The trophy floats over its big head; its short arm waves a
  // little lifted.
  {
    id: "rat", family: "rat", name: "MishiMaus",
    cup: { selector: ".ch-head", dx: 0 },
    root: { "--fx-ox": "34px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  },
  // A chubby baby dragon that breathes fire: its sparks are fireballs from its mouth, where the mouth is when the cast
  // leans the head forward (x 122, y 148), moved back over the body and down to it. Its tail and wings are plain art
  // that moves with the body. The trophy floats over its big head; its short arm waves a little lifted.
  {
    id: "dragon", family: "dragon", name: "Drago",
    cup: { selector: ".ch-head", dx: 0 },
    root: { "--fx-ox": "114px", "--fx-oy": "20px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  },
  // An upright spotted cow with a big udder that bulges out in front: its sparks are milk splashes squirted from the
  // udder's right teat, where the cast leans it (x 127, y 226), low and right of the body: moved back over it and up
  // to it. Its tail is plain art that moves with the body; the hoof holds a daisy. The trophy floats over its big
  // head; its short arm waves a little lifted.
  {
    id: "cow", family: "cow", name: "Presteak",
    cup: { selector: ".ch-head", dx: 0 },
    root: { "--fx-ox": "97px", "--fx-oy": "-54px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  },
  // A curvy beaver who winks: a headscarf tied in a bow, a bra top, braces, shorts and boots, a fan in her raised paw
  // and the other paw on her hip. Her sparks are flowers thrown from the fan, moved back over the body. Her flat tail
  // is the rig's tail part, so it sways behind her. The trophy floats over her head; her paw on the hip waves a
  // little lifted.
  {
    id: "beaver", family: "beaver", name: "Bóbr Curvy", parts: ["tail"],
    cup: { selector: ".ch-head", dx: 0 },
    root: { "--fx-ox": "90px", "--fx-oy": "36px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  },
] as const satisfies readonly Mascot[];

/** The id of a hero a team can have. */
export type HeroId = (typeof MASCOTS)[number]["id"];

/** A family of heroes (the three bananas are one). */
export type HeroFamily = (typeof MASCOTS)[number]["family"];

/** Every hero id, in catalogue order. */
export const HERO_IDS: readonly HeroId[] = MASCOTS.map((mascot) => mascot.id);

const BY_ID = new Map<string, Mascot & { readonly id: HeroId; readonly family: HeroFamily }>(MASCOTS.map((mascot) => [mascot.id, mascot]));

/**
 * Tells whether a value is the id of a hero.
 * @param value - anything
 */
export function isHeroId(value: unknown): value is HeroId {
  return typeof value === "string" && BY_ID.has(value);
}

/**
 * Returns a hero's declaration.
 * @param hero - the hero
 */
export function mascotOf(hero: HeroId): Mascot & { readonly id: HeroId; readonly family: HeroFamily } {
  // Safe: every HeroId is a key of BY_ID (both come from MASCOTS).
  return BY_ID.get(hero) as Mascot & { readonly id: HeroId; readonly family: HeroFamily };
}
