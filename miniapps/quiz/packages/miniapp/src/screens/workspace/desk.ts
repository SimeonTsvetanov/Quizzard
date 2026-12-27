// What the parts of the workspace share: the creator, the end of this visit, what is folded open, and how one part tells
// the others that the quiz was edited. Also how a part looks to the workspace: a pane that brings itself up to date.
import type { App } from "../../app/state.ts";

/** A part of the workspace that lives as long as the workspace does. */
export interface DeskPart {
  readonly element: HTMLElement;
  /** Brings the part up to date with the route and the quiz; what did not change stays as it is. */
  readonly update: () => void;
}

/** What the workspace's parts share. */
export interface Desk {
  readonly app: App;
  /** Ends when the workspace leaves the screen. */
  readonly signal: AbortSignal;
  /** The rounds whose questions show in the outline. */
  readonly openRounds: Set<string>;
  /** The open row of the right column; kept while the person goes from question to question. */
  openRow: string | null;
  /** After an edit made in a pane: the outline's rows, the totals and Play follow; the panes stay as they are. */
  readonly follow: () => void;
  /** A window opened from the bar's menu brings itself up to date with every redraw; `null` = none is open. */
  refreshWindow: (() => void) | null;
}
