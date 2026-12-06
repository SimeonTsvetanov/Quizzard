// The Home launcher (SPEC F1, PLAN T-07): one card per registry entry in the static list of
// app/index.html — a link for a ready mini-app, a quiet "Soon" card for a coming one — with the hero
// tool (Quizzes) first and large, then the last used one. router/screen.ts renders it on
// every Home show and on a language change.
import { routeHref, type MiniAppEntry } from "@simeonts/quizzard-core";
import { t } from "../i18n/index.ts";
import { HOME_HERO_ID, QUIZ_TOPIC_PARAM, miniAppName, miniAppTagline } from "../miniapps/registry.ts";
import { prefs } from "../storage/index.ts";
import { h } from "../ui/dom.ts";
import { icon } from "../ui/icons.ts";
import { orderForHome } from "./order.ts";

/** Shell pref (`quizzard:v1:last-app`) with the id of the mini-app opened last. */
const LAST_USED_KEY = "last-app";

/** The launcher as screen.ts uses it. */
export interface Home {
  /** Renders the cards in Home order and ends the list's busy state; keeps focus on a re-rendered card. */
  render(): void;
  /**
   * Returns the card of the mini-app last opened from a card and forgets it — where focus goes back
   * to on return (accessibility §3, "the trigger"); `null` when the mini-app was not opened from Home.
   */
  takeReturnFocus(): HTMLElement | null;
  /** The card of a mini-app, if it is in the list (the screen change grows out of it and shrinks back into it). */
  cardOf(id: string): HTMLElement | null;
  /**
   * Lets the next `render()` read the order afresh. For a page that opened straight into a tool: Home was drawn but
   * never seen, so the tool in use may lead the list when the user first comes to it.
   */
  releaseOrder(): void;
}

/**
 * Remembers the mini-app on show as the last used one (Home lists it first).
 * @param id - the mini-app's registry id
 */
export function rememberLastUsed(id: string): void {
  prefs.set(LAST_USED_KEY, id);
}

/**
 * Creates the launcher over the list element; nothing is rendered before `render()`.
 * @param list - the `<ul data-launcher>` of app/index.html (starts with `aria-busy="true"`)
 * @param entries - the registry
 */
export function createHome(list: HTMLElement, entries: readonly MiniAppEntry[]): Home {
  let openedId: string | null = null;
  // The order of this visit, fixed at the first render: a tool shrinks back into the tile it grew out of.
  // The tool used last moves to the top only at the next page load.
  let leading: string | null | undefined;
  list.addEventListener("click", (event) => {
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-card]") : null;
    if (card?.matches(":any-link") === true) openedId = card.dataset["card"] ?? null;
  });
  const cardOf = (id: string): HTMLElement | null => list.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
  return {
    render() {
      const focused = document.activeElement instanceof HTMLElement && list.contains(document.activeElement) ? document.activeElement.dataset["card"] : undefined;
      // `undefined` = not read yet; `null` = nothing was used before this visit, and that also stays.
      if (leading === undefined) leading = lastUsedId();
      // The hero keeps its place; the tool used last leads the small tiles after it (one tap back into the game).
      const ordered = orderForHome(entries, { lastUsedId: leading, heroId: HOME_HERO_ID });
      list.replaceChildren(...ordered.map((entry) => {
        const isHero = entry.meta.id === HOME_HERO_ID && entry.meta.status === "ready";
        return isHero ? h("li", { class: "launcher-item launcher-item--hero" }, card(entry, true), topicIdeas(entry)) : h("li", { class: "launcher-item" }, card(entry, false));
      }));
      list.removeAttribute("aria-busy");
      holdArrowsForFont(list);
      // Tiles rise in on the first drawing only (home.css): a redraw keeps them still under a screen change.
      requestAnimationFrame(() => { list.setAttribute("data-settled", ""); });
      if (focused !== undefined) cardOf(focused)?.focus();
    },
    takeReturnFocus() {
      const id = openedId;
      openedId = null;
      return id === null ? null : cardOf(id);
    },
    cardOf,
    releaseOrder() {
      leading = undefined;
    },
  };
}

/**
 * Hides the arrow of every "Open" pill until the pill's font is there. The bold face is first asked for when the
 * cards are drawn, and its words are narrower or wider than the fallback's: the arrow after them would move a few
 * pixels when the font lands — a layout shift on every first visit (CI 2026-11-24; the size depends on the fallback
 * font, so a machine whose fallback happens to match never shows it).
 */
