// The relay's MCP endpoint (docs/agents/SPEC.md §4a door B): `tools/list` answers with the device's app's own tools,
// `tools/call` passes a call to the app and gives its answer back. Served by the MCP SDK's `createMcpHandler`
// (@modelcontextprotocol/server: the 2026-07-28 revision, and 2025-era clients statelessly, on one route) around a
// server built per request with its two handlers set on the SDK's low-level server (`McpServer.server`, the SDK's own
// door for this) — the tool list is one device's, read at that moment, and a call's input is checked by the app, which
// answers in its own sentences, not by a copy of the schemas here (with the app closed the device answers itself, with
// the app's own code: closed.ts). The bearer token was
// checked before this file runs (oauth.ts); what it names is the device and one sign-in for it. The list is the same
// for a signed-in client whatever the moment — the status tool and the tools of the app's last `hello`, also while the
// sign-in waits for the person's yes and while the app is closed: clients ask for the list once and keep it, and this
// transport (stateless HTTP, one JSON answer per request) cannot send `notifications/tools/list_changed`, so the
// server declares no `listChanged` (DECISIONS 2026-12-23). What is shut is the call: only a sign-in the person allowed
// in the app is passed on; one that still waits is answered that it waits, and nothing reaches the app. A sign-in the
// device does not know gets nothing, and the caller is told to end it (`isUnknown`).
import { type CallToolResult, McpServer, type Tool, createMcpHandler } from "@modelcontextprotocol/server";
import { CALL_INPUT_MAX_BYTES, type LinkTool, TOOL_DESCRIPTION_MAX } from "@simeonts/quizzard-quiz-agent-link";
import { takesClips } from "./closed.ts";
import type { CallAnswer, Device, Offered } from "./device.ts";
import { log } from "./log.ts";
import { BAD_INPUT, INSTRUCTIONS, LIMITS, NOT_OPEN, SERVER_NAME, SERVER_TITLE, STATUS_DESCRIPTION, STATUS_TOOL, TIMEOUT, USER_TEXT_NOTE, closed, open, waiting } from "./words.ts";

/** The relay's version in the handshake. */
const SERVER_VERSION = "0.1.0";
/** The largest body of a request to /mcp: the largest call's input and its JSON-RPC envelope. */
export const MCP_BODY_MAX_BYTES = CALL_INPUT_MAX_BYTES + 4_096;

