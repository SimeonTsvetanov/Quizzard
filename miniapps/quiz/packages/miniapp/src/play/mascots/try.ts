// "Try a new mascot" of the /mascots playground: paste a drawing in the mascot format (and, for a new mascot, its
// entry, paint and palette), check it with the mascot validator and, when it has no errors, see it on the rig in any
// animation and team colour. The drawing is read by the rig's own strict reader (art/markup.ts: createElementNS, no
// HTML sink); paint and palette are set through CSSOM on that copy alone. Nothing is saved or sent.
import { classRules, type Finding, type MascotBase } from "@simeonts/quizzard-quiz-player/mascot-check";
import { MASCOT_SHEETS } from "@simeonts/quizzard-quiz-player/mascot-sheets";
import { h } from "../../dom/h.ts";
import { button, colourGroup, selectField, viewHead } from "./controls.ts";
import type { LabView } from "./gallery.ts";
import { animationNames, type AnimationName, type LabContext } from "./lab.ts";
import { restart } from "./timeline.ts";
import { checkTry, declarations, paletteTokens, rootOf, type TryInput, type TryResult } from "./try-check.ts";

/** The fields of the form, by what they hold. */
type Fields = Record<keyof TryInput, HTMLTextAreaElement>;

/** A labelled text area. */
function area(label: string, rows: number, hook: string): { box: HTMLLabelElement; field: HTMLTextAreaElement } {
  const field = h("textarea", { class: "quiz-lab-area", rows: String(rows), spellcheck: "false", autocomplete: "off", [`data-lab-${hook}`]: "" });
  return { box: h("label", { class: "quiz-lab-field" }, h("span", { class: "quiz-lab-label" }, label), field), field };
}

/** The validator's base: the registry, the families' words and the heroes' stylesheets. */
function baseOf(context: LabContext): MascotBase {
  return { mascots: context.mascots, words: { en: context.lab.enWords.magic, bg: context.lab.bgWords.magic, de: context.lab.deWords.magic }, ...MASCOT_SHEETS };
}

/** The findings as a list, errors first. */
function findingList(result: TryResult): HTMLElement {
  const errors = result.findings.filter((finding) => finding.severity === "error").length;
  const warnings = result.findings.length - errors;
  const verdict = errors > 0 ? `${String(errors)} error(s), ${String(warnings)} warning(s): fix the errors to see it on the rig.` : `No errors (${String(warnings)} warning(s)): it is on the rig below.`;
  const rank = (finding: Finding): number => (finding.severity === "error" ? 0 : 1);
  const sorted = [...result.findings].sort((a, b) => rank(a) - rank(b));
  const item = (finding: Finding): HTMLElement => h("li", { class: "quiz-lab-finding", "data-severity": finding.severity }, h("strong", {}, `${finding.severity} [${finding.rule}] `), finding.message);
  return h("div", { "data-lab-verdict": errors > 0 ? "errors" : "ok" }, h("p", { class: "quiz-lab-verdict" }, verdict), h("ul", { class: "quiz-lab-findings" }, ...sorted.map(item)));
}

/** Copies the drawing in a team colour, with the entry's root values and the pasted paint and palette set through CSSOM. */
function drawTried(context: LabContext, input: TryInput, result: TryResult, colour: number): { figure: HTMLElement; art: SVGSVGElement } {
  const art = context.lab.cloneArt(context.lab.readArt(result.svg ?? ""));
  for (const [property, value] of rootOf(result.entry)) art.style.setProperty(property, value);
  for (const [property, value] of paletteTokens(input.palette)) art.style.setProperty(property, value);
  for (const [name, bodies] of classRules(input.paint)) {
    for (const part of art.querySelectorAll<SVGElement>(`.${CSS.escape(name)}`)) {
      for (const [property, value] of bodies.flatMap(declarations)) part.style.setProperty(property, value);
    }
  }
  art.setAttribute("aria-hidden", "true");
  context.lab.paintTeam(art, colour);
  const figure = h("span", { class: "qh-figure quiz-lab-figure--big", "data-qh": "lab", "data-lab-tried": "" }, h("span", { class: "qh-ring" }), art);
  context.lab.paintTeam(figure, colour);
  return { figure, art };
}