function holdArrowsForFont(list: HTMLElement): void {
  const pill = list.querySelector<HTMLElement>(".launcher-action");
  const fonts = document.fonts as FontFaceSet | undefined;
  if (pill === null || fonts === undefined) return;
  const style = getComputedStyle(pill);
  // Built from the longhands: the computed `font` shorthand is empty in some browsers.
  const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const text = pill.textContent;
  let isReady: boolean;
  try {
    isReady = fonts.check(font, text);
  } catch {
    return; // a font string the browser does not take: leave the arrows as they are
  }
  if (isReady) return;
  list.setAttribute("data-font", "loading");
  const show = (): void => { list.removeAttribute("data-font"); };
  // A font that fails to load leaves the fallback in place: nothing moves any more, so the arrows show.
  fonts.load(font, text).then(show, show);
}

/** The saved last-used id; anything else in storage (hand-edited, older shape) counts as none. */
function lastUsedId(): string | null {
  const value = prefs.get<unknown>(LAST_USED_KEY, null);
  return typeof value === "string" ? value : null;
}

function card(entry: MiniAppEntry, isHero: boolean): HTMLElement {
  return entry.meta.status === "ready" ? readyCard(entry, isHero) : comingCard(entry);
}

/**
 * The whole card is one link (one tap target). Its name is its visible text — name, then tagline —
 * so the label people see is in the name (WCAG 2.5.3); the visual "Open" is left out.
 */
function readyCard(entry: MiniAppEntry, isHero: boolean): HTMLElement {
  const { id } = entry.meta;
  return withIcon(h(
    "a",
    { class: "launcher-card", "data-card": id, href: routeHref({ kind: "miniapp", id, query: new URLSearchParams() }) },
    mark(),
    texts(entry, isHero),
    h("span", { class: "launcher-action", "aria-hidden": "true" }, h("span", {}, t("app.home.open")), icon("arrow", 16)),
  ), entry);
}

/**
 * Three topic ideas under the hero (design research 2026-12-05, Top 10 #6): each a link that opens the hero tool's
 * "Make a quiz with AI" with its topic in Topic (`#/quiz?topic=…`). A link stores nothing; the window keeps the topic
 * only once the person changes something there.
 */
function topicIdeas(entry: MiniAppEntry): HTMLElement {
  const topics = [t("app.home.ideaOne"), t("app.home.ideaTwo"), t("app.home.ideaThree")];
  const link = (topic: string): HTMLElement => h(
    "a",
    { class: "launcher-idea", "data-idea": "", href: routeHref({ kind: "miniapp", id: entry.meta.id, query: new URLSearchParams({ [QUIZ_TOPIC_PARAM]: topic }) }) },
    icon("sparkles", 16),
    h("span", {}, topic),
  );
  return h("div", { class: "launcher-ideas", role: "group", "aria-label": t("app.home.ideas") }, ...topics.map(link));
}

/**
 * Same shape, not a link and not focusable: the visible "Soon" is decoration, the hidden "Coming
 * soon" is what a screen reader says — never a disabled-looking control.
 */
function comingCard(entry: MiniAppEntry): HTMLElement {
  return withIcon(h(
    "div",
    { class: "launcher-card", "data-card": entry.meta.id, "data-state": "coming" },
    mark(),
    texts(entry, false),
    h("span", { class: "launcher-soon", "aria-hidden": "true" }, t("app.home.soon")),
    h("span", { class: "visually-hidden" }, t("app.home.comingSoon")),
  ), entry);
}

/**
 * The tool's icon, drawn through a mask (styles/components/home.css) so it takes the colour of its
 * tile — white on the tool's own colour, the accent on a quiet "Soon" tile — instead of the green
 * baked into the file. The card carries the address: the mark and the big faint icon both use it.
 */
function mark(): HTMLElement {
  return h("span", { class: "launcher-mark", "aria-hidden": "true" });
}

/** Gives a card its tool's icon address (`--launcher-icon`). */
function withIcon<T extends HTMLElement>(card: T, entry: MiniAppEntry): T {
  // Set through the CSSOM, which the Content Security Policy allows (a style attribute it does not).
  // An absolute address: a relative one in a custom property is resolved against the stylesheet that
  // uses it (assets/…), not against the page.
  card.style.setProperty("--launcher-icon", `url("${new URL(entry.meta.icon, document.baseURI).href}")`);
  return card;
}

/** The name, then one line: the hero's pitch, a tagline on the others (not shown on a small phone tile, home.css). */
function texts(entry: MiniAppEntry, isHero: boolean): HTMLElement {
  return h(
    "span",
    { class: "launcher-text" },
    h("span", { class: "launcher-name" }, miniAppName(entry)),
    h("span", { class: "launcher-tagline" }, isHero ? t("app.home.heroPitch") : miniAppTagline(entry)),
  );
}
