// The lobby (online SPEC O1, O2, B1; screens H2a, H2b): it stands in for the teams screen while the room waits for its
// teams — the kicker, the heading and the count over the arriving teams, the way in (QR code, address, PIN) beside
// them, and a line under them. The host renames and removes teams in it; the room's big screen (the audience's window,
// or the host's own stage while presenting is off) shows the same without those controls. Start is the bar's (face.ts).
import { type DrawnView, type GameState, type ViewContext, h } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, onlineOf } from "../game/model.ts";
import { type HostWords, fill, hostWords } from "../i18n/index.ts";
import type { HostUi } from "./host-ui.ts";
import { inviteButtons } from "./invite.ts";
import { type ListParts, lobbyList } from "./lobby-list.ts";
import { type LobbyModel, lobbyModel } from "./lobby-model.ts";
import { hostRoot, qrImage } from "./parts.ts";

/** How many lobby views were drawn: each hint gets an id of its own (a panel and a stage may show one at once). */
let drawnCount = 0;

/** The way in: the QR code on its white plate, the address, the PIN in two groups; for the host also how to send it. */
function joinPlate(model: LobbyModel, online: Online, words: HostWords, { ui, invite }: { readonly ui: HostUi; readonly invite: HTMLElement | null }): HTMLElement {
  const code = ui.qr?.(online.joinUrl) ?? null;
  const plate = h("span", { class: "qp-lobby-qr" });
  if (code !== null) plate.append(qrImage(code, fill(words.qr, { address: model.address })));
  else plate.hidden = true;
  return h("section", { class: "qp-lobby-join", "aria-label": words.join },
    plate,
    h("span", { class: "qp-lobby-address" }, model.address),
    h("span", { class: "qp-lobby-pin-label", "aria-hidden": "true" }, words.pin),
    pinText(model),
    ...(invite === null ? [] : [invite]));
}

/** The PIN in two groups, read out digit by digit (the groups alone would be said as two numbers). */
function pinText(model: LobbyModel): HTMLElement {
  return h("span", { class: "qp-lobby-pin" }, h("span", { "aria-hidden": "true" }, model.pin), h("span", { class: "qp-visually-hidden" }, model.pinSpoken));
}

/** Nobody yet: one line on what to do, where the rows will come. */
function emptyLine(model: LobbyModel, words: HostWords, ui: HostUi): HTMLElement {
  return h("p", { class: "qp-lobby-empty" }, ...(ui.mark ? [ui.mark("phone")] : []), h("span", {}, fill(words.empty, { address: model.address })));
}

/**
 * The bar's main button names the hint as the reason it is off (a press does nothing until a team is in): read with
 * the button by a screen reader. Found in the host's player, where the bar is.
 */
function describeStart(hint: HTMLElement, canStart: boolean): void {
  const start = hostRoot()?.querySelector('[data-control="next"]');
  if (start === null || start === undefined) return;
  if (canStart) {
    if (start.getAttribute("aria-describedby") === hint.id) start.removeAttribute("aria-describedby");
  } else start.setAttribute("aria-describedby", hint.id);
}

/** The lobby's parts that follow the game: the count, the teams or the empty line, the hint. */
interface LobbyBody {
  readonly count: HTMLElement;
  readonly box: HTMLElement;
  readonly hint: HTMLElement;
  sync(state: GameState, online: Online): void;
}

/** Draws the parts every lobby has, and how they follow the room. */
function lobbyBody(context: ViewContext, ui: HostUi, online: Online, isEditable: boolean): LobbyBody {
  const words = hostWords(context.env.lang);
  const parts: ListParts = { env: context.env, ui, words, isEditable };
  let model = lobbyModel(online, words, context.state);
  // Polite: each team that comes is said once, never over what the host is doing.
  const count = h("p", { class: "qp-lobby-count", role: "status" }, model.count);
  const list = lobbyList(parts, model.rows);
  const empty = emptyLine(model, words, ui);
  const box = h("div", { class: "qp-teams-box" }, model.rows.length === 0 ? empty : list.element);
  drawnCount += 1;
  const hint = h("p", { class: "qp-hint", id: `qp-lobby-hint-${String(drawnCount)}` }, model.hint);
  const sync = (state: GameState, now: Online): void => {
    model = lobbyModel(now, words, state);
    // Live: set only when it changes, so each team that comes is said once.
    if (count.textContent !== model.count) count.textContent = model.count;
    if (hint.textContent !== model.hint) hint.textContent = model.hint;
    list.sync(model.rows);
    const shown = model.rows.length === 0 ? empty : list.element;
    if (box.firstElementChild !== shown) box.replaceChildren(shown);
    if (isEditable) describeStart(hint, model.canStart);
  };
  if (isEditable) describeStart(hint, model.canStart);
  return { count, box, hint, sync };
}

/** Takes the reason off the bar's main button when the view that gave it is dropped. */
function forget(hint: HTMLElement): void {
  describeStart(hint, true);
}

/**
 * Draws the lobby on a stage: the host's (with its controls while it plays in this window), the audience's, a preview.
 * @param context - the view's context, on the teams screen of an online game in its lobby
 * @param ui - the page's QR code and marks, and the host's way to change the game
 */
export function lobbyStage(context: ViewContext, ui: HostUi): DrawnView {
  const online = onlineOf(context.state);
  if (online === undefined) throw new Error("lobbyStage: the game is not online");
  const words = hostWords(context.env.lang);
  const isEditable = context.canEdit && context.isLive && ui.act !== undefined;
  const body = lobbyBody(context, ui, online, isEditable);
  let latest = context.state;
  const invite = isEditable ? inviteButtons({ env: context.env, ui, read: () => latest, look: "qp-button" }) : null;
  const top = h("div", { class: "qp-teams-top" },
    h("p", { class: "qp-kicker" }, words.kicker),
    h("h1", { class: "qp-heading", "data-size": "m" }, words.waiting),
    body.count);
  const element = h("div", { class: "qp-view qp-lobby-view", "data-view": "lobby" }, top, body.box, joinPlate(lobbyModel(online, words), online, words, { ui, invite }), body.hint);
  return {
    element,
    sync: (state) => { latest = state; const now = onlineOf(state); if (now !== undefined) body.sync(state, now); },
    destroy: () => { if (isEditable) forget(body.hint); },
  };
}

/**
 * Draws the lobby's controls in the host panel (the audience's window is open): the PIN and address in a line with
 * the buttons that send them, the teams with their name fields and remove buttons, the hint.
 * @param context - the view's context
 * @param ui - the page's marks and the host's way to change the game
 */
export function lobbyPanel(context: ViewContext, ui: HostUi): DrawnView {
  const online = onlineOf(context.state);
  if (online === undefined) throw new Error("lobbyPanel: the game is not online");
  const words = hostWords(context.env.lang);
  const model = lobbyModel(online, words);
  const body = lobbyBody(context, ui, online, ui.act !== undefined);
  const where = h("p", { class: "qp-lobby-where" }, `${model.address} · `, h("span", { "aria-hidden": "true" }, `${words.pin} `), pinText(model));
  let latest = context.state;
  const invite = ui.act === undefined ? [] : [inviteButtons({ env: context.env, ui, read: () => latest, look: "qp-button" })];
  const element = h("div", { class: "qp-lobby-panel", "data-lobby-panel": "" }, where, ...invite, body.count, body.box, body.hint);
  return {
    element,
    sync: (state) => { latest = state; const now = onlineOf(state); if (now !== undefined) body.sync(state, now); },
    destroy: () => { forget(body.hint); },
  };
}
