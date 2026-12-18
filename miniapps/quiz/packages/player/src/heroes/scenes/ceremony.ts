// The award ceremony on the final screen (heroes PLAN §3.6): each podium team's hero stands where its trophy or
// points mark was (the first larger), the teams below the podium get small heroes before their names, and a caption
// under the podium says what happens. When the live stage arrives the ceremony plays once, after the podium has
// risen: the winner waves, then jumps with the trophy in its raised hand while confetti falls (for a few seconds);
// second place applauds, third claps sourly, the others applaud, and with more than three teams the last one sulks.
// A shared win: every winner jumps and the trophy stands on their blocks. A first draw shows the end (trophy,
// idle heroes), previews stand still, reduced motion shows the poses at once and no confetti. A game
// without points has no ceremony: its heroes only stand there. `data-scene` = run | done for tests and e2e.
import type { HeroMode, HeroStanding, HeroTeam, Lang, SceneHeroes } from "../../hero-types.ts";
import { h } from "../../render/h.ts";
import { HEROES, type HeroEntry } from "../catalogue.ts";
import { showCaption } from "../director/stage-ops.ts";
import { HEROES_MARK } from "../mark.ts";
import { type Figure, createFigure } from "../rig/figure.ts";
import { play, prefersReducedMotion, stopAnimation } from "../rig/play.ts";
import { heroOf } from "../../game/cast.ts";
import { type Confetti, type Trophy, createConfetti, popTrophy, standingTrophy, trophyIn } from "./ceremony-fx.ts";
import { type CeremonyRole, ceremonyCaption, ceremonyRoles } from "./ceremony-plan.ts";
import { SLACK, fitDown, growReset, growUp, overflows } from "./fit.ts";
import { createTimers, sceneStart } from "./start.ts";

/** What the ceremony is drawn from. */
export interface CeremonyOptions {
  readonly lang: Lang;
  readonly mode: HeroMode;
  /** The game's teams in the order they were entered (their heroes). */
  readonly teams: readonly HeroTeam[];
  /** The final standings, best first, as the view drew them. */
  readonly lines: readonly HeroStanding[];
  /** The final view's root: podium steps, the list below them, its body and its foot. */
  readonly root: HTMLElement;
}

/** The ceremony waits this long for the podium's own entrance (styles/final.css: the first's team has risen by then). */
export const CEREMONY_DELAY_MS = 1700;
/** The winners wave first and jump with the trophy this much later; the jump lasts JUMP_MS. */
const JUMP_AT_MS = 900;
const JUMP_MS = 2000;
/** The others start clapping this long after the start, one after another. */
const CLAP_AT_MS = 250;
const CLAP_GAP_MS = 120;
/** The smallest the final's parts are drawn at against their normal size (`--qh-fit`), and the step down to it. */
const FIT_MIN = 0.5;
const FIT_STEP = 0.05;
/** The most the podium's heroes grow (`--qh-grow`) into the room the final leaves (Moni 2026-12-18: the accent). */
const GROW_MAX = 1.6;

/** One team's hero in the ceremony. */
interface Actor {
  readonly figure: Figure;
  readonly role: CeremonyRole;
  readonly entry: HeroEntry;
}

/** Puts every team's hero in place: in the podium's mark, or before the name of a line below the podium. */
function placeFigures({ teams, lines, root, mode }: CeremonyOptions): Actor[] {
  const entered = new Map(teams.map((team, index) => [team.id, index]));
  const looks = lines.map((line) => heroOf(line.team, entered.get(line.team.id) ?? 0));
  const roles = ceremonyRoles(lines, looks.map((look) => HEROES[look.hero].grumpy));
  const marks = [...root.querySelectorAll<HTMLElement>(".qp-podium-mark")];
  const names = [...root.querySelectorAll<HTMLElement>(".qp-rest-name")];
  return looks.flatMap((look, index) => {
    const slot = marks[index] ?? names[index - marks.length];
    if (slot === undefined) return [];
    const figure = createFigure({ ...look, mode: mode === "still" ? "still" : "idle" });
    if (index < marks.length) slot.replaceChildren(figure.element);
    else slot.prepend(figure.element);
    return [{ figure, role: roles[index] ?? "clap", entry: HEROES[look.hero] }];
  });
}

/** Stands a shared win's trophy on the middle of the winners' blocks (layout px, so the canvas's scale does not count). */
function standOnBlocks(trophy: Trophy, root: HTMLElement): void {
  const blocks = [...root.querySelectorAll<HTMLElement>('.qp-podium-step[data-rank="1"] > .qp-podium-block')];
  if (blocks.length === 0) return;
  const middle = blocks.reduce((sum, block) => sum + block.offsetLeft + block.offsetWidth / 2, 0) / blocks.length;
  trophy.element.style.setProperty("left", `${middle.toFixed(1)}px`);
  trophy.element.style.setProperty("top", `${String(blocks[0]?.offsetTop ?? 0)}px`);
}

