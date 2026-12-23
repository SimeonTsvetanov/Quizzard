// The link's readers (docs/agents/PLAN.md AG-05): what each direction accepts, and every way a frame is refused — an
// unknown `t`, an unknown key, a wrong type, a size over its limit, the other direction's frame, a foreign envelope.
import { describe, expect, it } from "vitest";
import { APP_FRAME_MAX_BYTES, ASSISTANT_NAME_MAX, type AppUp, CALL_INPUT_MAX_BYTES, HELLO_MAX_BYTES, JSON_DEPTH_MAX, LINKS_MAX, LINK_MARK, type LinkTool, PROTOCOL, RELAY_FRAME_MAX_BYTES, RESULT_TEXT_MAX, type RelayDown, SPOKEN_VERSIONS, TOOLS_MAX, TOOL_DESCRIPTION_MAX, TOOL_SCHEMA_MAX_BYTES, TOOL_TITLE_MAX, readAppUp, readFrame, readRelayDown, versionOf, wrapFrame } from "../src/index.ts";
import { encodedLength } from "./arbitraries.ts";

const KEY = "AAAAAAAAAAAAAAAAAAAAAA";
const SCHEMA = { type: "object", properties: { quizId: { type: "string", description: "The quiz's id." } }, required: ["quizId"], additionalProperties: false } as const;
const TOOL: LinkTool = {
  name: "get_quiz",
  title: "Read a quiz",
  description: "The outline of a quiz.",
  inputSchema: SCHEMA,
  hints: { readOnly: true, asksPerson: false, returnsUserText: true },
};
const HELLO: AppUp = { t: "hello", key: KEY, tools: [TOOL] };
const RESULT: AppUp = { t: "result", id: "c1", ok: true, text: "Done.", data: { id: "q1", rounds: [1, 2] } };
const LINK = "L".repeat(16);
const ASKING: RelayDown = { t: "asking", link: LINK, host: "claude.ai", name: "Claude", verified: true };
const ALLOWED = { link: LINK, host: "claude.ai", name: "Claude", verified: true, since: 1_800_000_000_000 };
const CALL: RelayDown = { t: "call", id: "c1", name: "get_quiz", input: { quizId: "q1" } };

describe("readAppUp", () => {
  it.each<AppUp>([HELLO, { t: "hello", key: KEY, tools: [] }, RESULT, { t: "result", id: "c1", ok: false, text: "" }, { t: "allow", link: LINK }, { t: "refuse", link: LINK }, { t: "drop", link: "l".repeat(43) }, { t: "bye" }])("accepts %j as a fresh, equal object", (message) => {
    const read = readAppUp(message);
    expect(read).toEqual(message);
    expect(read).not.toBe(message);
  });

  it("reads a message inside its envelope", () => {
    expect(readAppUp({ mark: LINK_MARK, v: PROTOCOL, ...RESULT })).toEqual(RESULT);
  });

  it.each([
    ["an unknown t", { t: "shout" }],
    ["no t", { key: KEY, tools: [] }],
    ["the relay's frame", CALL],
    ["an unknown key on hello", { ...HELLO, extra: 1 }],
    ["an unknown key on result", { ...RESULT, more: true }],
    ["an unknown key on bye", { t: "bye", why: "replaced" }],
    ["a key of 21 characters", { ...HELLO, key: KEY.slice(1) }],
    ["a key with a character outside base64url", { ...HELLO, key: `${KEY.slice(1)}+` }],
    ["tools that are not a list", { ...HELLO, tools: {} }],
    ["a result without ok", { t: "result", id: "c1", text: "x" }],
    ["a result whose ok is a word", { t: "result", id: "c1", ok: "yes", text: "x" }],
    ["a result whose id has a space", { ...RESULT, id: "c 1" }],
    ["a result whose id is empty", { ...RESULT, id: "" }],
    ["a result whose text is too long", { ...RESULT, text: "x".repeat(RESULT_TEXT_MAX + 1) }],
    ["a result whose data is not JSON", { ...RESULT, data: () => 1 }],
    ["a result whose data holds NaN", { ...RESULT, data: [Number.NaN] }],
    ["an allow without a link", { t: "allow" }],
    ["an allow whose link is no id", { t: "allow", link: "x" }],
    ["an allow whose link is longer than an id", { t: "allow", link: "L".repeat(44) }],
    ["a refuse with more", { t: "refuse", link: LINK, why: "phishing" }],
    ["a drop of a list", { t: "drop", link: [LINK] }],
    ["the relay's asking", ASKING],
    ["null", null],
    ["a list", [HELLO]],
    ["a text", "hello"],
  ])("refuses %s", (_what, raw) => {
    expect(readAppUp(raw)).toBeNull();
  });

  it("an optional field left out stays left out", () => {
    const read = readAppUp({ t: "result", id: "c1", ok: true, text: "x" });
    expect(read !== null && "data" in read).toBe(false);
  });

  it("never throws: a getter that throws is a bad message", () => {
    const trap = Object.defineProperty({ t: "result", id: "c1", ok: true }, "text", { enumerable: true, get: () => { throw new Error("no"); } });
    expect(readAppUp(trap)).toBeNull();
  });
});

