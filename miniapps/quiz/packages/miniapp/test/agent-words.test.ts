// The words of "Connect an assistant" (i18n/agent.ts): every language has every word, and every tool of the
// catalogue has its line for the list of what the assistant did.
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../src/contract.ts";
import { AGENT_WORDS, withName } from "../src/i18n/agent.ts";

describe("the words of Connect an assistant", () => {
  it("has the same words in every language, none empty", () => {
    const keys = Object.keys(AGENT_WORDS.en).sort();
    for (const lang of LANGUAGES) {
      expect(Object.keys(AGENT_WORDS[lang]).sort(), lang).toEqual(keys);
      for (const [key, text] of Object.entries(AGENT_WORDS[lang])) if (typeof text === "string") expect(text.trim(), `${lang}.${key}`).not.toBe("");
    }
  });

  it("names every tool of the catalogue in every language", () => {
    const names = TOOLS.map((tool) => tool.name).sort();
    for (const lang of LANGUAGES) {
      expect(Object.keys(AGENT_WORDS[lang].tools).sort(), lang).toEqual(names);
      for (const text of Object.values(AGENT_WORDS[lang].tools)) expect(text.trim()).not.toBe("");
    }
  });

  it("names every tool a second way for a call that was not done: what was asked, never what happened", () => {
    const names = TOOLS.map((tool) => tool.name).sort();
    for (const lang of LANGUAGES) {
      const { tools, toolsAsked, toolOther, toolOtherAsked } = AGENT_WORDS[lang];
      expect(Object.keys(toolsAsked).sort(), lang).toEqual(names);
      for (const text of Object.values(toolsAsked)) expect(text.trim()).not.toBe("");
      expect(toolOtherAsked, lang).not.toBe(toolOther);
      // The tools that change something say so differently when nothing was changed.
      for (const tool of TOOLS.filter((one) => !one.hints.readOnly)) expect(toolsAsked[tool.name], `${lang}.${tool.name}`).not.toBe(tools[tool.name]);
    }
    expect([AGENT_WORDS.en.tools["remove_item"], AGENT_WORDS.en.toolsAsked["remove_item"]]).toEqual(["Removed something", "Remove an item"]);
  });

  it("asks with the name of what would be deleted, whatever the name holds", () => {
    for (const lang of LANGUAGES) {
      for (const key of ["askRound", "askQuiz"] as const) expect(AGENT_WORDS[lang][key], `${lang}.${key}`).toContain("{{name}}");
      expect(AGENT_WORDS[lang].askTiebreak).not.toContain("{{");
    }
    expect(withName(AGENT_WORDS.en.askRound, "$& and $1")).toBe("The assistant wants to delete the round “$& and $1”");
  });
});