/** Whether anything of the final is lost: a podium step taller than the podium, the list's lines or the view's texts past their box. */
function isCut(root: HTMLElement): boolean {
  const podium = root.querySelector<HTMLElement>(".qp-podium");
  const steps = [...root.querySelectorAll<HTMLElement>(".qp-podium-step")];
  if (podium !== null && steps.some((step) => step.offsetHeight > podium.clientHeight + SLACK)) return true;
  return overflows(root) || overflows(root.querySelector<HTMLElement>(".qp-rest"));
}

/** Whether a podium's hero has grown wider than its team's place (on a shared step it would stand over its neighbour). */
function isHeroWide(root: HTMLElement): boolean {
  return [...root.querySelectorAll<HTMLElement>(".qp-podium-team")].some((team) => {
    const figure = team.querySelector(".qh-figure")?.getBoundingClientRect();
    const box = team.getBoundingClientRect();
    return figure !== undefined && (figure.left < box.left - SLACK || figure.right > box.right + SLACK);
  });
}

/**
 * Draws the final's parts smaller together (`--qh-fit`, 1 down to {@link FIT_MIN}; styles/final.css zooms every part
 * but the confetti) while anything of it is lost: a hero on the podium is taller than the mark it replaces. Then the
 * podium's heroes grow (`--qh-grow`) as far as nothing is lost at that size.
 */
function fitCeremony(root: HTMLElement): void {
  growReset(root);
  fitDown(root, () => isCut(root), FIT_MIN, FIT_STEP);
  growUp(root, () => isCut(root) || isHeroWide(root), GROW_MAX);
}

/** The ceremony of a final with points: its trophy, its confetti and its timers. */
interface Ceremony {
  /** Puts the trophy in place the first time (the art must be in the page to be measured), and a shared win's again. */
  layout(): void;
  /** Plays the ceremony once, after the podium's entrance: everything at once under reduced motion. */
  play(): void;
  stop(): void;
}

/** The ceremony's run: `isPlaying` = it plays once (`play` mode), so the trophy waits hidden for the jump. */
function createCeremonyRun(actors: readonly Actor[], root: HTMLElement, isPlaying: boolean): Ceremony {
  const winners = actors.filter((actor) => actor.role === "win");
  const single = winners.length === 1 ? winners[0] : undefined;
  const timers = createTimers();
  let trophy: Trophy | null = null;
  let confetti: Confetti | null = null;
  // The winners jump with the trophy (it pops in), and the confetti falls — none under reduced motion.
  const cheer = (isReduced: boolean): void => {
    for (const winner of winners) void play(winner.figure.art, "win");
    trophy?.cup.style.removeProperty("opacity");
    if (isReduced) return;
    if (trophy !== null) popTrophy(trophy);
    confetti = createConfetti(root.clientHeight);
    root.prepend(confetti.element);
  };
  return {
    layout() {
      if (trophy === null) {
        trophy = single === undefined ? standingTrophy() : trophyIn(single.figure.art, single.entry);
        if (single === undefined) root.querySelector(".qp-podium")?.append(trophy.element);
        // Hidden until the jump of a ceremony still to play.
        if (isPlaying) trophy.cup.style.setProperty("opacity", "0");
      }
      if (single === undefined) standOnBlocks(trophy, root);
    },
    play() {
      const isReduced = prefersReducedMotion();
      // The podium rises first (styles/final.css); under reduced motion it stands at once.
      const at = isReduced ? 0 : CEREMONY_DELAY_MS;
      root.dataset["scene"] = isReduced ? "done" : "run";
      actors.filter((actor) => actor.role !== "win").forEach((actor, index) => {
        timers.later(isReduced ? 0 : at + CLAP_AT_MS + index * CLAP_GAP_MS, () => { void play(actor.figure.art, actor.role); });
      });
      if (isReduced) {
        cheer(true);
        return;
      }
      timers.later(at, () => { for (const winner of winners) void play(winner.figure.art, "wave"); });
      timers.later(at + JUMP_AT_MS, () => { cheer(false); });
      timers.later(at + JUMP_AT_MS + JUMP_MS, () => { root.dataset["scene"] = "done"; });
    },
    stop() {
      timers.clear();
      confetti?.stop();
      for (const actor of actors) stopAnimation(actor.figure.art);
    },
  };
}

/**
 * Creates the heroes of the final screen and its ceremony.
 * @param options - the final standings, the teams, the language, how the heroes move, and the view's root
 */
export function createCeremony(options: CeremonyOptions): SceneHeroes {
  const { lang, mode, lines, root } = options;
  const actors = placeFigures(options);
  root.setAttribute("data-heroes", "");
  const reset = (): void => { growReset(root); };
  if (!lines.some((line) => line.total > 0)) return { reset, layout: () => { fitCeremony(root); } };
  const caption = h("p", { class: "qh-caption", "data-qh": HEROES_MARK, "aria-hidden": "true" });
  showCaption({ caption }, ceremonyCaption(lang, lines, actors.map((actor) => actor.role)));
  root.querySelector(".qp-final-body")?.after(caption);
  const run = createCeremonyRun(actors, root, mode === "play");
  const start = sceneStart(mode === "play", () => { run.play(); });
  return {
    reset,
    layout() {
      fitCeremony(root);
      run.layout();
      start.layout();
    },
    destroy() {
      start.stop();
      run.stop();
    },
  };
}
