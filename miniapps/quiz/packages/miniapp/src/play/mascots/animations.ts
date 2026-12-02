// The animation player of the /mascots playground: one mascot, one rig animation, played, replayed, slowed to a
// quarter and scrubbed frame by frame. With reduced motion the rig shows each animation's end pose (rig.css), and
// the player says so. Every mascot and every animation comes from the registry and the rig's ANIMATIONS.
import { h } from "../../dom/h.ts";
import { button, colourGroup, selectField, viewHead } from "./controls.ts";
import type { LabView } from "./gallery.ts";
import { animationNames, mascotLabel, type AnimationName, type LabContext } from "./lab.ts";
import { finished, freezeAt, isPaused, lengthOf, reducedMotion, restart, resume, setRate } from "./timeline.ts";

/** What the player shows. */
interface Pick {
  hero: string;
  anim: AnimationName;
  colour: number;
  rate: number;
}

/** The art box with the chosen hero in it, made anew for every pick of a hero or a colour. */
function heroBox(context: LabContext, pick: Pick): { box: HTMLElement; art: SVGSVGElement } {
  const mascot = context.mascots.find((one) => one.id === pick.hero) ?? context.mascots[0];
  if (mascot === undefined) throw new Error("no mascot is registered");
  const art = context.lab.createHeroArt(mascot.id, pick.colour);
  const figure = h("span", { class: "qh-figure quiz-lab-figure--big", "data-qh": "lab" }, h("span", { class: "qh-ring" }), art);
  context.lab.paintTeam(figure, pick.colour);
  return { box: figure, art };
}

/** The status line: the animation, its kind and its length. */
function statusText(context: LabContext, pick: Pick, length: number): string {
  const spec = context.lab.ANIMATIONS[pick.anim];
  const kind = spec.kind === "loop" ? "loops" : `${spec.kind}, ${String(spec.ms)} ms`;
  const speed = pick.rate === 1 ? "" : " · at 0.25×";
  const motion = reducedMotion() ? " · reduced motion: the end pose" : "";
  return `${pick.anim} (${kind}) · one look ${String(length)} ms${speed}${motion}`;
}

/** The scrub bar: freezes the art at the chosen moment. */
function scrubBar(onScrub: (ms: number) => void): HTMLInputElement {
  // 50 ms steps: an arrow key moves a visible amount; the value is read out in ms.
  const range = h("input", { type: "range", min: "0", max: "1000", step: "50", value: "0", class: "quiz-lab-range", "aria-valuetext": "0 ms", "data-lab-scrub": "" });
  range.addEventListener("input", () => {
    range.setAttribute("aria-valuetext", `${range.value} ms`);
    onScrub(Number(range.value));
  });
  return range;
}

/**
 * Draws the animation player.
 * @param context - the heroes and the registry
 */
export function animationsView(context: LabContext): LabView {
  const pick: Pick = { hero: context.mascots[0]?.id ?? "", anim: "idle", colour: 0, rate: 1 };
  const stage = h("div", { class: "quiz-lab-player", "data-lab-player": "" });
  const status = h("p", { class: "quiz-lab-status", role: "status", "data-lab-status": "" });
  const scrubLabel = h("span", { class: "quiz-lab-label" }, "Frame: 0 ms");
  let current = heroBox(context, pick);
  let turn = 0;
  const scrub = scrubBar((ms) => {
    freezeAt(current.art, ms);
    scrubLabel.textContent = `Frame: ${String(ms)} ms`;
  });
  const start = (): void => {
    turn += 1;
    const mine = turn;
    restart(current.art, pick.anim);
    // The animations exist once the art's style is computed: measured a frame later.
    requestAnimationFrame(() => {
      if (mine !== turn) return;
      setRate(current.art, pick.rate);
      const length = lengthOf(current.art);
      scrub.max = String(Math.max(100, length));
      scrub.value = "0";
      scrub.setAttribute("aria-valuetext", "0 ms");
      scrubLabel.textContent = "Frame: 0 ms";
      status.textContent = statusText(context, pick, length);
      // A one-shot goes back to idle once its motion is over, as on the stage; a hold keeps its end pose.
      if (context.lab.ANIMATIONS[pick.anim].kind !== "once" || reducedMotion()) return;
      void finished(current.art).then(() => { if (mine === turn && current.art.dataset["anim"] === pick.anim) current.art.dataset["anim"] = "idle"; });
    });
  };
  const playOn = (): void => {
    if (isPaused(current.art)) resume(current.art);
    else start();
  };
  const redraw = (): void => {
    current = heroBox(context, pick);
    stage.replaceChildren(current.box);
    start();
  };
  const heroes = context.mascots.map((mascot) => ({ value: mascot.id, label: mascotLabel(mascot) }));
  const anims = animationNames(context.lab).map((name) => ({ value: name, label: name }));
  const slow = button("Slow 0.25×", () => {
    pick.rate = pick.rate === 1 ? 0.25 : 1;
    slow.setAttribute("aria-pressed", String(pick.rate !== 1));
    setRate(current.art, pick.rate);
    status.textContent = statusText(context, pick, lengthOf(current.art));
  }, { "aria-pressed": "false", "data-lab-slow": "" });
  const controls = h("div", { class: "quiz-lab-controls" },
    selectField("Mascot", heroes, pick.hero, (value) => { pick.hero = value; redraw(); }),
    // Safe: the select's values are the animation names.
    selectField("Animation", anims, pick.anim, (value) => { pick.anim = value as AnimationName; start(); }),
    colourGroup(context.lab, pick.colour, (colour) => { pick.colour = colour; redraw(); }),
    h("div", { class: "quiz-lab-buttons" }, button("Play", playOn, { "data-lab-play": "" }), button("Replay", start, { "data-lab-replay": "" }), slow),
    h("label", { class: "quiz-lab-field" }, scrubLabel, scrub));
  const element = h("section", { class: "quiz-lab-view", "data-lab-view": "animations" },
    viewHead("Animations", "Every animation of the shared rig on any mascot: play, replay, slow it to a quarter or scrub it frame by frame."),
    h("div", { class: "quiz-lab-split" }, controls, h("div", { class: "quiz-lab-stagebox" }, stage, status)));
  redraw();
  return { element, destroy: () => { turn += 1; } };
}
