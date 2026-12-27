// The two ways to send the room's invitation (Moni 2026-12-27), side by side wherever the host reads the way in — the
// lobby's plate, the host panel, the menu: "Share" (the device's share sheet, or the app's own WhatsApp and Copy) and
// "Copy invitation" (the clipboard, one press; the button itself says it is copied). Only in the host's window: the
// audience's gets no `act` and so none of it.
import { type GameState, type PlayEnv, h, icon, openDialog, releaseAfterPointer } from "@simeonts/quizzard-quiz-player/kit";
import { type Online, onlineOf } from "../game/model.ts";
import { type HostWords, hostWords } from "../i18n/index.ts";
import type { HostUi } from "./host-ui.ts";
import { inviteText, takesLateTeam } from "./invite-model.ts";
import { pinGroups, typedAddress } from "./lobby-model.ts";
import { hostRoot } from "./parts.ts";

/** How long the button says "Copied!", in ms. */
export const COPIED_MS = 2_000;

/** What the buttons are drawn with. */
export interface InviteParts {
  readonly env: PlayEnv;
  readonly ui: HostUi;
  /** The game as it is when a button is pressed. */
  readonly read: () => GameState;
  /** The class of each button: the stage's pill, or a row of the menu. */
  readonly look: "qp-button" | "qp-menu-button";
}

/** The invitation of the game on show; `null` once it is not online any more (the room was closed meanwhile). */
function invitationOf({ env, read }: InviteParts): string | null {
  const state = read();
  const online = onlineOf(state);
  if (online === undefined) return null;
  return inviteText(hostWords(env.lang), { quiz: env.file.quiz.name, joinUrl: online.joinUrl, pin: online.pin, hasHeroes: state.heroes === true });
}

/** The clipboard refused: the text itself, selected, to copy by hand. */
function showToCopy(env: PlayEnv, text: string, opener: HTMLElement): void {
  const root = hostRoot();
  if (root === null) return;
  const words = hostWords(env.lang);
  const field = h("textarea", { class: "qp-invite-text", readonly: "", rows: "7", "aria-label": words.copyInvite });
  field.value = text;
  openDialog({ root, name: "invite", title: words.copyFailed, t: env.t, content: [h("p", {}, words.copyByHand), field], opener, onClose: () => undefined });
  field.focus();
  field.select();
}

/** "Copy invitation" and "Copied!", each with its mark, lie in one cell, so the button keeps its width when it says "Copied!" (the stylesheet hides the other, from a screen reader too). */
function copyButton(parts: InviteParts, said: HTMLElement): HTMLButtonElement {
  const { env, ui, look } = parts;
  const words = hostWords(env.lang);
  const mark = ui.mark?.("copy");
  const label = h("span", { class: "qp-invite-words" }, h("span", {}, ...(mark === undefined ? [] : [mark]), words.copyInvite), h("span", {}, icon("check", 22), words.copied));
  const button = h("button", { type: "button", class: `${look} qp-invite-copy`, "data-invite": "copy", "data-focus": "invite-copy" }, label);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const copied = (): void => {
    clearTimeout(timer);
    button.setAttribute("data-copied", "");
    // Emptied first: a second copy is said again, a live region says only what changes.
    said.textContent = "";
    requestAnimationFrame(() => { said.textContent = words.copied; });
    timer = setTimeout(() => {
      button.removeAttribute("data-copied");
      said.textContent = "";
    }, COPIED_MS);
  };
  releaseAfterPointer(button);
  button.addEventListener("click", () => {
    const text = invitationOf(parts);
    if (text === null) return;
    // Inside an async function, so that a page without a clipboard (its types say it always has one) lands in the same place.
    void (async () => { await navigator.clipboard.writeText(text); })().then(copied, () => { showToCopy(env, text, button); });
  });
  return button;
}

/** "Share": the page's own share, handed the text alone — it holds the address, which a link beside it would repeat. */
function shareButton(parts: InviteParts, share: (text: string) => void): HTMLButtonElement {
  const button = h("button", { type: "button", class: `${parts.look} qp-invite-share`, "data-invite": "share", "data-focus": "invite-share" }, icon("share", 22), h("span", {}, hostWords(parts.env.lang).shareInvite));
  releaseAfterPointer(button);
  button.addEventListener("click", () => {
    const text = invitationOf(parts);
    if (text !== null) share(text);
  });
  return button;
}

/**
 * Returns the two buttons that send the room's invitation, in a row of their own with the line that says "Copied!" to a
 * screen reader. "Share" is left out where the page cannot share.
 * @param parts - the game, the page's parts and how the buttons look
 */
export function inviteButtons(parts: InviteParts): HTMLElement {
  const said = h("span", { class: "qp-visually-hidden", role: "status" });
  const share = parts.ui.share;
  return h("div", { class: "qp-invite", "data-invite-row": "" }, ...(share === undefined ? [] : [shareButton(parts, share)]), copyButton(parts, said), said);
}

/** "quizmage.com/join · PIN 482 913", for a host who says the way in aloud. */
function wayIn(online: Online, words: HostWords): HTMLElement {
  return h("p", { class: "qp-invite-where" }, h("span", {}, typedAddress(online.joinUrl)), " · ", h("span", {}, `${words.pin} ${pinGroups(online.pin)}`));
}

/**
 * Returns the menu's part for a team that comes late: the way in and the two buttons, while the room still takes a team;
 * nothing otherwise.
 * @param env - the game's fixed parts
 * @param state - the game as the menu opens (a modal: it does not change under it by the host's hand)
 * @param ui - the page's parts
 */
export function lateInvite(env: PlayEnv, state: GameState, ui: HostUi): readonly HTMLElement[] {
  const online = onlineOf(state);
  if (online === undefined || ui.act === undefined || !takesLateTeam(state)) return [];
  const words = hostWords(env.lang);
  return [h("section", { class: "qp-menu-section", "data-menu-part": "invite" },
    h("h3", { class: "qp-menu-heading" }, words.lateTitle),
    wayIn(online, words),
    inviteButtons({ env, ui, read: () => state, look: "qp-menu-button" }),
    h("p", { class: "qp-menu-note" }, words.lateNote))];
}
