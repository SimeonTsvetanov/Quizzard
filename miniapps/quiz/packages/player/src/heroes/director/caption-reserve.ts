// The hero stage's caption line (director/stage.ts): the standings at rest, and the room it holds for a scene. The
// caption keeps the height of the tallest text it will show — the standings now, a scene's captions and the
// standings after it — so no caption resizes the board mid-scene (the board's fit measures it). The texts are worked
// out once per scene and measured in a twin of the caption, again only when its width or the page's fonts change.
import { h } from "../../render/h.ts";
import { type Part, standingsParts } from "../words/fill.ts";
import type { Plan } from "./planner.ts";
import { schedule } from "./schedule.ts";
import type { StageState } from "./stage-actors.ts";
import { sayParts, showCaption } from "./stage-ops.ts";

/**
 * Returns the caption of an order at rest: its shared places as the list shows them — level teams in the order of
 * the stage's teams (the standings'), not in the order they stand on their block.
 * @param state - the stage (its teams and language)
 * @param order - team ids, best first
 * @param ranks - the rank of each place
 */
export function standingsOf(state: StageState, order: readonly string[], ranks: readonly number[]): Part[] {
  const listed = [...state.teams.keys()];
  const lines = order.map((id, index) => ({ id, rank: ranks[index] ?? index + 1 }));
  lines.sort((a, b) => a.rank - b.rank || listed.indexOf(a.id) - listed.indexOf(b.id));
  const names = lines.map((line) => state.teams.get(line.id)?.name ?? line.id);
  return standingsParts(state.lang, names, lines.map((line) => line.rank));
}

/** Every text the caption shows for a scene: the standings now, the scene's captions and the standings after it. */
function captionTexts(state: StageState, plan: Plan | null): Part[][] {
  const texts = [standingsOf(state, state.shown, state.ranks)];
  if (plan === null) return texts;
  texts.push(standingsOf(state, plan.next, plan.ranks.next));
  for (const op of schedule(plan).ops) if (op.op === "say") texts.push(sayParts(state, op));
  return texts;
}

/**
 * The caption's height with its tallest text: each laid out in an invisible twin beside it (`.qh-caption-gauge`, the
 * same type at the caption's width), so the caption itself never changes while it is measured.
 */
function tallestOf(state: StageState, texts: readonly (readonly Part[])[]): number {
  const { caption } = state;
  const gauge = h("p", { class: "qh-caption-gauge", "aria-hidden": "true" });
  gauge.style.setProperty("inline-size", `${String(caption.clientWidth)}px`);
  caption.after(gauge);
  let tallest = 0;
  for (const parts of texts) {
    showCaption({ caption: gauge }, parts);
    tallest = Math.max(tallest, gauge.offsetHeight);
  }
  gauge.remove();
  return tallest;
}

/** The fonts the page has loaded so far: a font that arrives late changes every text's height. */
function loadedFonts(): number {
  let loaded = 0;
  if (typeof document.fonts === "undefined") return loaded;
  for (const face of document.fonts) if (face.status === "loaded") loaded += 1;
  return loaded;
}

/**
 * Creates the caption's reserve of a stage: called with the scene to come (or null for the standings shown) before
 * every fit of the board; sets the caption's least height to that of its tallest text.
 * @param state - the stage
 */
export function captionReserve(state: StageState): (plan: Plan | null) => void {
  let texts: { readonly plan: Plan | null; readonly parts: readonly Part[][] } | null = null;
  let measured: { readonly key: string; readonly height: number } | null = null;
  return (plan) => {
    const width = state.caption.clientWidth;
    if (width === 0) return;
    if (texts?.plan !== plan) {
      texts = { plan, parts: captionTexts(state, plan) };
      measured = null;
    }
    const key = `${String(width)}:${String(loadedFonts())}`;
    if (measured?.key !== key) measured = { key, height: tallestOf(state, texts.parts) };
    state.caption.style.setProperty("min-block-size", `${String(measured.height)}px`);
  };
}