/** The rig preview of a drawing without errors: the art, an animation and a colour. */
function rigPreview(context: LabContext, input: TryInput, result: TryResult): HTMLElement {
  const box = h("div", { class: "quiz-lab-player" });
  let anim: AnimationName = "idle";
  let current = drawTried(context, input, result, 0);
  const draw = (colour: number): void => {
    current = drawTried(context, input, result, colour);
    box.replaceChildren(current.figure);
    restart(current.art, anim);
  };
  box.append(current.figure);
  restart(current.art, anim);
  const anims = animationNames(context.lab).map((name) => ({ value: name, label: name }));
  return h("div", { class: "quiz-lab-split" },
    h("div", { class: "quiz-lab-controls" },
      // Safe: the select's values are the animation names.
      selectField("Animation", anims, anim, (value) => { anim = value as AnimationName; restart(current.art, anim); }),
      colourGroup(context.lab, 0, draw)),
    h("div", { class: "quiz-lab-stagebox" }, box));
}

/** Fills the form with Stichy, the worked example of MASCOT-FORMAT.md (a registered mascot: checked as a change of it). */
function example(context: LabContext, fields: Fields): void {
  const stichy = context.mascots.find((mascot) => mascot.id === "stichy") ?? context.mascots.at(-1);
  if (stichy === undefined) return;
  fields.svg.value = context.lab.HEROES[stichy.id].art;
  fields.entry.value = JSON.stringify(stichy, null, 2);
  fields.paint.value = "";
  fields.palette.value = "";
}

/**
 * Draws the "Try a new mascot" panel.
 * @param context - the heroes and the registry
 */
export function tryView(context: LabContext): LabView {
  const svg = area("The drawing (SVG)", 8, "svg");
  const entry = area("Registry entry (JSON or the mascots.ts object; optional)", 5, "entry");
  const paint = area("New paint classes (CSS; optional)", 4, "paint");
  const palette = area("New palette tokens (CSS; optional)", 4, "palette");
  const fields: Fields = { svg: svg.field, entry: entry.field, paint: paint.field, palette: palette.field };
  // Only the verdict is a live region: the preview's controls stay outside it, so a check is announced once.
  const status = h("div", { role: "status" });
  const preview = h("div", {});
  const output = h("div", { class: "quiz-lab-output", "data-lab-output": "" }, status, preview);
  const check = (): void => {
    const input: TryInput = { svg: fields.svg.value, entry: fields.entry.value, paint: fields.paint.value, palette: fields.palette.value };
    const result = checkTry(input, baseOf(context));
    status.replaceChildren(findingList(result));
    preview.replaceChildren(...(result.svg === null ? [] : [rigPreview(context, input, result)]));
  };
  const element = h("section", { class: "quiz-lab-view", "data-lab-view": "try" },
    viewHead("Try a new mascot", "Paste a mascot in the format of MASCOT-FORMAT.md: the same check as pnpm mascot:check runs, and a drawing without errors is shown on the rig. Nothing is saved or sent."),
    h("form", { class: "quiz-lab-form", "data-lab-try": "" }, svg.box,
      h("details", { class: "quiz-lab-details" }, h("summary", {}, "Entry, paint and palette of a new mascot"), entry.box, paint.box, palette.box),
      h("div", { class: "quiz-lab-buttons" }, button("Check and show", check, { "data-lab-check": "" }), button("Load the example (Stichy)", () => { example(context, fields); }, { "data-lab-example": "" }))),
    output);
  element.querySelector("form")?.addEventListener("submit", (event) => { event.preventDefault(); check(); });
  return { element, destroy: () => undefined };
}