describe("a tool in hello", () => {
  const withTool = (tool: unknown): unknown => ({ t: "hello", key: KEY, tools: [tool] });

  it.each([
    ["an unknown key", { ...TOOL, run: "now" }],
    ["a missing title", { name: TOOL.name, description: TOOL.description, inputSchema: TOOL.inputSchema, hints: TOOL.hints }],
    ["an empty title", { ...TOOL, title: "" }],
    ["a title too long", { ...TOOL, title: "x".repeat(TOOL_TITLE_MAX + 1) }],
    ["a description too long", { ...TOOL, description: "x".repeat(TOOL_DESCRIPTION_MAX + 1) }],
    ["a name in capitals", { ...TOOL, name: "GetQuiz" }],
    ["a name of 31 characters", { ...TOOL, name: "a".repeat(31) }],
    ["a name that starts with a digit", { ...TOOL, name: "1tool" }],
    ["a schema that is not an object schema", { ...TOOL, inputSchema: { type: "string" } }],
    ["a schema that is a list", { ...TOOL, inputSchema: [] }],
    ["a schema over its bytes", { ...TOOL, inputSchema: { type: "object", description: "x".repeat(TOOL_SCHEMA_MAX_BYTES) } }],
    ["a hint that is not a boolean", { ...TOOL, hints: { ...TOOL.hints, readOnly: 1 } }],
    ["a missing hint", { ...TOOL, hints: { readOnly: true, asksPerson: false } }],
    ["an unknown hint", { ...TOOL, hints: { ...TOOL.hints, destructive: true } }],
  ])("refuses %s", (_what, tool) => {
    expect(readAppUp(withTool(tool))).toBeNull();
  });

  it("refuses two tools of one name, and more tools than the limit", () => {
    expect(readAppUp({ t: "hello", key: KEY, tools: [TOOL, TOOL] })).toBeNull();
    const many = Array.from({ length: TOOLS_MAX + 1 }, (_, index) => ({ ...TOOL, name: `tool_${String(index)}` }));
    expect(readAppUp({ t: "hello", key: KEY, tools: many })).toBeNull();
    expect(readAppUp({ t: "hello", key: KEY, tools: many.slice(1) })).not.toBeNull();
  });

  it("a schema nested deeper than the limit is refused; `__proto__` as a key too", () => {
    let deep: unknown = "leaf";
    for (let level = 0; level < JSON_DEPTH_MAX + 1; level += 1) deep = { inner: deep };
    expect(readAppUp(withTool({ ...TOOL, inputSchema: { type: "object", deep } }))).toBeNull();
    const poisoned: unknown = JSON.parse('{"type":"object","__proto__":{"polluted":true}}');
    expect(readAppUp(withTool({ ...TOOL, inputSchema: poisoned }))).toBeNull();
  });
});

describe("readRelayDown", () => {
  it.each<RelayDown>([{ t: "welcome" }, { t: "linked", host: "claude.ai" }, { t: "linked", host: "localhost:3118" }, CALL, { t: "cancel", id: "c1" }, { t: "bye", why: "version" }, { t: "bye", why: "replaced" }, { t: "bye", why: "disconnected" }, { t: "bye", why: "budget" }, { t: "bye", why: "silent" }, ASKING, { ...ASKING, name: "", verified: false }, { t: "links", links: [] }, { t: "links", links: [ALLOWED, { ...ALLOWED, link: "M".repeat(16), name: "Асистент 😀" }] }])(
    "accepts %j",
    (message) => {
      expect(readRelayDown(message)).toEqual(message);
    },
  );

  it.each([
    ["the app's frame", HELLO],
    ["a bye for another reason", { t: "bye", why: "tired" }],
    ["a bye without a reason", { t: "bye" }],
    ["a call whose input is a list", { ...CALL, input: [] }],
    ["a call whose input is over its bytes", { ...CALL, input: { text: "x".repeat(CALL_INPUT_MAX_BYTES) } }],
    ["a call with an unknown key", { ...CALL, priority: 1 }],
    ["a call for a name no tool can have", { ...CALL, name: "Get Quiz" }],
    ["a linked with a host in capitals", { t: "linked", host: "Claude.AI" }],
    ["a linked with a path", { t: "linked", host: "claude.ai/x" }],
    ["a welcome with more", { t: "welcome", calls: 3 }],
    ["an asking whose link is too short to be random", { ...ASKING, link: "short" }],
    ["an asking whose link has another alphabet", { ...ASKING, link: `${"L".repeat(15)}!` }],
    ["an asking without the checked flag", { t: "asking", link: LINK, host: "claude.ai", name: "Claude" }],
    ["an asking with a name longer than a line", { ...ASKING, name: "N".repeat(ASSISTANT_NAME_MAX + 1) }],
    ["an asking whose name turns the text around (U+202E)", { ...ASKING, name: "ia.edualc\u202E Claude" }],
    ["an asking whose name hides a character (U+200B)", { ...ASKING, name: "Clau\u200Bde" }],
    ["an asking whose name has a control character", { ...ASKING, name: "Claude\u0007" }],
    ["an asking whose name has a line break", { ...ASKING, name: "Claude\nclaude.ai" }],
    ["an asking with a host in capitals", { ...ASKING, host: "Claude.AI" }],
    ["an asking with an unknown key", { ...ASKING, grant: "g" }],
    ["links that are no list", { t: "links", links: { [LINK]: ALLOWED } }],
    ["more links than a device keeps", { t: "links", links: Array.from({ length: LINKS_MAX + 1 }, (_one, index) => ({ ...ALLOWED, link: `${"L".repeat(15)}${String(index)}` })) }],
    ["two links of one id", { t: "links", links: [ALLOWED, ALLOWED] }],
    ["a link without its moment", { t: "links", links: [{ link: LINK, host: "claude.ai", name: "Claude", verified: true }] }],
    ["a link whose moment is no whole number", { t: "links", links: [{ ...ALLOWED, since: 1.5 }] }],
    ["a link with a state the app is not told", { t: "links", links: [{ ...ALLOWED, state: "pending" }] }],
    ["the app's allow", { t: "allow", link: LINK }],
  ])("refuses %s", (_what, raw) => {
    expect(readRelayDown(raw)).toBeNull();
  });
});

