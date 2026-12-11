import { describe, expect, it } from "vitest";
import { rulesLength } from "../src/views/rules.ts";

// C-04 (audit 2026-12-11): 600 characters of rules were cut after six lines. The text is read whole: a longer one is set
// a step smaller (`data-length`, styles/views.css) and scrolls where even that does not fit.
describe("rulesLength", () => {
  it("up to 200 characters keep the rules' size", () => {
    expect(rulesLength("No phones.")).toBe("s");
    expect(rulesLength("x".repeat(200))).toBe("s");
  });

  it("more than 200 are a step smaller, more than 400 another", () => {
    expect(rulesLength("x".repeat(201))).toBe("m");
    expect(rulesLength("x".repeat(400))).toBe("m");
    expect(rulesLength("x".repeat(401))).toBe("l");
    expect(rulesLength("x".repeat(600))).toBe("l");
  });
});
