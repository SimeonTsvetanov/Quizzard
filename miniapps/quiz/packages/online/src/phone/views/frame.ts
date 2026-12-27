// The frame every screen of /join sits in (docs/online/screens: `.join-page`): the bar (the brand before a team has a
// seat, then the team's head and name), `<main>` with the banner of P7 above the screen's own body and the windows a
// screen opens over it, and the bar of actions in the thumb zone. A screen is built once and changed in place
// (`update`), so a field keeps its focus.
import type { PhoneModel } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { Screen } from "../screen.ts";

/** What a screen draws and how it changes in place. */
export interface ViewParts {
  /** The bar: the brand, or the team this phone plays for. */
  readonly top: { readonly kind: "brand" } | { readonly kind: "team"; readonly name: string; readonly hero: string };
  /** The body is centred on the screen (a state with nothing to do but wait). */
  readonly centre: boolean;
  readonly body: readonly Node[];
  readonly actions: readonly Node[];
  /** Windows over the screen (the pyramid's entry window): beside the body, so the banner of P7 never puts them out of reach. */
  readonly layers?: readonly Node[];
  /** Changes what changes without a new screen: errors, busy, taken heroes, the clock. */
  readonly update?: (screen: Screen) => void;
  /** Sends what is typed and not sent, before another screen takes this one's place; whether something went out. */
  readonly flush?: () => boolean;
  /** Stops what the screen runs (a clock). */
  readonly dispose?: () => void;
}

/** The words a view needs, filled in. */
export type Say = (key: PhoneTextKey, values?: Readonly<Record<string, string | number>>) => string;

/**
 * Returns the bar of a seated team, its head and name; the brand before a seat.
 * @param model - the phone's model
 */
export function teamTop({ picture }: PhoneModel): ViewParts["top"] {
  return picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero };
}

/**
 * Creates an empty slot for a hero's still figure, filled once the heroes' chunk is there (`paintHeroes`).
 * @param hero - the hero's id, as the room has it
 * @param className - the slot's class: its size until the figure comes
 */
export function heroSlot(hero: string, className: string): HTMLElement {
  return h("span", { class: className, "data-hero": hero });
}

/**
 * Creates a screen's title: the heading the page moves the focus to when the screen changes, so a screen reader reads it.
 * @param text - the title
 */
export function title(text: string): HTMLHeadingElement {
  return h("h1", { class: "join-title", tabindex: "-1" }, text);
}

/**
 * Creates a button of the bar of actions.
 * @param label - its words
 * @param options - `primary` = the accent's fill (the one main action); `quiet` = words only, no chip (a way out few
 *   need); `form` = the form it submits; `onClick`
 */
export function actionButton(label: string, options: { readonly primary?: boolean; readonly quiet?: boolean; readonly form?: string; readonly onClick?: () => void }): HTMLButtonElement {
  const props: Record<string, string> = { class: "join-button", type: options.form === undefined ? "button" : "submit" };
  if (options.primary === true) props["data-primary"] = "";
  if (options.quiet === true) props["data-quiet"] = "";
  if (options.form !== undefined) props["form"] = options.form;
  const button = h("button", props, label);
  const { onClick } = options;
  if (onClick !== undefined) button.addEventListener("click", onClick);
  return button;
}

/** The app on the page's bar: its name and the address of its logo (app.config, through the page's HTML). */
export interface Brand {
  readonly name: string;
  readonly logo: string;
}

/**
 * Creates the bar: the brand, or the team's head and name (two lines at most; the whole name in its title).
 * @param top - what the bar shows
 * @param brand - the app's name and logo
 */
function bar(top: ViewParts["top"], brand: Brand): HTMLElement {
  if (top.kind === "brand") {
    return h("header", { class: "join-top" }, h("span", { class: "join-brand" }, h("img", { class: "join-brand-mark", src: brand.logo, alt: "", width: "32", height: "32" }), brand.name));
  }
  return h("header", { class: "join-top" }, h("p", { class: "join-team", title: top.name }, heroSlot(top.hero, "join-head"), h("span", { class: "join-team-name" }, top.name)));
}

/** The parts of a drawn frame the page changes in place. */
export interface Frame {
  readonly banner: HTMLElement;
  /** Loud: answers the quizmaster's device lacks. */
  readonly missing: HTMLElement;
  /** Calm: changes that came too late. */
  readonly late: HTMLElement;
  readonly body: HTMLElement;
  readonly actions: HTMLElement;
  readonly title: HTMLElement | null;
}

/**
 * Draws a screen into the page's root, replacing what was there.
 * @param root - the page's root (`.join-page`)
 * @param parts - the screen
 * @param options - the app's name and logo, and the banner's words
 */
export function drawFrame(root: HTMLElement, parts: ViewParts, options: { readonly brand: Brand; readonly say: Say }): Frame {
  const banner = h("p", { class: "join-banner", role: "status", hidden: "" }, icon("busy", 24), h("span", {}, options.say("lost.title"), h("span", { class: "join-banner-sub" })));
  const missing = h("p", { class: "join-alert", role: "alert" });
  const late = h("p", { class: "join-late", role: "status" });
  const body = h("div", { class: "join-body" }, ...parts.body);
  const main = h("main", { class: "join-main" }, banner, missing, late, body, ...(parts.layers ?? []));
  main.toggleAttribute("data-centre", parts.centre);
  const actions = h("div", { class: "join-actions" }, ...parts.actions);
  root.replaceChildren(bar(parts.top, options.brand), main, actions);
  return { banner, missing, late, body, actions, title: body.querySelector("h1") };
}

/**
 * Shows or hides the banner of P7: the room is out of reach; the screen stays, dimmed and out of reach too.
 * @param frame - the drawn frame
 * @param lost - whether the room is out of reach
 * @param sub - the line under the banner's title
 */
export function showLost(frame: Frame, lost: boolean, sub: string): void {
  frame.banner.hidden = !lost;
  const line = frame.banner.querySelector(".join-banner-sub");
  if (line !== null) line.textContent = sub;
  frame.body.toggleAttribute("inert", lost);
  frame.actions.toggleAttribute("inert", lost);
}

/**
 * Says something over whichever screen the phone is on, or takes it away; written only when what it says changes, so a
 * live region speaks it once.
 * @param line - the frame's line ({@link Frame.missing}, {@link Frame.late})
 * @param key - what it says, as text: the same key = nothing to write; `""` = nothing to say
 * @param content - the line's content
 */
export function sayOver(line: HTMLElement, key: string, content: () => readonly Node[]): void {
  if ((line.dataset["said"] ?? "") === key) return;
  line.dataset["said"] = key;
  line.replaceChildren(...(key === "" ? [] : content()));
}