describe("readFrame", () => {
  it("reads back what wrapFrame wrote, in both directions", () => {
    expect(readFrame(wrapFrame(HELLO), "appUp", APP_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL, message: HELLO });
    expect(readFrame(wrapFrame(CALL), "relayDown", RELAY_FRAME_MAX_BYTES)).toEqual({ v: PROTOCOL, message: CALL });
  });

  it("a direction reads only its own union", () => {
    expect(readFrame(wrapFrame(HELLO), "relayDown", RELAY_FRAME_MAX_BYTES)).toBeNull();
    expect(readFrame(wrapFrame(CALL), "appUp", APP_FRAME_MAX_BYTES)).toBeNull();
  });

  it.each([
    ["not JSON", "{"],
    ["a JSON text that is no object", "[]"],
    ["no mark", JSON.stringify({ v: PROTOCOL, t: "bye" })],
    ["another protocol's mark", JSON.stringify({ mark: "quizzard-online", v: PROTOCOL, t: "bye" })],
    ["no version", JSON.stringify({ mark: LINK_MARK, t: "bye" })],
    ["a version as a text", JSON.stringify({ mark: LINK_MARK, v: "1", t: "bye" })],
    ["a version it does not speak", wrapFrame({ t: "bye" }, PROTOCOL + 1)],
    ["version 0 (nothing was before the first)", wrapFrame({ t: "bye" }, 0)],
    ["an unknown key beside the envelope", JSON.stringify({ mark: LINK_MARK, v: PROTOCOL, t: "bye", id: 1 })],
  ])("refuses %s", (_what, text) => {
    expect(readFrame(text, "appUp", APP_FRAME_MAX_BYTES)).toBeNull();
  });

  it("measures the size before it parses, in UTF-8 bytes", () => {
    const frame = wrapFrame({ t: "result", id: "c1", ok: true, text: "ю".repeat(100) });
    const bytes = encodedLength(frame);
    expect(readFrame(frame, "appUp", bytes)).not.toBeNull();
    expect(readFrame(frame, "appUp", bytes - 1)).toBeNull();
  });

  it("the speaking versions are this one alone", () => {
    expect(SPOKEN_VERSIONS).toEqual([PROTOCOL]);
  });
});

describe("versionOf", () => {
  it("reads the version of any frame of ours, whatever it says", () => {
    expect(versionOf(wrapFrame({ t: "bye" }, 7), HELLO_MAX_BYTES)).toBe(7);
    expect(versionOf(JSON.stringify({ mark: LINK_MARK, v: 2, t: "something-new", more: [1] }), HELLO_MAX_BYTES)).toBe(2);
  });

  it.each([
    ["not JSON", "nope"],
    ["no mark", JSON.stringify({ v: 2 })],
    ["a version that is no whole number", JSON.stringify({ mark: LINK_MARK, v: 1.5 })],
    ["a negative version", JSON.stringify({ mark: LINK_MARK, v: -1 })],
    ["a frame over the size", wrapFrame({ t: "result", id: "c", ok: true, text: "x".repeat(HELLO_MAX_BYTES) })],
  ])("is null for %s", (_what, text) => {
    expect(versionOf(text, HELLO_MAX_BYTES)).toBeNull();
  });
});
