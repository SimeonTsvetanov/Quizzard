// The mascot sheet of the /mascots playground: every mascot × every rig animation, frozen at one moment of each
// animation (like the review contact sheets), to check a new mascot at a glance. A table: a row per mascot, a column
// per animation; both come from the registry and the rig's ANIMATIONS.
import { h } from "../../dom/h.ts";
import { chipGroup, viewHead } from "./controls.ts";
import type { LabView } from "./gallery.ts";
import { animationNames, type AnimationName, type LabContext } from "./lab.ts";
import { freezeAt, lengthOf } from "./timeline.ts";

/** The moments the sheet can show, in tenths of each animation's look. */
const MOMENTS = [0.1, 0.3, 0.5, 0.7, 0.9, 1] as const;

/** One frozen cell: a hero's art in one animation. */
interface Cell {
  readonly art: SVGSVGElement;
  readonly anim: AnimationName;
}

/** One cell of the table. */
function cellOf(context: LabContext, hero: LabContext["mascots"][number], anim: AnimationName): { td: HTMLTableCellElement; cell: Cell } {
  const art = context.lab.createHeroArt(hero.id, 0);
  art.dataset["anim"] = anim;
  const figure = h("span", { class: "qh-figure quiz-lab-figure--cell", "data-qh": "lab" }, h("span", { class: "qh-ring" }), art);
  context.lab.paintTeam(figure, 0);
  const td = h("td", { class: "quiz-lab-cell" }, figure, h("span", { class: "quiz-lab-hidden" }, `${hero.name}, ${anim}`));
  return { td, cell: { art, anim } };
}

/**
 * Freezes every cell at a share of its animation's look: a one-shot's motion, a loop's cycle.
 * @param context - the heroes' lab (the one-shots' lengths)
 * @param cells - the cells
 * @param share - 0–1
 */
function freeze(context: LabContext, cells: readonly Cell[], share: number): void {
  for (const { art, anim } of cells) {
    const spec = context.lab.ANIMATIONS[anim];
    const length = spec.kind === "loop" ? lengthOf(art) : spec.ms;
    // The very end of a one-shot is its next start: one millisecond before it.
    freezeAt(art, Math.max(0, Math.round(length * share) - (share === 1 ? 1 : 0)));
  }
}

/**
 * Draws the mascot sheet.
 * @param context - the heroes and the registry
 */
export function sheetView(context: LabContext): LabView {
  const anims = animationNames(context.lab);
  const cells: Cell[] = [];
  const rows = context.mascots.map((hero) => {
    const tds = anims.map((anim) => {
      const { td, cell } = cellOf(context, hero, anim);
      cells.push(cell);
      return td;
    });
    return h("tr", { "data-mascot": hero.id }, h("th", { scope: "row", class: "quiz-lab-rowhead" }, hero.name), ...tds);
  });
  const head = h("tr", {}, h("th", { scope: "col", class: "quiz-lab-rowhead" }, "Mascot"), ...anims.map((anim) => h("th", { scope: "col", class: "quiz-lab-colhead" }, anim)));
  let share = 0.5;
  const moments = chipGroup("Moment of each animation", MOMENTS.map((moment) => ({ value: String(moment), label: `${String(moment * 100)} %` })), String(share), (value) => {
    share = Number(value);
    freeze(context, cells, share);
  });
  const table = h("table", { class: "quiz-lab-sheet", "data-lab-sheet": "" }, h("caption", { class: "quiz-lab-hidden" }, "Every mascot in every animation"), h("thead", {}, head), h("tbody", {}, ...rows));
  const element = h("section", { class: "quiz-lab-view", "data-lab-view": "sheet" },
    viewHead("Mascot sheet", `All ${String(context.mascots.length)} mascots × all ${String(anims.length)} animations, frozen at one moment of each.`),
    moments,
    h("div", { class: "quiz-lab-scroll", tabindex: "0", role: "region", "aria-label": "The sheet (scrolls sideways)" }, table));
  // The animations exist once the cells' style is computed, after the view is in the page.
  const frame = requestAnimationFrame(() => { freeze(context, cells, share); });
  return { element, destroy: () => { cancelAnimationFrame(frame); } };
}
