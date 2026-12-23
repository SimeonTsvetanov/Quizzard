// The words of the link between the open Quiz creator and the relay (docs/agents/SPEC.md §4a; services/agents): what the
// app says to the relay and the relay to the app over one WebSocket, and the envelope every frame travels in. Types, a
// few constants and writing a frame; reading one back (every field checked, unknown ones refused) is guards.ts.
// The tool list travels in `hello`: the relay answers an assistant's `tools/list` with exactly what the connected app
// offers, keeps no copy of the catalogue, and so can never drift from the app's version.

/** The link's version, carried as `v` in every frame. */
export const PROTOCOL = 1;
/** Marks every frame as one of ours: `{ mark, v, ...message }`. */
export const LINK_MARK = "quizmage-agent";
/** The versions the relay reads. The first one: nothing is before it. A later version adds itself in front. */
export const SPOKEN_VERSIONS: readonly number[] = [PROTOCOL];

/** Any value JSON can hold. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
/** A JSON object. */
export type JsonObject = Readonly<Record<string, Json>>;

/** What the app tells about a tool beside its words (the catalogue's `ToolHints`, agent-tools `types.ts`). */
export interface LinkToolHints {
  /** The tool changes nothing. */
  readonly readOnly: boolean;
  /** The tool may ask the person in the app before it does its work. */
  readonly asksPerson: boolean;
  /** The answer holds text a person typed: untrusted for the assistant. */
  readonly returnsUserText: boolean;
}

/**
 * A tool's input as JSON Schema: any JSON object with `type: "object"`. Typed by that one field, so that a catalogue's
 * own schema type (an interface, which has no index signature) can be sent as it is; the reader checks the rest as JSON.
 */
export interface LinkSchema {
  readonly type: "object";
}

/** One tool as the app offers it: what the relay needs to answer `tools/list`. Never a function, never user text. */
export interface LinkTool {
  /** Lower case with underscores, at most `TOOL_NAME_MAX` characters. */
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** The input as JSON Schema: an object schema (`type: "object"`), plain JSON within `TOOL_SCHEMA_MAX_BYTES`. */
  readonly inputSchema: LinkSchema;
  readonly hints: LinkToolHints;
}

/** Why the relay ends a link. */
export type ByeWhy =
  /** The app speaks a version the relay does not. */
  | "version"
  /** The same device opened a newer socket (another tab). */
  | "replaced"
  /** The device was forgotten ("Disconnect"): its sign-ins are revoked. */
  | "disconnected"
  /** The relay's day is used up. */
  | "budget"
  /** The app let three calls in a row run out of time: the relay stops waiting for it. A reload makes a new link. */
  | "silent";

/**
 * An assistant's sign-in for this device, as the relay tells the app about it. Nothing here is proof of who the
 * assistant is but `host`, and `name` only together with `verified`.
 */
export interface LinkAsk {
  /** The sign-in's id: random, made by the relay, the handle for `allow`, `refuse` and `drop`. */
  readonly link: string;
  /** The host the sign-in went back to (`claude.ai`): the one thing the relay checked for every client. */
  readonly host: string;
  /** What the client calls itself, cut to `ASSISTANT_NAME_MAX` and without control, format or bidi characters; may be empty. */
  readonly name: string;
  /** `true`: the client named itself by a web address the relay read its name from. `false`: the name is its own claim. */
  readonly verified: boolean;
}

/** A sign-in the person allowed. */
export interface AllowedLink extends LinkAsk {
  /** When the code was typed, in ms since the epoch. */
  readonly since: number;
}

/** The app's first frame: who it is and what it offers. */
export interface Hello {
  readonly t: "hello";
  /** The device key: 22 base64url characters. The relay keeps only its SHA-256. */
  readonly key: string;
  readonly tools: readonly LinkTool[];
  /**
   * The device's public inbox key (seal.ts `isInboxKey`): a P-256 point as base64url. With it the relay may keep a new
   * quiz an assistant makes while the app is closed, sealed so that only this device can open it. An app that sends
   * none gets no inbox.
   */
  readonly inboxKey?: string;
}

