// What a device tells the Worker about a call or a tool list (device.ts answers, mcp.ts turns it into MCP).
import type { LinkState } from "./sign-ins.ts";

/** What became of a call, as the Worker gets it; `data` is JSON text, so nothing of an answer is read here. */
export type CallAnswer =
  | { readonly kind: "result"; readonly ok: boolean; readonly text: string; readonly data: string | null }
  /** No app is connected, or it went away before it answered. */
  | { readonly kind: "absent" }
  | { readonly kind: "timeout" }
  /** Too many calls: in ten seconds (`rate`), waiting at once (`busy`), today for this device (`device`) or for everyone (`day`). */
  | { readonly kind: "limit"; readonly why: "rate" | "busy" | "device" | "day" }
  /** The name or the input cannot be sent as a call (not a tool's name, not an object, too large). */
  | { readonly kind: "input" }
  /** The token's sign-in waits for the person's `allow` in the app: nothing was passed on. */
  | { readonly kind: "pending" }
  /** The device does not know the token's sign-in (refused, dropped, forgotten, never answered): the token is dead. */
  | { readonly kind: "unknown" };

/** What the device offers an assistant now. */
export interface Offered {
  /** What the token's sign-in is to the device; only an allowed one may call the tools. */
  readonly state: LinkState;
  /** An app is connected. */
  readonly isOpen: boolean;
  /**
   * The tools of the app's last `hello` as the JSON text of a `LinkTool[]`, also while it is closed or the sign-in waits;
   * `null` when the device's app never said one, the sign-in is unknown, or a limit is reached.
   */
  readonly tools: string | null;
  /**
   * How many new quizzes wait for the app (made while it was closed); `null` when the device's app never sent an inbox
   * key, so nothing can be kept for it.
   */
  readonly inbox: number | null;
  /** Set when there were too many calls in ten seconds, or the day's calls are used up, for this device or for everyone. */
  readonly limit?: "rate" | "device" | "day";
}
