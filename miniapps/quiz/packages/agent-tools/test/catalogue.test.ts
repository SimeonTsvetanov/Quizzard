import { describe, expect, it } from "vitest";
import { fakeWorkspace } from "../src/fake.ts";
import { DESCRIPTION_MAX, NAME_MAX, PARAMETER_DESCRIPTION_MAX, RESULT_MAX, TOOLS, findTool, runTool } from "../src/index.ts";
import { capped, fitting, fittingLines, shown } from "../src/result.ts";
import { call, dataOf, exampleWorkspace, refusalOf, textIn } from "./helpers.ts";

const NAMES = ["get_guide", "list_quizzes", "get_quiz", "get_round", "check_quiz", "find_free_media", "create_quiz", "add_round", "add_questions", "update_question", "set_media", "update_round", "update_quiz", "move_item", "remove_item", "open_in_app"];

describe("the catalogue", () => {
  it("holds the tools of SPEC §4c, each once", () => {
    expect(TOOLS.map((tool) => tool.name)).toEqual(NAMES);
    expect(findTool("get_quiz")?.name).toBe("get_quiz");
    expect(findTool("nothing")).toBeUndefined();
  });

  it.each(TOOLS)("$name stays inside the budgets and has a title and hints", (tool) => {
    expect(tool.name).toMatch(/^[a-z]+(?:_[a-z]+)*$/);
    expect(tool.name.length).toBeLessThanOrEqual(NAME_MAX);
    expect(tool.title.trim()).not.toBe("");
    expect(tool.title.length).toBeLessThanOrEqual(60);
    expect(tool.description.length).toBeGreaterThan(40);
    expect(tool.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    for (const hint of [tool.hints.readOnly, tool.hints.asksPerson, tool.hints.returnsUserText]) expect(typeof hint).toBe("boolean");
  });

  it.each(TOOLS)("$name has a JSON Schema whose every property is described", (tool) => {
    const schema = tool.inputSchema;
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    // Plain data: it survives being sent as JSON unchanged.
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
    for (const name of schema.required) expect(Object.keys(schema.properties)).toContain(name);
    for (const [name, property] of Object.entries(schema.properties)) {
      expect(name).toMatch(/^[a-zA-Z]+$/);
      expect(property.description.trim()).not.toBe("");
      expect(property.description.length).toBeLessThanOrEqual(PARAMETER_DESCRIPTION_MAX);
      expect("type" in property || "anyOf" in property).toBe(true);
    }
  });

  it("marks what each tool does: reading, user text, asking the person", () => {
    const names = (pick: (tool: (typeof TOOLS)[number]) => boolean): string[] => TOOLS.filter(pick).map((tool) => tool.name);
    expect(names((tool) => tool.hints.readOnly)).toEqual(["get_guide", "list_quizzes", "get_quiz", "get_round", "check_quiz", "find_free_media"]);
    expect(names((tool) => tool.hints.returnsUserText)).toEqual(["list_quizzes", "get_quiz", "get_round", "check_quiz", "find_free_media", "set_media"]);
    expect(names((tool) => tool.hints.asksPerson)).toEqual(["remove_item"]);
  });

  it("keeps a person's text out of what is not marked as holding it", async () => {
    const mark = "ZZMARKZZ";
    const workspace = fakeWorkspace();
    const made = await call(workspace, "create_quiz", { quiz: { name: mark, rounds: [{ name: mark, rules: mark, questions: [{ q: mark, a: mark, explanation: mark, note: mark }] }] } });
    const quizId = textIn(dataOf(made), "quizId");
    const round = workspace.quiz(quizId).rounds[0];
    const inputs: Readonly<Record<string, unknown>> = {
      get_guide: {}, check_quiz: { quizId }, update_quiz: { quizId, teams: 5 }, update_round: { quizId, roundId: round?.id, seconds: 40 },
      update_question: { quizId, questionId: round?.questions[0]?.id, seconds: 50 }, move_item: { quizId, id: round?.id, position: 1 }, open_in_app: { quizId },
    };
    expect(JSON.stringify(made)).not.toContain(mark);
    for (const [name, input] of Object.entries(inputs)) {
      const result = await call(workspace, name, input);
      expect(result.ok, name).toBe(true);
      expect(JSON.stringify(result), name).not.toContain(mark);
    }
    for (const tool of TOOLS) expect(`${tool.description}${JSON.stringify(tool.inputSchema)}`).not.toContain(mark);
  });
});

describe("every tool checks its input itself", () => {
  it.each(TOOLS)("$name refuses an input that is not an object, and unknown fields", async (tool) => {
    const workspace = fakeWorkspace();
    for (const input of ["text", 5, ["a"], true]) expect(refusalOf(await tool.run(input, workspace))).toContain("The input must be one JSON object");
    const text = refusalOf(await tool.run({ somethingElse: 1 }, workspace));
    expect(text).toContain("Unknown field \"somethingElse\"");
    expect(text).toContain(tool.inputSchema.required.length > 0 || Object.keys(tool.inputSchema.properties).length > 0 ? "This tool takes: " : "This tool takes no fields.");
    expect(workspace.writes).toBe(0);
  });

  it.each(TOOLS.filter((tool) => tool.inputSchema.required.length > 0))("$name names every required field that is missing", async (tool) => {
    const workspace = fakeWorkspace();
    for (const input of [undefined, null, {}]) {
      const text = refusalOf(await tool.run(input, workspace));
      for (const name of tool.inputSchema.required) expect(text).toContain(`"${name}" is required.`);
    }
  });

  it.each(TOOLS.filter((tool) => "quizId" in tool.inputSchema.properties))("$name refuses an id that is not a short text and a quiz that is not there", async (tool) => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const fill: Readonly<Record<string, unknown>> = { quizId, roundId: round("standard").id, questionId: round("standard").questions[0]?.id, id: round("standard").id, what: "question", round: {}, questions: [{}], position: 1, seconds: 40, teams: 3 };
    const input = Object.fromEntries([...tool.inputSchema.required, ...(tool.name.startsWith("update") ? ["seconds", "teams"] : []), ...(tool.name === "move_item" ? ["position"] : []), ...(tool.name === "remove_item" ? ["id"] : [])].filter((name) => name in tool.inputSchema.properties).map((name) => [name, fill[name]]));
    for (const bad of [5, "", "   ", "x".repeat(101), { id: 1 }]) expect(refusalOf(await tool.run({ ...input, quizId: bad }, workspace)), JSON.stringify(bad)).toContain("\"quizId\" must be an id");
    expect(refusalOf(await tool.run({ ...input, quizId: "nope" }, workspace))).toBe("There is no quiz with id \"nope\". Call list_quizzes for the ids of the person's quizzes.");
    expect(workspace.writes).toBe(0);
  });
});

