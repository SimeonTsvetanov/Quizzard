// The heroes' own texts in English (heroes PLAN §4). They live here, not in the player's i18n/, because the
// heroes are a bundle of their own: the player's dictionaries stay out of it, and these stay out of the
// player's main script. Team names are filled in bare with plural verbs (British collective: "Owls push
// Foxes off 1st place"), so any typed name reads right. `{{x}}` marks a value (words/fill.ts).
import type { HeroId } from "../../hero-types.ts";

/** Whose magic a takeover shows: the three bananas share theirs. */
export type MagicKind = "wizard" | "banana" | "alien" | "duck" | "unicorn";

/** Every text of the heroes, in one language. */
export interface HeroWords {
  /** A hero's name (the picker, the hero button's label). */
  readonly name: Readonly<Record<HeroId, string>>;
  /** What a hero's magic does to `{{b}}` (the victim); filled into `scene.magic`. */
  readonly magic: Readonly<Record<MagicKind, string>>;
  /** The caption line under the hero stage: `{{a}}` acts, `{{b}}` is acted on, `{{place}}` from `place`. */
  readonly scene: {
    readonly magic: string;
    readonly push: string;
    readonly enter: string;
    readonly stepIn: string;
    readonly off: string;
    readonly edge: string;
    readonly toPlace: string;
    readonly landOn: string;
    readonly getup: string;
    readonly sulk: string;
    readonly fist: string;
    readonly exit: string;
    readonly row: string;
    readonly standings: string;
  };
  /** The standings read out once per arrival (the stage's status line). */
  readonly live: { readonly after: string };
  /** A place on the stage: `{{nth}}` is the ordinal of words/fill.ts. */
  readonly place: string;
  /** Points a team gained this round, over its hero. */
  readonly gained: string;
  /** The award ceremony's caption: `line` holds the parts, joined with commas. */
  readonly ceremony: {
    readonly win: string;
    readonly clap: string;
    readonly grumpy: string;
    readonly sulk: string;
    readonly line: string;
    readonly share: string;
  };
  readonly tie: { readonly standoff: string; readonly won: string };
  /** The hero picker: its title, the host's hero button (`{{n}}` = the number it shows, first: label in name; `{{team}}`, `{{hero}}`), the chosen option's tag, the hint under the list. */
  readonly picker: { readonly title: string; readonly button: string; readonly current: string; readonly hint: string };
  /** The word before the last item of a list ("Owls, Foxes and Bears"), with its spaces. */
  readonly and: string;
}

/** English texts of the heroes. */
export const en: HeroWords = {
  name: {
    wizard: "Quizzard the Wizard",
    "banana-nerd": "Brainy Banana",
    "banana-grump": "Grumpy Banana",
    "banana-goof": "Goofy Banana",
    alien: "The Alien",
    duck: "Rubber Duck",
    unicorn: "The Unicorn",
  },
  magic: {
    wizard: "cast stars at {{b}}",
    banana: "pelt {{b}} with bananas",
    alien: "fire hearts at {{b}}",
    duck: "turn round and splash {{b}} with water",
    unicorn: "fire their horn at {{b}}",
  },
  scene: {
    magic: "{{a}} {{magic}} and take {{place}}",
    push: "{{a}} push {{b}} off {{place}}",
    enter: "{{a}} walk on and wave to everyone",
    stepIn: "{{a}} take {{place}}",
    off: "{{a}} fly off the stage",
    edge: "{{a}} fly all the way to the edge",
    toPlace: "{{a}} fly straight to {{place}}",
    landOn: "{{a}} land right on {{b}}",
    getup: "{{a}} get up dazed",
    sulk: "{{a}} sulk: off the podium",
    fist: "{{a}} get up angry and swear revenge on {{b}}",
    exit: "{{a}} leave the stage, heads down",
    row: "Everyone is here. Waiting for the first points.",
    standings: "Standings: {{list}}",
  },
  live: { after: "After {{round}}: {{list}}" },
  place: "{{nth}} place",
  gained: "+{{n}}",
  ceremony: {
    win: "{{a}} win the cup",
    clap: "{{a}} applaud",
    grumpy: "{{a}} clap sourly",
    sulk: "and {{a}} sulk",
    line: "Award ceremony! {{parts}}.",
    share: "{{list}} share the win",
  },
  tie: { standoff: "{{list}} are level: fists up!", won: "{{a}} win the tiebreak" },
  picker: { title: "Choose a hero", button: "{{n}}. Hero of {{team}}: {{hero}}. Change", current: "chosen", hint: "Tap a hero to change it." },
  and: " and ",
};
