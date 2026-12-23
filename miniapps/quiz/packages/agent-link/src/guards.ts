// Reading frames off the link (protocol.ts): one reader per direction, each an allowlist by `t` with every field checked
// for type and size and every unknown key refused; what comes out is a fresh object. Written by hand like online-core's
// (no schema library: the app's lazy chunk and the Worker stay small). Never throws.
import { isDeviceKey } from "./code.ts";
import { BAD, type Check, type Checked, flag, isFields, json, jsonObject, list, literal, matching, oneOf, optional, strict, text } from "./fields.ts";
import { CALL_ID_MAX, CALL_INPUT_MAX_BYTES, HOST_MAX, INBOX_MAX, INBOX_SEALED_MAX, LINKS_MAX, LINK_ID_MAX, LINK_ID_MIN, RESULT_MAX_BYTES, RESULT_TEXT_MAX, TOOLS_MAX, TOOL_DESCRIPTION_MAX, TOOL_NAME_MAX, TOOL_SCHEMA_MAX_BYTES, TOOL_TITLE_MAX, fitsBytes } from "./limits.ts";
import { shownName } from "./name.ts";
import { isInboxKey, isSealed } from "./seal.ts";
import { type AllowedLink, type AppUp, type Direction, type InboxItem, LINK_MARK, type LinkSchema, type LinkTool, type LinkToolHints, type Messages, type Received, type RelayDown, SPOKEN_VERSIONS } from "./protocol.ts";

/** The envelope's keys: on every frame, read by {@link readFrame} itself. */
const ENVELOPE = ["mark", "v"] as const;

const TOOL_NAME = new RegExp(`^[a-z][a-z0-9_]{0,${String(TOOL_NAME_MAX - 1)}}$`);
const CALL_ID = new RegExp(`^[A-Za-z0-9_-]{1,${String(CALL_ID_MAX)}}$`);
/** A host as a sign-in went back to it: a DNS name or an IP address, with a port when it has one. */
const HOST = /^[a-z0-9.:[\]-]+$/;

const deviceKey: Check<string> = (value) => (typeof value === "string" && isDeviceKey(value) ? value : BAD);
const toolName = matching(TOOL_NAME);
const callId = matching(CALL_ID);
const host: Check<string> = (value) => (typeof value === "string" && value.length >= 1 && value.length <= HOST_MAX && HOST.test(value) ? value : BAD);

const LINK_ID = new RegExp(`^[A-Za-z0-9_-]{${String(LINK_ID_MIN)},${String(LINK_ID_MAX)}}$`);
const linkId = matching(LINK_ID);

/**
 * Tells whether a text has the shape of a sign-in's id (`link`): 16 to 43 base64url characters.
 * @param text - any text
 */
export function isLinkId(text: string): boolean {
  return LINK_ID.test(text);
}
const assistantName: Check<string> = (value) => (typeof value === "string" && value === shownName(value) ? value : BAD);
/** A moment in ms since the epoch. */
const moment: Check<number> = (value) => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : BAD);
const allowedLink = strict<AllowedLink>({ link: linkId, host, name: assistantName, verified: flag, since: moment });
/** A list of allowed sign-ins whose ids are all different. */
const allowedLinks: Check<readonly AllowedLink[]> = (value) => {
  const checked = list(allowedLink, LINKS_MAX)(value);
  if (checked === BAD) return BAD;
  return new Set(checked.map((one) => one.link)).size === checked.length ? checked : BAD;
};

const hints = strict<LinkToolHints>({ readOnly: flag, asksPerson: flag, returnsUserText: flag });

const schema: Check<LinkSchema> = (value) => {
  const checked = jsonObject(TOOL_SCHEMA_MAX_BYTES)(value);
  return checked !== BAD && checked["type"] === "object" ? { ...checked, type: "object" } : BAD;
};

const tool = strict<LinkTool>({ name: toolName, title: text(TOOL_TITLE_MAX, 1), description: text(TOOL_DESCRIPTION_MAX, 1), inputSchema: schema, hints });

/** A list of tools whose names are all different. */
const tools: Check<readonly LinkTool[]> = (value) => {
  const checked = list(tool, TOOLS_MAX)(value);
  if (checked === BAD) return BAD;
  return new Set(checked.map((one) => one.name)).size === checked.length ? checked : BAD;
};

const inboxKey: Check<string> = (value) => (typeof value === "string" && isInboxKey(value) ? value : BAD);
const sealed: Check<string> = (value) => (typeof value === "string" && value.length <= INBOX_SEALED_MAX && isSealed(value) ? value : BAD);
const inboxItem = strict<InboxItem>({ id: callId, sealed, since: moment, link: optional(linkId), host: optional(host) });
/** A list of waiting quizzes whose ids are all different. */
const inboxItems: Check<readonly InboxItem[]> = (value) => {
  const checked = list(inboxItem, INBOX_MAX)(value);
  if (checked === BAD) return BAD;
  return checked.length > 0 && new Set(checked.map((one) => one.id)).size === checked.length ? checked : BAD;
};

type Readers<M extends { readonly t: string }> = { readonly [T in M["t"]]: Check<Extract<M, { readonly t: T }>> };

