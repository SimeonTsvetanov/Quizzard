// Shows one screen at a time (PLAN §1.1 item 6): the Home launcher or the mini-app outlet, the header
// Back button, the title and — after a route change — focus on the card that opened the mini-app,
// else the new screen's heading or region (accessibility §3). main.ts calls startScreens() once.
import type { MiniAppEntry } from "@simeonts/quizzard-core";
import { createHome, rememberLastUsed, type Home } from "../home/home.ts";
import { createMiniAppContext } from "../miniapps/context.ts";
import { createOutlet, type Outlet } from "../miniapps/outlet.ts";
import { launchQuery, miniAppName, openableIds } from "../miniapps/registry.ts";
import { playWordmark } from "../ui/splash.ts";
import { morphScreens } from "../ui/transition.ts";
import { setScreenTitle } from "../ui/title.ts";
import { passMove } from "./move-gate.ts";
import { createRouter, type ScreenRoute } from "./router.ts";

/** The static elements of app/index.html the screens use. */
interface ScreenElements {
  readonly homeView: HTMLElement;
  readonly homeHeading: HTMLElement;
  readonly launcher: HTMLElement;
  readonly outlet: HTMLElement;
  readonly back: HTMLButtonElement;
  readonly brand: HTMLAnchorElement;
  /** The tool's name beside the logo in the header. */
  readonly toolName: HTMLElement;
  /** The header's button group; a mounted mini-app's header slot goes first in it. */
  readonly headerActions: HTMLElement;
  /** The header's start (Back, the logo, the tool's name); a mini-app's title slot goes last in it. */
  readonly headerStart: HTMLElement;
}

/**
 * Starts routing: shows the screen of the current address and follows every later change.
 * @param entries - the registry (app/src/miniapps/registry.ts)
 * @throws {@link Error} when app/index.html lacks one of the screen elements (a build bug)
 */
export function startScreens(entries: readonly MiniAppEntry[]): void {
  const elements = findElements();
  const home = createHome(elements.launcher, entries);
  // The mini-app on show and its own title part (`context.shell.setTitle`); null = its name.
  let active: { readonly entry: MiniAppEntry; readonly query: URLSearchParams; titlePart: string | null } | null = null;
  const showTitle = (): void => { setScreenTitle(active === null ? null : (active.titlePart ?? miniAppName(active.entry))); };

  const router = createRouter({ ids: openableIds(entries), onScreen: throughMoveGate((route, isFirst) => { show(route, isFirst); }) });
  const outlet = createOutlet({
    element: elements.outlet,
    onHome: () => { router.navigation.home(); },
    createContext: (entry, query, isCurrent) => createMiniAppContext({
      entry,
      query,
      navigation: router.navigation,
      headerActions: elements.headerActions,
      headerStart: elements.headerStart,
      setTitle: (part) => {
        if (!isCurrent() || active === null) return; // a replaced mount no longer owns the title
        active.titlePart = part;
        showTitle();
      },
    }),
  });

  const show = (route: ScreenRoute, isFirst: boolean): void => {
    const entry = route.kind === "miniapp" ? entries.find((candidate) => candidate.meta.id === route.id) : undefined;
    const previous = active;
    active = entry === undefined || route.kind !== "miniapp" ? null : { entry, query: route.query, titlePart: null };
    const next = active;
    const update = (): Promise<void> | undefined => {
      const mounted = changeScreen({ elements, home, outlet, next, isFirst });
      showTitle();
      return mounted;
    };
    if (isFirst) {
      if (next !== null) home.releaseOrder(); // straight into a tool: Home has not been seen in this order
      void update(); // a page load: nothing to animate from
      return;
    }
    morphScreens({ // the tool grows out of its Home card and shrinks back into it (ui/transition.ts)
      from: next === null ? elements.outlet : home.cardOf(next.entry.meta.id),
      update, ...(next === null ? { after: playWordmark } : {}), // Home: the name arrives again once it is over
      to: () => (next === null ? home.cardOf(previous?.entry.meta.id ?? "") : elements.outlet),
    });
  };

  elements.back.addEventListener("click", () => { router.navigation.back(); });
  elements.brand.addEventListener("click", (event) => {
    if (active === null) return; // on Home the link reloads the start page, as before routing
    event.preventDefault();
    router.navigation.home();
  });
  remountOnNewData(outlet, () => active);
  document.addEventListener("i18n:change", () => {
    home.render();
    labelScreen(elements, active?.entry);
    showTitle();
  });
  // Before the first screen, whatever it is: the footer and the Home text stay invisible until the
  // cards exist (home.css), so a deep link must not leave the list busy.
  home.render();
  router.start();
}

