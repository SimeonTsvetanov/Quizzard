// The static pages' words (scripts/static-page-texts.ts) are copies of the app's dictionaries where the app shows the
// same label: a change of one fails here until the other follows.
import { describe, expect, it } from "vitest";
import { STATIC_PAGE_TEXTS } from "../../scripts/static-page-texts.ts";
import { bg, bgPage } from "../src/i18n/bg.ts";
import { de, dePage } from "../src/i18n/de.ts";
import { en, enPage } from "../src/i18n/en.ts";

describe("the static pages' words", () => {
  it.each([["en", en, enPage], ["bg", bg, bgPage], ["de", de, dePage]] as const)("in %s equal the app's labels", (lang, dictionary, page) => {
    const texts = STATIC_PAGE_TEXTS[lang];
    const { menu } = dictionary.shell;
    expect([texts.policies, texts.language, texts.terms, texts.privacy, texts.aiNotice, texts.legalNotice, texts.contact, texts.supportMe, texts.policyNote])
      .toEqual([dictionary.shell.policies, dictionary.shell.language.label, menu.terms, menu.privacy, menu.aiNotice, menu.legalNotice, menu.contact, menu.supportMe, dictionary.shell.policyNote]);
    expect(texts.ogImageAlt).toBe(page.shell.ogImageAlt.replaceAll("{{", "{").replaceAll("}}", "}"));
  });
});
