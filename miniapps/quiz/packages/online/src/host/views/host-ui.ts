// What the host's online views are drawn with besides the player's context (online ARCHITECTURE §2 `views`): the QR
// code's modules, the marks the player's icon set has not, and — in the host's window only — the way a choice made on
// a view reaches the online game. The audience's window gets the same views without `act`: it shows, never changes.
import type { OnlineAction } from "../game/model.ts";

/** A QR code as one path of dark modules on a square of `side` modules (the quiet zone included). */
export interface QrCode {
  readonly side: number;
  readonly path: string;
}

/** A mark the player's own icons do not have. */
export type HostMark = "phone" | "lock" | "undo" | "online" | "pin" | "copy";

/** What the online views need from the page. */
export interface HostUi {
  /** Encodes a text as a QR code; `null` when it does not fit. Left out = the lobby shows no code. */
  readonly qr?: (text: string) => QrCode | null;
  /** Draws a mark (decorative, `aria-hidden`). Left out = none. */
  readonly mark?: (name: HostMark) => SVGElement;
  /**
   * Shares a text that holds its own link: the device's share sheet, else the page's own way; it says itself what became
   * of it. Left out = no "Share" beside the way in. Never in the audience's window.
   */
  readonly share?: (text: string) => void;
  /** Applies a choice of the host to the online game (rename, remove); left out in the audience's window. */
  readonly act?: (action: OnlineAction) => void;
}
