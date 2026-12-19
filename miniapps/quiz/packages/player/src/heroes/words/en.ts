// The heroes' own texts in English (heroes PLAN §4). They live here, not in the player's i18n/, because the
// heroes are a bundle of their own: the player's dictionaries stay out of it, and these stay out of the
// player's main script. Team names are filled in bare with plural verbs (British collective: "Owls push
// Foxes off 1st place"), so any typed name reads right. `{{x}}` marks a value (words/fill.ts).
import type { HeroFamily } from "../../hero-types.ts";

/** Every text of the heroes, in one language. */
export interface HeroWords {
  /**
   * What a hero's magic does to `{{b}}` (the victim), by family (the three bananas share theirs); filled into
   * `scene.magic`. A hero's name is not here: it is the same in every language (mascots.ts).
   */
  readonly magic: Readonly<Record<HeroFamily, string>>;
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
  /** The word after a team's points under its hero's name tag ("12 points"): for one point, or any other number. */
  readonly points: { readonly one: string; readonly other: string };
  /** After the podium's names in the standings, the teams that share a podium place too but are not named ("+3 more"). */
  readonly more: string;
  /** The award ceremony's caption: `line` holds the parts, joined as a list ("A win the cup, B applaud and C sulk"). */
  readonly ceremony: {
    readonly win: string;
    readonly clap: string;
    readonly grumpy: string;
    readonly sulk: string;
    readonly line: string;
    readonly share: string;
  };
  /** The shootout's opening (TIEBREAK-PLAN §6): `{{list}}` = the level teams, joined as a list. */
  readonly shootout: { readonly line: string };
  /**
   * The hero picker: its title, the host's hero button (`{{n}}` = the number it shows, first: label in name; `{{team}}`,
   * `{{hero}}`; `short` when the team bears its hero's name), the name of a team left without one, the chosen option's
   * tag, the hint under the list.
   */
  readonly picker: { readonly title: string; readonly button: string; readonly short: string; readonly team: string; readonly current: string; readonly taken: string; readonly hint: string };
  /** The word before the last item of a list ("Owls, Foxes and Bears"), with its spaces. */
  readonly and: string;
}

/** English texts of the heroes. */
export const en: HeroWords = {
  magic: {
    wizard: "cast stars at {{b}}",
    banana: "pelt {{b}} with bananas",
    alien: "fire hearts at {{b}}",
    duck: "turn round and splash {{b}} with water",
    unicorn: "fire their horn at {{b}}",
    bear: "throw stitched hearts at {{b}}",
    monkey: "fling bananas at {{b}} with their tail",
    rat: "throw cheese at {{b}}",
    dragon: "breathe fire at {{b}}",
    cow: "squirt milk at {{b}}",
    beaver: "throw flowers at {{b}} with a wink",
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
  points: { one: "point", other: "points" },
  more: "+{{n}} more",
  ceremony: {
    win: "{{a}} win the cup",
    clap: "{{a}} applaud",
    grumpy: "{{a}} clap sourly",
    sulk: "{{a}} sulk",
    line: "Award ceremony! {{parts}}.",
    share: "{{list}} share the win",
  },
  shootout: { line: "Tiebreak! {{list}} step up to the line." },
  picker: { title: "Choose a hero", button: "{{n}}. Hero of {{team}}: {{hero}}. Change", short: "{{n}}. {{team}}. Change hero", team: "Team {{n}}", current: "chosen", taken: "taken by {{team}}", hint: "Select a hero to change it." },
  and: " and ",
};