const STATUS: Tool = {
  name: STATUS_TOOL,
  title: "Is Quizmage open?",
  description: STATUS_DESCRIPTION,
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: { title: "Is Quizmage open?", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

/**
 * Tools that write over what was there: their names start so (`update_quiz`, `update_round`, `update_question`, and
 * `set_media`, which replaces, cuts or takes off a question's clip).
 */
const OVERWRITES = /^(?:update_|set_)/;
/** Of those, the ones that write the same values over when called again with the same input: a cut cuts again. */
const SAME_AGAIN = "update_";
/**
 * Tools that make the app fetch from outside it (Wikimedia): pictures and free clips by name, and the search. What
 * they bring into the quiz and into their answers was written by strangers.
 */
const REACHES_OUT: readonly string[] = ["find_free_media", "set_media", "create_quiz", "add_round", "add_questions", "update_question"];
/** Tools that only change what the app shows; calling one twice shows the same. */
const SHOWS = "open_";

/** A tool's description as an assistant reads it: with the note about people's text when its answer holds some, within the link's length. */
function describe(tool: LinkTool): string {
  if (!tool.hints.returnsUserText) return tool.description;
  const room = TOOL_DESCRIPTION_MAX - USER_TEXT_NOTE.length - 1;
  return `${tool.description.length > room ? tool.description.slice(0, room).trimEnd() : tool.description} ${USER_TEXT_NOTE}`;
}

/**
 * Writes one of the app's tools as MCP lists it, with every hint said, none left to a client's default (MCP's default
 * for a tool that changes things is "destructive"):
 * - `readOnlyHint`: the app's own word.
 * - `destructiveHint`: true for a tool that asks the person before it removes (`remove_item`) and for one that writes
 *   over what was there (`update_*`, `set_*`); false for one that only adds, moves or shows.
 * - `idempotentHint`: true where calling it again with the same input changes nothing more — reading, writing the
 *   same values over (`update_*`), showing (`open_*`); false for adding, moving, removing and `set_media` (a cut of
 *   seconds 2–5 cuts the new clip again).
 * - `openWorldHint`: true for the tools that make the app fetch from Wikimedia ({@link REACHES_OUT}); false for the
 *   rest, which reach the person's quizzes in the app and nothing else.
 * The app sends only three hints (agent-link `LinkToolHints`), so the rules by name are this file's; a tool named
 * otherwise gets the careful reading (not idempotent; destructive only when it asks).
 * @param tool - a tool as the app offered it in its `hello`
 */
export function listed(tool: LinkTool): Tool {
  const { readOnly, asksPerson } = tool.hints;
  const overwrites = !readOnly && OVERWRITES.test(tool.name);
  const sameAgain = readOnly || (overwrites && tool.name.startsWith(SAME_AGAIN)) || tool.name.startsWith(SHOWS);
  return {
    name: tool.name,
    title: tool.title,
    description: describe(tool),
    // Safe: agent-link read it as a JSON object with `type: "object"`, which is the SDK's type for an input schema.
    inputSchema: tool.inputSchema as Tool["inputSchema"],
    annotations: { title: tool.title, readOnlyHint: readOnly, destructiveHint: !readOnly && (asksPerson || overwrites), idempotentHint: sameAgain, openWorldHint: REACHES_OUT.includes(tool.name) },
  };
}

/** The app's tools out of the device's JSON text; none when it is not what the device wrote. */
function toolsOf(offered: Offered): readonly LinkTool[] {
  if (offered.tools === null) return [];
  // Safe: the text is what the device kept of a `hello` that agent-link's reader checked field by field.
  const tools = JSON.parse(offered.tools) as readonly LinkTool[];
  // The relay's own tool keeps its name: an app cannot put another in its place.
  return tools.filter((tool) => tool.name !== STATUS_TOOL);
}

function sentence(text: string, isError: boolean): CallToolResult {
  return { content: [{ type: "text", text }], isError };
}

/** The status tool's answer. */
function status(offered: Offered): CallToolResult {
  if (offered.state === "pending") return sentence(waiting(offered.isOpen), false);
  if (offered.limit !== undefined) return sentence(LIMITS[offered.limit], true);
  if (offered.isOpen) return sentence(open(toolsOf(offered).map((tool) => tool.name)), false);
  return sentence(offered.inbox === null ? NOT_OPEN : closed(offered.inbox, takesClips(offered.tools)), false);
}

/**
 * Writes what became of a call as an MCP tool result: the app's sentence as text, its data as `structuredContent` (and
 * as JSON text, for a client that reads only text), a refusal as `isError`.
 * @param answer - what the device answered
 */
export function resultOf(answer: Exclude<CallAnswer, { readonly kind: "unknown" }>): CallToolResult {
  if (answer.kind === "pending") return sentence(waiting(), true);
  if (answer.kind === "absent") return sentence(NOT_OPEN, true);
  if (answer.kind === "timeout") return sentence(TIMEOUT, true);
  if (answer.kind === "limit") return sentence(LIMITS[answer.why], true);
  if (answer.kind === "input") return sentence(BAD_INPUT, true);
  if (answer.data === null) return sentence(answer.text, !answer.ok);
  const data: unknown = JSON.parse(answer.data);
  const structuredContent = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : { result: data };
  return { content: [{ type: "text", text: answer.text }, { type: "text", text: answer.data }], structuredContent, isError: !answer.ok };
}

/** What a request found out about its token's sign-in. */
interface Seen {
  /** The device does not know the sign-in. */
  isUnknown: boolean;
}

/** Thrown inside a handler when the device does not know the token's sign-in; the request is then answered 401. */
const UNKNOWN_MESSAGE = "This connection was ended in Quizmage.";

/**
 * Makes the MCP server of one request for one device.
 * @param device - the device the token names
 * @param link - the id of the token's sign-in
 * @param seen - where a handler notes that the device does not know the sign-in
 */
function serverFor(device: DurableObjectStub<Device>, link: string, seen: Seen): McpServer {
  const mcpServer = new McpServer({ name: SERVER_NAME, title: SERVER_TITLE, version: SERVER_VERSION }, { capabilities: { tools: { listChanged: false } }, instructions: INSTRUCTIONS });
  const { server } = mcpServer;
  const look = async (): Promise<Offered> => {
    const offered = await device.offered(link, Date.now());
    if (offered.state !== "unknown") return offered;
    seen.isUnknown = true;
    throw new Error(UNKNOWN_MESSAGE);
  };
  server.setRequestHandler("tools/list", async () => {
    const offered = await look();
    // A limit is an error of the request, not a shorter list: a client must not take it for "the app closed".
    if (offered.limit !== undefined) throw new Error(LIMITS[offered.limit]);
    return { tools: [STATUS, ...toolsOf(offered).map(listed)] };
  });
  server.setRequestHandler("tools/call", async (request) => {
    const { name } = request.params;
    if (name === STATUS_TOOL) return status(await look());
    const answer = await device.call(link, name, JSON.stringify(request.params.arguments ?? {}), Date.now());
    if (answer.kind !== "unknown") return resultOf(answer);
    seen.isUnknown = true;
    throw new Error(UNKNOWN_MESSAGE);
  });
  return mcpServer;
}

/**
 * Answers an MCP request for a device.
 * @param request - a request to /mcp whose bearer token was accepted
 * @param device - the device the token names
 * @param link - the id of the token's sign-in
 * @returns the answer, and whether the device said it does not know the sign-in (the caller then ends the token)
 */
export async function serveMcp(request: Request, device: DurableObjectStub<Device>, link: string): Promise<{ readonly response: Response; readonly isUnknown: boolean }> {
  const seen: Seen = { isUnknown: false };
  const handler = createMcpHandler(() => serverFor(device, link, seen), {
    legacy: "stateless",
    // One JSON body per request of the 2026-07-28 revision: the relay sends no progress. (A 2025-era request is answered
    // by the SDK as a one-message event stream, which every such client reads.)
    responseMode: "json",
    maxRequestBodySize: MCP_BODY_MAX_BYTES,
    // Nothing of a request is logged: an error's message can quote the body (PLAN §0a fence 5).
    onerror: () => { log("mcp-error"); },
    logger: SILENT,
  });
  try {
    const answered = await handler.fetch(request);
    // Read to its end before it is passed on: a body that is still a stream would run the handlers after this returns,
    // and `seen` is read only when they are done. An answer is small: a tool list, or one result.
    const body = await answered.arrayBuffer();
    return { response: new Response(answered.status === 204 || answered.status === 304 ? null : body, answered), isUnknown: seen.isUnknown };
  } finally {
    await handler.close();
  }
}

const nothing = (): void => undefined;
/** The SDK's diagnostics go nowhere: they may hold what a client sent. */
const SILENT = { debug: nothing, info: nothing, warn: nothing, error: nothing };
