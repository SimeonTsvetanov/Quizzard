// The calm states of /join (SPEC O2, O7, B5; mock-ups P3, P8a, P8b): in the lobby (P3, and the team may change its name
// or hero there), waiting for the next question, coming back after a reload, removed by the host (P8a: join again as a
// new team), the game over or the room gone (P8b), the team taken over by another screen, a page too old for its room.
// From the lobby, the end, a room gone and a removal the team can join another game (a second room in one evening).
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { Screen } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import { type ViewParts, actionButton, heroSlot, title } from "./frame.ts";

/** The bar of a seated team: its head and name; the brand before a seat (or after the room let it go). */
function teamTop(context: ViewContext): ViewParts["top"] {
  const { picture } = context.page().model;
  return picture === null ? { kind: "brand" } : { kind: "team", name: picture.name, hero: picture.hero };
}

/** A centred state: a sign or the team's hero, a title, a line, its actions. */
function calm(context: ViewContext, parts: { readonly figure: Node; readonly title: PhoneTextKey; readonly text: PhoneTextKey; readonly more?: readonly Node[]; readonly actions?: readonly Node[]; readonly top?: ViewParts["top"] }): ViewParts {
  const { say } = context;
  return { top: parts.top ?? teamTop(context), centre: true, body: [parts.figure, title(say(parts.title)), ...(parts.more ?? []), h("p", { class: "join-text" }, say(parts.text))], actions: parts.actions ?? [] };
}

/** A state's sign: a mark on a round chip. */
function sign(name: PhoneIcon, busy = false): HTMLElement {
  const element = h("span", { class: "join-sign" }, icon(name, 40));
  element.toggleAttribute("data-busy", busy);
  return element;
}

/** The team's own hero, big (P3, P8b); the brand's sign when there is no team. */
function ownHero(context: ViewContext): Node {
  const { picture } = context.page().model;
  return picture === null ? sign("check") : heroSlot(picture.hero, "join-figure");
}

/**
 * Builds a calm state's screen.
 * @param context - the page's words, state and actions
 * @param screen - one of the calm screens
 */
export function stateView(context: ViewContext, screen: Extract<Screen, { kind: "lobby" | "wait" | "end" | "removed" | "gone" | "replaced" | "outdated" | "connecting" }>): ViewParts {
  const { say, actions, home } = context;
  const another = actionButton(say("another.join"), { onClick: actions.another });
  switch (screen.kind) {
    case "lobby":
      // Quiet: in the lobby the team is where it should be — this is for a PIN typed for the wrong room.
      return calm(context, { figure: ownHero(context), title: "lobby.title", text: "lobby.text", actions: [actionButton(say("lobby.edit"), { onClick: actions.edit }), actionButton(say("another.join"), { quiet: true, onClick: actions.another })] });
    case "wait":
      return calm(context, { figure: ownHero(context), title: "wait.title", text: "wait.text" });
    case "end": {
      // The team's place, once the podium is on show.
      const { mine } = screen;
      const place = mine === null ? [] : [h("p", { class: "join-place" }, say("over.place", { place: mine.place, of: screen.of, points: new Intl.NumberFormat(context.lang, { maximumFractionDigits: 2 }).format(mine.total) }))];
      return calm(context, { figure: ownHero(context), title: "over.title", text: "over.soon", more: place, actions: [homeLink(say("over.home"), home), another] });
    }
    case "gone":
      if (screen.early) return calm(context, { figure: ownHero(context), title: "over.closedTitle", text: "over.closed", actions: [another, homeLink(say("over.home"), home)] });
      return calm(context, { figure: ownHero(context), title: "over.title", text: "over.gone", actions: [homeLink(say("over.home"), home), another] });
    case "removed":
      return calm(context, { figure: sign("removed"), title: "removed.title", text: "removed.text", actions: [actionButton(say("removed.again"), { onClick: actions.again }), another], top: { kind: "brand" } });
    case "replaced":
      return calm(context, { figure: sign("info"), title: "replaced.title", text: "replaced.text" });
    case "outdated":
      return calm(context, { figure: sign("alert"), title: "outdated.title", text: "outdated.text", actions: [actionButton(say("outdated.reload"), { primary: true, onClick: actions.reload })] });
    case "connecting":
      return calm(context, { figure: sign("busy", true), title: "link.connecting", text: "lost.kept" });
  }
}

/** "Go to Quizmage": a link that looks like the page's buttons. */
function homeLink(label: string, home: string): HTMLAnchorElement {
  return h("a", { class: "join-button", href: home }, label);
}
