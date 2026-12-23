// The relay's MCP endpoint (docs/agents/SPEC.md §4a door B): `tools/list` answers with the connected app's own tools,
// `tools/call` passes a call to the app and gives its answer back. Served by the MCP SDK's `createMcpHandler`
// (@modelcontextprotocol/server: the 2026-07-28 revision, and 2025-era clients statelessly, on one route) around a
// server built per request with its two handlers set on the SDK's low-level server (`McpServer.server`, the SDK's own
// door for this) — the tool list is one device's, read at that moment, and a call's input is checked by the app, which
// answers in its own sentences, not by a copy of the schemas here. The bearer token was
// checked before this file runs (oauth.ts); what it names is the device.
import { type CallToolResult, McpServer, type Tool, createMcpHandler } from "@modelcontextprotocol/server";
import { CALL_INPUT_MAX_BYTES, type LinkTool } from "@simeonts/quizzard-quiz-agent-link";
import type { CallAnswer, Device, Offered } from "./device.ts";
import { log } from "./log.ts";
import { BAD_INPUT, INSTRUCTIONS, LIMITS, NOT_OPEN, SERVER_NAME, SERVER_TITLE, STATUS_DESCRIPTION, STATUS_TOOL, TIMEOUT, open } from "./words.ts";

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
 * Writes one of the app's tools as MCP lists it. `destructiveHint` is true only for a tool that changes things and asks
 * the person first (the catalogue's `remove_item`); `openWorldHint` is false: a tool reaches the person's quizzes only.
 * @param tool - a tool as the app offered it in its `hello`
 */
export function listed(tool: LinkTool): Tool {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    // Safe: agent-link read it as a JSON object with `type: "object"`, which is the SDK's type for an input schema.
    inputSchema: tool.inputSchema as Tool["inputSchema"],
    annotations: { title: tool.title, readOnlyHint: tool.hints.readOnly, destructiveHint: !tool.hints.readOnly && tool.hints.asksPerson, openWorldHint: false },
  };
}

/** The app's tools out of the device's JSON text; none when it is not what the device wrote. */
function toolsOf(offered: Offered): readonly LinkTool[] {
  if (offered.tools === null) return [];
  // Safe: the text is what the device kept of a `hello` that agent-link's reader checked field by field.
  return JSON.parse(offered.tools) as readonly LinkTool[];
}

function sentence(text: string, isError: boolean): CallToolResult {
  return { content: [{ type: "text", text }], isError };
}

/** The status tool's answer. */
function status(offered: Offered): CallToolResult {
  if (offered.limit !== undefined) return sentence(LIMITS[offered.limit], true);
  return offered.isOpen ? sentence(open(toolsOf(offered).length), false) : sentence(NOT_OPEN, false);
}

/**
 * Writes what became of a call as an MCP tool result: the app's sentence as text, its data as `structuredContent` (and
 * as JSON text, for a client that reads only text), a refusal as `isError`.
 * @param answer - what the device answered
 */
export function resultOf(answer: CallAnswer): CallToolResult {
  if (answer.kind === "absent") return sentence(NOT_OPEN, true);
  if (answer.kind === "timeout") return sentence(TIMEOUT, true);
  if (answer.kind === "limit") return sentence(LIMITS[answer.why], true);
  if (answer.kind === "input") return sentence(BAD_INPUT, true);
  if (answer.data === null) return sentence(answer.text, !answer.ok);
  const data: unknown = JSON.parse(answer.data);
  const structuredContent = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : { result: data };
  return { content: [{ type: "text", text: answer.text }, { type: "text", text: answer.data }], structuredContent, isError: !answer.ok };
}

/**
 * Makes the MCP server of one request for one device.
 * @param device - the device the token names
 */
function serverFor(device: DurableObjectStub<Device>): McpServer {
  const mcpServer = new McpServer({ name: SERVER_NAME, title: SERVER_TITLE, version: SERVER_VERSION }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
  const { server } = mcpServer;
  server.setRequestHandler("tools/list", async () => {
    const offered = await device.offered(Date.now());
    // A limit is an error of the request, not a shorter list: a client must not take it for "the app closed".
    if (offered.limit !== undefined) throw new Error(LIMITS[offered.limit]);
    return { tools: [STATUS, ...toolsOf(offered).map(listed)] };
  });
  server.setRequestHandler("tools/call", async (request) => {
    const { name } = request.params;
    if (name === STATUS_TOOL) return status(await device.offered(Date.now()));
    return resultOf(await device.call(name, JSON.stringify(request.params.arguments ?? {}), Date.now()));
  });
  return mcpServer;
}

/**
 * Answers an MCP request for a device.
 * @param request - a request to /mcp whose bearer token was accepted
 * @param device - the device the token names
 */
export async function serveMcp(request: Request, device: DurableObjectStub<Device>): Promise<Response> {
  const handler = createMcpHandler(() => serverFor(device), {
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
    return await handler.fetch(request);
  } finally {
    await handler.close();
  }
}

const nothing = (): void => undefined;
/** The SDK's diagnostics go nowhere: they may hold what a client sent. */
const SILENT = { debug: nothing, info: nothing, warn: nothing, error: nothing };