const APP_UP: Readers<AppUp> = {
  hello: strict<Extract<AppUp, { t: "hello" }>>({ t: literal("hello"), key: deviceKey, tools, inboxKey: optional(inboxKey) }, ENVELOPE),
  result: strict<Extract<AppUp, { t: "result" }>>({ t: literal("result"), id: callId, ok: flag, text: text(RESULT_TEXT_MAX), data: optional(json(RESULT_MAX_BYTES)) }, ENVELOPE),
  allow: strict({ t: literal("allow"), link: linkId }, ENVELOPE),
  refuse: strict({ t: literal("refuse"), link: linkId }, ENVELOPE),
  drop: strict({ t: literal("drop"), link: linkId }, ENVELOPE),
  took: strict({ t: literal("took"), id: callId }, ENVELOPE),
  dropped: strict({ t: literal("dropped"), id: callId }, ENVELOPE),
  bye: strict({ t: literal("bye") }, ENVELOPE),
};

const RELAY_DOWN: Readers<RelayDown> = {
  welcome: strict({ t: literal("welcome") }, ENVELOPE),
  asking: strict<Extract<RelayDown, { t: "asking" }>>({ t: literal("asking"), link: linkId, host, name: assistantName, verified: flag }, ENVELOPE),
  links: strict({ t: literal("links"), links: allowedLinks }, ENVELOPE),
  linked: strict({ t: literal("linked"), host }, ENVELOPE),
  inbox: strict({ t: literal("inbox"), items: inboxItems }, ENVELOPE),
  call: strict({ t: literal("call"), id: callId, name: toolName, input: jsonObject(CALL_INPUT_MAX_BYTES) }, ENVELOPE),
  cancel: strict({ t: literal("cancel"), id: callId }, ENVELOPE),
  bye: strict({ t: literal("bye"), why: oneOf(["version", "replaced", "disconnected", "budget", "silent"]) }, ENVELOPE),
};

/** Picks the reader of a message by its `t`; a `t` that is not one of the union's is BAD. */
function byTag<M extends { readonly t: string }>(readers: Readers<M>): Check<M> {
  const table = new Map<unknown, Check<M>>(Object.entries<Check<M>>(readers));
  return (value) => {
    if (!isFields(value)) return BAD;
    const check = table.get(value["t"]);
    return check === undefined ? BAD : check(value);
  };
}

const MESSAGES: { readonly [D in Direction]: Check<Messages[D]> } = { appUp: byTag<AppUp>(APP_UP), relayDown: byTag<RelayDown>(RELAY_DOWN) };

function readMessage<D extends Direction>(raw: unknown, direction: D): Messages[D] | null {
  const check: Check<Messages[D]> = MESSAGES[direction];
  try {
    const checked: Checked<Messages[D]> = check(raw);
    return checked === BAD ? null : checked;
  } catch {
    // Because a hand-made value (not JSON) can carry a getter or a Proxy that throws: that is a bad message too.
    return null;
  }
}

/**
 * Reads what the app sent the relay.
 * @param raw - anything (a parsed frame, with or without its envelope)
 * @returns a fresh message with every field checked; `null` for an unknown `t`, an unknown key, or a missing, wrong or
 * oversized field. Never throws.
 */
export function readAppUp(raw: unknown): AppUp | null {
  return readMessage(raw, "appUp");
}

/**
 * Reads what the relay sent the app.
 * @param raw - anything
 * @returns a fresh message with every field checked; `null` for anything else. Never throws.
 */
export function readRelayDown(raw: unknown): RelayDown | null {
  return readMessage(raw, "relayDown");
}

function parsed(text: string, maxBytes: number): Readonly<Record<string, unknown>> | null {
  if (!fitsBytes(text, maxBytes)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // Because a frame that is not JSON is simply a bad frame: the caller counts it.
    return null;
  }
  return isFields(raw) && raw["mark"] === LINK_MARK ? raw : null;
}

/**
 * Reads the version a frame was written in, whatever it says: so the relay can answer `bye version` to a frame of a
 * version it does not read.
 * @param text - the frame as it arrived
 * @param maxBytes - the most UTF-8 bytes the text may have
 * @returns the envelope's `v`; `null` for a frame too large, not JSON, without our mark or without a whole number as `v`
 */
export function versionOf(text: string, maxBytes: number): number | null {
  const v = parsed(text, maxBytes)?.["v"];
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
}

/**
 * Reads one frame's text: first its size (before parsing), then the JSON, the envelope's mark and version, then the
 * message of the given direction.
 * @param text - the frame as it arrived
 * @param direction - whose union to read
 * @param maxBytes - the most UTF-8 bytes the text may have (`APP_FRAME_MAX_BYTES`, `RELAY_FRAME_MAX_BYTES`)
 * @returns the version and the checked message; `null` for a frame too large, not JSON, without our mark, of a
 * version not in `SPOKEN_VERSIONS`, or whose message fails its reader. Never throws.
 */
export function readFrame<D extends Direction>(text: string, direction: D, maxBytes: number): Received<Messages[D]> | null {
  const raw = parsed(text, maxBytes);
  if (raw === null) return null;
  const v = raw["v"];
  if (typeof v !== "number" || !SPOKEN_VERSIONS.includes(v)) return null;
  const message = readMessage(raw, direction);
  return message === null ? null : { v, message };
}