/**
 * Settings → clear or import: the open mini-app is unmounted first (it saves what is on screen when it goes) and mounted
 * again afterwards, so it shows the new saved state, not the old one.
 */
function remountOnNewData(outlet: ReturnType<typeof createOutlet>, current: () => { readonly entry: MiniAppEntry; readonly query: URLSearchParams } | null): void {
  document.addEventListener("app:data-clearing", () => { if (current() !== null) outlet.clear(); });
  document.addEventListener("app:data-cleared", () => {
    const active = current();
    if (active !== null) void outlet.show(active.entry, launchQuery(active.entry, active.query));
  });
}

/** Shows a screen; `isFirst` is true for the screen of the page load. */
type ShowScreen = (route: ScreenRoute, isFirst: boolean) => void;

/**
 * Passes every move after the first screen through move-gate.ts, where a waiting new version may take it (DECISIONS
 * 2026-12-14). The update code may hold a move for a moment while it asks the other tabs: a move it lets go late runs
 * only if no newer move came meanwhile.
 */
function throughMoveGate(show: ShowScreen): ShowScreen {
  let moves = 0;
  return (route, isFirst) => {
    if (isFirst) {
      show(route, isFirst);
      return;
    }
    moves += 1;
    const move = moves;
    passMove(() => { if (move === moves) show(route, isFirst); });
  };
}

/** What {@link changeScreen} works on. */
interface ScreenChange {
  readonly elements: ScreenElements;
  readonly home: Home;
  readonly outlet: Outlet;
  /** The mini-app to show, or null for Home. */
  readonly next: { readonly entry: MiniAppEntry; readonly query: URLSearchParams } | null;
  readonly isFirst: boolean;
}

/**
 * Puts Home or a mini-app on screen: mounts or unmounts, shows the right view and the Back button,
 * and moves the focus (not on a page load, which keeps the browser's focus start — skip link first).
 * @returns the mini-app's mount, when one was started
 */
function changeScreen({ elements, home, outlet, next, isFirst }: ScreenChange): Promise<void> | undefined {
  let mounted: Promise<void> | undefined;
  if (next === null) {
    outlet.clear();
    if (!isFirst) backOnHome(home);
  } else {
    rememberLastUsed(next.entry.meta.id);
    mounted = outlet.show(next.entry, launchQuery(next.entry, next.query));
  }
  // The open tool's colour themes the whole page (generated/accent.css, `:root[data-tool]`).
  if (next === null) delete document.documentElement.dataset["tool"];
  else document.documentElement.dataset["tool"] = next.entry.meta.id;
  elements.homeView.hidden = next !== null;
  elements.outlet.hidden = next === null;
  elements.back.hidden = next === null;
  labelScreen(elements, next?.entry);
  if (isFirst) return mounted;
  window.scrollTo({ top: 0 });
  const target = next === null ? (home.takeReturnFocus() ?? elements.homeHeading) : elements.outlet;
  target.focus({ preventScroll: true });
  return mounted;
}

/** Back on Home from a tool: the cards are drawn again (the install offer comes back by itself, ui/toast.ts). */
function backOnHome(home: { render(): void }): void {
  home.render(); // the last used mini-app may have changed while Home was hidden
}

/** Names the outlet region after the mini-app (read when focus moves there) and shows its name in the header. */
function labelScreen({ outlet, toolName }: ScreenElements, entry: MiniAppEntry | undefined): void {
  toolName.hidden = entry === undefined;
  toolName.textContent = entry === undefined ? "" : miniAppName(entry);
  if (entry === undefined) outlet.removeAttribute("aria-label");
  else outlet.setAttribute("aria-label", miniAppName(entry));
}

function findElements(): ScreenElements {
  return {
    homeView: required(HTMLElement, "[data-view=home]"),
    homeHeading: required(HTMLElement, "[data-home-heading]"),
    launcher: required(HTMLElement, "[data-launcher]"),
    outlet: required(HTMLElement, "[data-outlet]"),
    back: required(HTMLButtonElement, "[data-back]"),
    brand: required(HTMLAnchorElement, "[data-home-link]"),
    toolName: required(HTMLElement, "[data-header-tool]"),
    headerActions: required(HTMLElement, "[data-header-actions]"),
    headerStart: required(HTMLElement, "[data-header-start]"),
  };
}

function required<T extends Element>(type: abstract new () => T, selector: string): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`app/index.html has no ${selector}`);
  return element;
}