describe("runTool", () => {
  it("answers an unknown name with the names there are", async () => {
    const text = refusalOf(await runTool("delete_everything", {}, fakeWorkspace()));
    expect(text).toContain("There is no tool \"delete_everything\"");
    for (const name of NAMES) expect(text).toContain(name);
  });

  it("turns a failure of the workspace into a refusal without the error's text", async () => {
    const workspace = { ...fakeWorkspace(), list: () => Promise.reject(new Error("SECRET path /home/x")) };
    const text = refusalOf(await runTool("list_quizzes", {}, workspace));
    expect(text).toContain("list_quizzes failed inside the app");
    expect(text).not.toContain("SECRET");
  });
});

describe("answers stay small", () => {
  it("cuts an answer that is too large and says so", () => {
    const big = capped({ ok: true, text: "x".repeat(RESULT_MAX), data: { list: ["y".repeat(100)] } });
    expect(big.ok && big.data).toBeUndefined();
    expect(big.text).toContain("The answer was too large and was cut");
    expect(big.text.length).toBeLessThan(RESULT_MAX);
    expect(capped({ ok: false, text: "z".repeat(RESULT_MAX + 1) }).ok).toBe(false);
    const small = { ok: true as const, text: "fine", data: { a: 1 } };
    expect(capped(small)).toBe(small);
  });

  it("keeps the first items and lines that fit, at least one", () => {
    expect(fitting(["aaaa", "bbbb", "cccc"], 14)).toEqual(["aaaa", "bbbb"]);
    expect(fitting(["a".repeat(50)], 10)).toHaveLength(1);
    expect(fitting([], 10)).toEqual([]);
    expect(fittingLines(["- one", "- two", "- three"], 12)).toBe("- one\n- two\n- … and 1 more.");
    expect(fittingLines(["- one"], 100)).toBe("- one");
  });

  it("shows a sent value in quotes, cut short, whatever it is", () => {
    expect(shown("abc")).toBe("\"abc\"");
    expect(shown(undefined)).toBe("\"nothing\"");
    expect(shown({ a: 1 })).toBe("\"{\\\"a\\\":1}\"");
    expect(shown("x".repeat(200)).length).toBeLessThan(70);
  });
});