/** A new quiz that waited at the relay while the app was closed, as the relay hands it over. */
export interface InboxItem {
  /** The item's id: random, made by the relay, the handle for `took` and `dropped`. */
  readonly id: string;
  /** The quiz in the draft format as JSON text, sealed to the device's inbox key (seal.ts): base64url. */
  readonly sealed: string;
  /** When the assistant made it, in ms since the epoch. */
  readonly since: number;
  /**
   * The sign-in of the assistant that made it (the `link` of the relay's `links`): when the person ends that
   * assistant, the app adds nothing more of it. Left out by a relay of before 2026-12-23.
   */
  readonly link?: string;
  /** Where that assistant's sign-in went back to (`claude.ai`), for the line that tells the person who made the quiz. */
  readonly host?: string;
}

/** The app's answer to a `call`. */
export interface Result {
  readonly t: "result";
  /** The call's id, as the relay sent it. */
  readonly id: string;
  /** `false` = a refusal: nothing was changed, and `text` says why. */
  readonly ok: boolean;
  readonly text: string;
  /** Compact JSON, when the tool has any. */
  readonly data?: Json;
}

/** What the app sends the relay. */
export type AppUp =
  | Hello
  | Result
  /** The person allows the sign-in the relay asked about: its assistant may call tools from now on. */
  | { readonly t: "allow"; readonly link: string }
  /** The person refuses the sign-in the relay asked about: it is ended. */
  | { readonly t: "refuse"; readonly link: string }
  /** The person ends one sign-in they allowed before. */
  | { readonly t: "drop"; readonly link: string }
  /** The app stored the quiz of an inbox item: the relay deletes its copy. */
  | { readonly t: "took"; readonly id: string }
  /** The app cannot open or read an inbox item (another key, a damaged or changed text): the relay deletes it. */
  | { readonly t: "dropped"; readonly id: string }
  | { readonly t: "bye" };

/** What the relay sends the app. */
export type RelayDown =
  /** The `hello` was taken: calls may come. */
  | { readonly t: "welcome" }
  /**
   * Someone typed this device's code at the sign-in page: until the app answers `allow` or `refuse` with this `link`,
   * that assistant can call no tool. Sent when it happens and again after every `welcome`, for ten minutes; then it ends.
   */
  | ({ readonly t: "asking" } & LinkAsk)
  /** The sign-ins the person allowed, all of them: sent after every `welcome` and whenever the list changes. */
  | { readonly t: "links"; readonly links: readonly AllowedLink[] }
  /**
   * New quizzes that waited while the app was closed, sent after a `welcome` (one frame per quiz): the app opens each,
   * reads it as a `create_quiz` call and answers `took` or `dropped` with its `id`.
   */
  | { readonly t: "inbox"; readonly items: readonly InboxItem[] }
  /** The app's `allow` was taken: the assistant whose sign-in went back to `host` may call tools now. */
  | { readonly t: "linked"; readonly host: string }
  /** Run a tool and answer with a `result` of the same `id`. */
  | { readonly t: "call"; readonly id: string; readonly name: string; readonly input: JsonObject }
  /** The relay waits no longer for this call's `result` (its time is up, or the assistant went away). */
  | { readonly t: "cancel"; readonly id: string }
  | { readonly t: "bye"; readonly why: ByeWhy };

/** A direction of travel on the link. */
export type Direction = "appUp" | "relayDown";
/** The union read in each direction. */
export interface Messages {
  readonly appUp: AppUp;
  readonly relayDown: RelayDown;
}

/** A frame as it was read: the version it was written in and its checked message. */
export interface Received<M> {
  readonly v: number;
  readonly message: M;
}

/**
 * Writes a frame: the message in its envelope, as JSON.
 * @param message - what to say
 * @param v - the version written
 */
export function wrapFrame(message: AppUp | RelayDown, v: number = PROTOCOL): string {
  return JSON.stringify({ mark: LINK_MARK, v, ...message });
}
