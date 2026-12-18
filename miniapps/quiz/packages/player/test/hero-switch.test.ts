// The heroes' switch and the teams' default names (H-15, DECISIONS 2026-12-01): a new game has the heroes off and
// "Team N" names; switching them on before the game starts names every team the host never named after its hero,
// switching off gives those names back as "Team N"; a typed name stays, the cast stays, and in the middle of a game
// only the stage changes.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createGame } from "../src/game/create.ts";
import { heroNames, isBeforeStart } from "../src/game/heroes-step.ts";
import { TEAM_NAME_MAX, type GameAction, type GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { freeNumberedName, isNumberedName, numberedName } from "../src/game/team-names.ts";
import { deepFreeze, quizFile } from "./helpers.ts";

const EN = "Team {{n}}";
const BG = "Отбор {{n}}";

/** A frozen new game of `count` teams with the draw's first candidates as its cast (Quizmage, B1, Resident, Farty …). */
const fresh = (count = 4, words = EN, heroes = false): GameState =>
  deepFreeze(createGame(quizFile([1, 1], count), { teamName: (n) => numberedName(words, n), random: () => 0, heroes }));

const names = (state: GameState): string[] => state.teams.map((team) => team.name);
const cast = (state: GameState): string[] => state.teams.map((team) => `${team.hero} ${String(team.colour)}`);
const play = (state: GameState, ...actions: GameAction[]): GameState => actions.reduce((game, action) => step(game, action), state);
const heroesOn = (teamName = EN): GameAction => ({ type: "setHeroes", value: true, teamName });
const heroesOff = (teamName = EN): GameAction => ({ type: "setHeroes", value: false, teamName });

describe("the default names' words", () => {
  it("numbers them, and tells a default name of the words from a typed one", () => {
    expect(numberedName(EN, 3)).toBe("Team 3");
    expect(numberedName(BG, 12)).toBe("Отбор 12");
    for (const name of ["Team 1", "Team 9", "Team 12"]) expect(isNumberedName(name, EN), name).toBe(true);
    for (const name of ["Team 0", "Team 01", "Team", "Team ", "team 1", "Team 1 ", " Team 1", "Team x", "Team 1a", "Отбор 1", ""]) expect(isNumberedName(name, EN), name).toBe(false);
    expect(isNumberedName("Отбор 2", BG)).toBe(true);
    expect(isNumberedName("2", "{{n}}")).toBe(true);
    expect(isNumberedName("Team 2", "Team")).toBe(false);
  });

  it("gives a team its own number when free, else the lowest free one", () => {
    expect(freeNumberedName(EN, 2, ["Owls", "B1"])).toBe("Team 3");
    expect(freeNumberedName(EN, 2, ["Team 3", "Team 1"])).toBe("Team 2");
    expect(freeNumberedName(EN, 0, ["Team 1", "Team 2"])).toBe("Team 3");
  });
});

describe("a new game (H-15)", () => {
  it("has the heroes off and \"Team 1\" … names, its cast drawn already; with the host's last choice on, its heroes' names", () => {
    const off = fresh();
    expect(off.heroes).toBeUndefined();
    expect(names(off)).toEqual(["Team 1", "Team 2", "Team 3", "Team 4"]);
    const on = fresh(4, EN, true);
    expect(on.heroes).toBe(true);
    expect(names(on)).toEqual(["Quizmage", "B1", "Resident", "Farty"]);
    expect(cast(off)).toEqual(cast(on));
  });

  it("is on the title or the Teams screen until the first round's screen", () => {
    const game = fresh();
    expect(isBeforeStart(game)).toBe(true);
    expect(isBeforeStart(play(game, { type: "next" }))).toBe(true);
    expect(isBeforeStart(play(game, { type: "next" }, { type: "next" }))).toBe(false);
  });
});

describe("switching the heroes on and off before the game starts", () => {
  it("on: every \"Team N\" name becomes its hero's; off: they are \"Team N\" again; the cast stays, so on again is the same", () => {
    const teams = play(fresh(), { type: "next" });
    const on = step(teams, heroesOn());
    expect(on.heroes).toBe(true);
    expect(names(on)).toEqual(["Quizmage", "B1", "Resident", "Farty"]);
    expect(cast(on)).toEqual(cast(teams));
    const off = step(on, heroesOff());
    expect(off).toEqual(teams);
    expect(step(off, heroesOn())).toEqual(on);
  });

  it("never touches a typed name, either way", () => {
    const typed = play(fresh(), { type: "setTeamName", teamId: "t2", name: "Owls" }, heroesOn());
    expect(names(typed)).toEqual(["Quizmage", "Owls", "Resident", "Farty"]);
    const renamed = play(typed, { type: "setTeamName", teamId: "t3", name: "Foxes" }, heroesOff());
    expect(names(renamed)).toEqual(["Team 1", "Owls", "Foxes", "Team 4"]);
  });

  it("a name a hero gave a team follows its hero; two teams with one hero (a game saved before 2026-12-18) are numbered", () => {
    const on = play(fresh(), heroesOn());
    expect(step(on, { type: "setHero", teamId: "t3", hero: "wizard" })).toBe(on); // taken: refused
    const game = { ...on, teams: on.teams.map((team) => (team.id === "t3" ? { ...team, hero: "wizard" as const, name: "Quizmage (2)" } : team)) };
    expect(names(step(game, heroesOff()))).toEqual(["Team 1", "Team 2", "Team 3", "Team 4"]);
    expect(names(step(step(game, heroesOff()), heroesOn()))).toEqual(["Quizmage", "B1", "Quizmage (2)", "Farty"]);
  });

  it("off: a team whose number another team's name holds takes the lowest free one", () => {
    const game = play(fresh(3, EN, true), { type: "setTeamName", teamId: "t1", name: "Team 3" });
    // "Team 3" typed while the heroes were on is told from a default by its form only: off keeps it (it is no hero's name).
    expect(names(step(game, heroesOff()))).toEqual(["Team 3", "Team 2", "Team 1"]);
  });

  it("speaks the stage's language: \"Отбор N\" in Bulgarian; English when the move carries no words, or words without a number", () => {
    const bg = fresh(2, BG);
    expect(names(step(bg, heroesOn(BG)))).toEqual(["Quizmage", "B1"]);
    expect(names(play(bg, heroesOn(BG), heroesOff(BG)))).toEqual(["Отбор 1", "Отбор 2"]);
    // An English name in a game whose stage went Bulgarian is the host's, as far as the Bulgarian words can tell.
    expect(names(step(fresh(2), heroesOn(BG)))).toEqual(["Team 1", "Team 2"]);
    for (const teamName of [undefined, "", "Team", 5]) {
      const action = { type: "setHeroes", value: true, ...(teamName === undefined ? {} : { teamName }) } as unknown as GameAction;
      expect(names(step(fresh(2), action)), String(teamName)).toEqual(["Quizmage", "B1"]);
    }
  });

  it("never makes a name longer than a team's name may be, whatever words the move carries (the audience's window sends moves too)", () => {
    const long = `${"x".repeat(TEAM_NAME_MAX)}{{n}}`;
    expect(names(play(fresh(3, EN, true), heroesOff(long)))).toEqual(["Team 1", "Team 2", "Team 3"]);
    const longest = `${"x".repeat(TEAM_NAME_MAX - 5)}{{n}}`; // as long as the words may be: "xx…x12" is shorter still
    expect(names(play(fresh(2, EN, true), heroesOff(longest)))).toEqual([`${"x".repeat(TEAM_NAME_MAX - 5)}1`, `${"x".repeat(TEAM_NAME_MAX - 5)}2`]);
    const words = fc.oneof(fc.string({ maxLength: 120 }), fc.tuple(fc.string({ maxLength: 60 }), fc.string({ maxLength: 60 })).map(([before, after]) => `${before}{{n}}${after}`));
    fc.assert(fc.property(fc.integer({ min: 2, max: 12 }), words, fc.boolean(), (count, teamName, isOn) => {
      const game = play(fresh(count, EN, !isOn), { type: "setHeroes", value: isOn, teamName }, { type: "setHeroes", value: !isOn, teamName }, { type: "setHeroes", value: isOn, teamName });
      for (const name of names(game)) expect(name.length, name).toBeLessThanOrEqual(TEAM_NAME_MAX);
    }));
  });

  it("any game: switching on and off before the start gives back every name and the whole cast, and on again the same names", () => {
    // Typed names in lower case: never a hero's name nor "Team N", so each is the host's by its form.
    fc.assert(fc.property(fc.integer({ min: 2, max: 12 }), fc.array(fc.option(fc.stringMatching(/^[a-z]{1,8}$/), { nil: null }), { maxLength: 12 }), (count, typed) => {
      let game = fresh(count);
      typed.slice(0, count).forEach((name, index) => { if (name !== null) game = step(game, { type: "setTeamName", teamId: `t${String(index + 1)}`, name }); });
      const on = step(game, heroesOn());
      expect(cast(on)).toEqual(cast(game));
      expect(new Set(names(on)).size).toBe(new Set(names(game)).size);
      expect(step(on, heroesOff())).toEqual(game);
      expect(play(on, heroesOff(), heroesOn())).toEqual(on);
    }));
  });

  it("heroNames leaves the teams' objects as they are when no name changes", () => {
    const game = fresh();
    expect(heroNames(game.teams, false, EN)).toEqual(game.teams);
    expect(heroNames(game.teams, false, EN)[0]).toBe(game.teams[0]);
  });
});

describe("in the middle of a game (H-15: as before)", () => {
  it("only the stage changes: no name is touched, either way", () => {
    const started = play(fresh(), { type: "next" }, { type: "next" });
    const on = step(started, heroesOn());
    expect(on.heroes).toBe(true);
    expect(on.teams).toBe(started.teams);
    const named = play(fresh(4, EN, true), { type: "next" }, { type: "next" });
    const off = step(named, heroesOff());
    expect(off.heroes).toBeUndefined();
    expect(off.teams).toBe(named.teams);
  });
});
