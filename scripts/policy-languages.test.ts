// app.config `policyLanguages` drives every line that says the policy pages are in English (G-03): generate refuses a
// list that would make one of them lie.
import { describe, expect, it } from "vitest";
import { app } from "../app.config.ts";
import { checkPolicyLanguages } from "./policy-languages.ts";
import { POLICY_PAGES } from "./seo.ts";

const ENGLISH_FILES = new Set(POLICY_PAGES.map((slug) => `content/legal/${slug}.md`));
const englishOnly = (file: string): boolean => ENGLISH_FILES.has(file);
const languages = ["en", "bg", "de"] as const;

describe("checkPolicyLanguages", () => {
  it("passes the app's own list: English, whose five pages are written", () => {
    expect(() => { checkPolicyLanguages(app, englishOnly); }).not.toThrow();
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: ["en"] }, englishOnly); }).not.toThrow();
  });

  it("refuses an empty list, a list that does not start with English, and a language twice", () => {
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: [] }, englishOnly); }).toThrow(/^POLICY_LANGUAGES: .* is empty/);
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: ["bg", "en"] }, () => true); }).toThrow(/starts with "bg"/);
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: ["en", "en"] }, englishOnly); }).toThrow(/twice/);
  });

  it("refuses a language that is not on show", () => {
    expect(() => { checkPolicyLanguages({ languages: ["en", "bg"], policyLanguages: ["en", "de"] }, () => true); }).toThrow(/lists de, which app.config.languages does not show/);
  });

  it("refuses a language before its policy pages are written, naming each missing file", () => {
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: ["en", "bg"] }, englishOnly); }).toThrow(
      "content/legal/terms.bg.md, content/legal/privacy.bg.md, content/legal/ai-notice.bg.md, content/legal/legal-notice.bg.md, content/legal/support.bg.md missing",
    );
    const bgWritten = (file: string): boolean => englishOnly(file) || /^content\/legal\/[a-z-]+\.bg\.md$/.test(file);
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: ["en", "bg"] }, bgWritten); }).not.toThrow();
    expect(() => { checkPolicyLanguages({ languages, policyLanguages: ["en"] }, () => false); }).toThrow(/content\/legal\/terms\.md/);
  });
});
