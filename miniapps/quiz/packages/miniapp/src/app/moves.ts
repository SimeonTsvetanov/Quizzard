// The creator's moves to a screen of its own (`App.go`, `App.open`): the history entry is written first, then the screen
// is shown — at once, or through the host, which may carry a waiting new version on the move by a reload that lands on
// the entry (contract `shell.passMove`; DECISIONS 2026-12-15). Built once per mount by mount.ts, whose `show` loads and
// draws a screen.
import type { MiniAppContext } from "../contract.ts";
import { isMustReadDue } from "./must-read.ts";
import { isDeskMove } from "./room.ts";
import type { Route } from "./routes.ts";
import type { App } from "./state.ts";

/** One mount's "which show is the newest": a slow load for a screen already left is dropped. */
export interface Shows {
  count: number;
  /** The newest show, settled once its screen is drawn (or it gave way to a newer one). */
  last: Promise<void>;
}

/** Loads a screen, draws it and focuses `focus` (`null` = its title): mount.ts `show`. */
export type ShowRoute = (route: Route, focus: string | null) => Promise<void>;

/** What {@link createMoves} builds the moves of. */
export interface MoveParts {
  readonly app: App;
  readonly shows: Shows;
  readonly showRoute: ShowRoute;
}

/** Passes a move through the host (contract `shell.passMove`: it may carry a waiting new version), or shows it at once. */
function passMove(context: MiniAppContext, show: () => void): void {
  if (context.shell.passMove) context.shell.passMove(show);
  else show();
}

/** Writes the history entry of a screen: a new one, or the current one — always that one inside the workspace (room.ts). */
function write(app: App, route: Route, mode: "push" | "replace"): void {
  if (mode === "push" && !isDeskMove(app.nav.route(), route)) app.nav.push(route);
  else app.nav.replace(route);
}

/** Shows a screen whose entry is written, from the top of the page. */
function showFromTop({ shows, showRoute }: MoveParts, route: Route, focus: string | null): void {
  window.scrollTo({ top: 0 });
  shows.last = showRoute(route, focus);
}

/**
 * Shows a screen whose entry is written through the host (`App.open`): it may reload the page into a waiting new version
 * instead, which lands on that entry. Held while the host decides (a moment, or for good when the reload comes): a show
 * started meanwhile — Back, another move — wins over the held one. Never while a note that must be read is due
 * (must-read.ts): the reload would drop it unread.
 */
function showThroughHost(parts: MoveParts, route: Route, focus: string | null): void {
  const { app, shows } = parts;
  if (isMustReadDue(app)) {
    showFromTop(parts, route, focus);
    return;
  }
  const before = shows.count;
  passMove(app.context, () => {
    if (app.signal.aborted || shows.count !== before) return;
    showFromTop(parts, route, focus);
  });
}

/**
 * Builds a mount's `go` and `open` (state.ts `App`).
 * @param parts - the mounted creator, its shows and how a screen is shown
 */
export function createMoves(parts: MoveParts): Pick<App, "go" | "open"> {
  return {
    go(route, mode = "push", focus = null) {
      write(parts.app, route, mode);
      showFromTop(parts, route, focus);
    },
    open(route, mode = "push", focus = null) {
      write(parts.app, route, mode);
      showThroughHost(parts, route, focus);
    },
  };
}
