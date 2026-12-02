// The /mascots playground (brief M-01, DECISIONS 2026-12-01): an unlisted developer page with every mascot in every
// animation and scene, the mascot sheet and "Try a new mascot". Its own entry (app/mascots/index.html →
// app/src/mascots/main.ts) mounts it; the page bundles the heroes itself (play/heroes.ts, imported statically). Each view is drawn when
// it is chosen (`#gallery`, `#animations`, `#scenes`, `#sheet`, `#try`) and stopped when another one is.
import "../../styles/tokens.css";
import "../../styles/mascots.css";
import { h } from "../../dom/h.ts";
import { animationsView } from "./animations.ts";
import { chipGroup } from "./controls.ts";
import { galleryView, type LabView } from "./gallery.ts";
import { loadLab, type LabContext } from "./lab.ts";
import { scenesView } from "./scenes.ts";
import { sheetView } from "./sheet.ts";
import { tryView } from "./try.ts";

/** The views, in the order of the page's nav, by their hash. */
export const VIEWS = [
  { id: "gallery", name: "Gallery", draw: galleryView },
  { id: "animations", name: "Animations", draw: animationsView },
  { id: "scenes", name: "Scenes", draw: scenesView },
  { id: "sheet", name: "Mascot sheet", draw: sheetView },
  { id: "try", name: "Try a new mascot", draw: tryView },
] as const satisfies readonly { id: string; name: string; draw: (context: LabContext) => LabView }[];

/** The theme switch: the page follows the system until one is picked (not saved: the page stores nothing). */
function themeSwitch(): HTMLFieldSetElement {
  const root = document.documentElement;
  const now = root.getAttribute("data-theme") ?? "system";
  const choices = [{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }];
  return chipGroup("Theme", choices, now, (value) => {
    if (value === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", value);
  });
}

/**
 * The motion switch (WCAG 2.2.2): pauses every animation of the views; reduced motion shows the end poses anyway.
 * @param root - the views' outlet (inside the page's scope, where the quiz's scoped styles reach)
 */
function motionSwitch(root: HTMLElement): HTMLFieldSetElement {
  const choices = [{ value: "on", label: "Moving" }, { value: "paused", label: "Paused" }];
  return chipGroup("Motion", choices, "on", (value) => {
    if (value === "paused") root.setAttribute("data-lab-motion", "paused");
    else root.removeAttribute("data-lab-motion");
  });
}

/** The view a hash names; the gallery for any other. */
function viewOf(hash: string): (typeof VIEWS)[number] {
  return VIEWS.find((view) => `#${view.id}` === hash) ?? VIEWS[0];
}

/** The page's nav: a link per view, the current one marked. */
function navOf(): { nav: HTMLElement; mark: (id: string) => void } {
  const links = VIEWS.map((view) => h("a", { class: "quiz-lab-tab", href: `#${view.id}`, "data-lab-tab": view.id }, view.name));
  const nav = h("nav", { class: "quiz-lab-nav", "aria-label": "Views" }, ...links);
  const mark = (id: string): void => {
    for (const link of links) {
      if (link.dataset["labTab"] === id) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  };
  return { nav, mark };
}

/**
 * Mounts the playground.
 * @param root - the page's main element (`data-miniapp="quiz"`, so the creator's scoped styles apply)
 */
export function mountMascots(root: HTMLElement): void {
  const context = loadLab();
  const { nav, mark } = navOf();
  const outlet = h("div", { class: "quiz-lab-outlet" });
  let current: LabView | null = null;
  const show = (isFocused: boolean): void => {
    const view = viewOf(location.hash);
    current?.destroy();
    current = view.draw(context);
    outlet.replaceChildren(current.element);
    mark(view.id);
    root.dataset["labReady"] = view.id;
    if (isFocused) current.element.querySelector<HTMLElement>("h2")?.focus();
  };
  const head = h("header", { class: "quiz-lab-head" },
    h("div", {}, h("h1", { class: "quiz-lab-h1" }, "Mascots"),
      h("p", { class: "quiz-lab-lead" }, `Every Quizzard hero (${String(context.mascots.length)}) in every animation and scene, from the mascot registry. An unlisted page for developers: nothing here is saved or sent.`)),
    h("div", { class: "quiz-lab-switches" }, themeSwitch(), motionSwitch(outlet)));
  root.replaceChildren(head, nav, outlet);
  window.addEventListener("hashchange", () => { show(true); });
  show(false);
}
