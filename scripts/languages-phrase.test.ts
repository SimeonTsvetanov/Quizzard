// The language lists in the texts (code review 2026-12-09): the FAQ answers and the tool pages' "Languages" row name
// the languages on show from app.languages + betaLanguages, filled by the generator and the build — taking "de" out
// of betaLanguages takes "beta" out of every page, FAQ and JSON-LD, and a fourth language joins them as data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { app as config, textsOf, type AppConfig, type AppLang, type AppText } from "../app.config.ts";
import { LANGUAGES_TOKEN, LANGUAGES_TOKEN_START, fillLanguages, languagesPhrase, withLanguagesFilled } from "./languages-phrase.ts";
import { llmsFullTxt } from "./llms.ts";
import { fillPageTemplate } from "./page-fill.ts";
import { structuredData } from "./seo.ts";
import { chunkLanguages, languagePackModule, longTextsModule, shellConfigModule } from "./shell-config.ts";
import { toolPageHtml, type ToolPagePicture } from "./tool-page-html.ts";
import { ToolPageError, checkToolPages, parseToolPage, type ToolPage } from "./tool-pages.ts";

const app: AppConfig = config;
/** The beta mark as the lists write it, in any of the app's languages. */
const MARK = /\((beta|Beta|бета)\)/;
/** "Play online" is in beta whatever the languages are: its buttons' own names are no mark of a language. */
const ONLINE_NAMES = /(Play online|Join a game|Играй онлайн|Влез в игра|Online spielen|Spiel beitreten) \(Beta\)/g;
const withoutOnline = (text: string): string => text.replace(ONLINE_NAMES, "");
const UNFILLED = /\{[Ll]anguages\}/;

const PICTURE: ToolPagePicture = { light: "/quiz-maker/stage-light.webp", dark: "/quiz-maker/stage-dark.webp", width: 1280, height: 800 };
const SHELL = fillPageTemplate(readFileSync(join(import.meta.dirname, "page-assets/page.html"), "utf8"), app, "2026");
const source = (slug: string, lang: AppLang): string => readFileSync(join(import.meta.dirname, `../content/pages/${slug}.${lang}.md`), "utf8");
/** Every real content file, parsed. */
const realPages = (cfg: AppConfig): ToolPage[] => cfg.toolPages.flatMap(({ slug }) => cfg.languages.map((lang) => parseToolPage(`${slug}.${lang}.md`, source(slug, lang), cfg)));

const SHELL_CONFIG = "shell config";
/** The outputs that name no languages with the real texts: the first-load texts (tagline, title tail) alone. */
const isFirstLoadOnly = (name: string): boolean => name === SHELL_CONFIG || name.endsWith(" chunk");

/** Everything the generator and the build write from the config's texts and the tool pages, by name. */
function outputs(raw: AppConfig): Map<string, string> {
  const cfg = withLanguagesFilled(raw);
  const written = new Map<string, string>();
  for (const lang of cfg.languages) {
    written.set(`FAQ ${lang}`, JSON.stringify(textsOf(cfg, lang).faq));
    written.set(`JSON-LD ${lang}`, JSON.stringify(structuredData(cfg, lang)));
  }
  // The FAQ travels in each language's long texts (DECISIONS 2026-12-14); the shell config and each language's chunk carry
  // the first-load texts (tagline, title tail), which may name the languages too.
  for (const lang of cfg.languages) written.set(`${lang} long texts`, longTextsModule(cfg, lang));
  written.set(SHELL_CONFIG, shellConfigModule(cfg));
  for (const lang of chunkLanguages(cfg)) written.set(`${lang} chunk`, languagePackModule(cfg, lang));
  written.set("llms-full.txt", llmsFullTxt(cfg));
  for (const page of realPages(cfg)) {
    const html = toolPageHtml(SHELL, cfg, page, PICTURE);
    // The facts table (its JSON-LD holds no language list; the language links at the page's foot carry their own
    // mark, languageChoiceName, tested in tool-pages.test.ts).
    written.set(`${page.slug}.${page.lang} facts`, /<table class="page-facts"[^>]*>[\s\S]*?<\/table>/.exec(html)?.[0] ?? "");
  }
  return written;
}

describe("the languages on show as words of one language", () => {
  it("names each language in the language of the text, the beta one marked by that language's word", () => {
    expect(languagesPhrase(app, "en")).toBe("English, Bulgarian and German (beta)");
    expect(languagesPhrase(app, "bg")).toBe("английски, български и немски (бета)");
    expect(languagesPhrase(app, "de")).toBe("Englisch, Bulgarisch und Deutsch (Beta)");
  });

  it("follows the config: no mark without betaLanguages, the order and number of app.languages", () => {
    expect(languagesPhrase({ ...app, betaLanguages: [] }, "en")).toBe("English, Bulgarian and German");
    expect(languagesPhrase({ ...app, languages: ["en", "bg"] }, "de")).toBe("Englisch und Bulgarisch");
    // A fourth language is a data change (its code is not in APP_LANGUAGES yet, hence the cast): it joins the list.
    const four = { ...app, languages: ["en", "bg", "de", "hi"], betaLanguages: ["de", "hi"] } as unknown as AppConfig;
    expect(languagesPhrase(four, "en")).toBe("English, Bulgarian, German (beta) and Hindi (beta)");
  });

  it("fills the token mid-sentence and, capitalised, at the start of a cell", () => {
    expect(fillLanguages(`Да. Приложението е на ${LANGUAGES_TOKEN}.`, app, "bg")).toBe("Да. Приложението е на английски, български и немски (бета).");
    expect(fillLanguages(LANGUAGES_TOKEN_START, app, "bg")).toBe("Английски, български и немски (бета)");
    expect(fillLanguages("No list here.", app, "en")).toBe("No list here.");
  });
});

describe("every page, FAQ and JSON-LD follows betaLanguages", () => {
  it("the real texts name the languages by the token, in all three FAQs and all twelve tool pages", () => {
    for (const lang of app.languages) expect(textsOf(app, lang).faq.some((f) => f.a.includes(LANGUAGES_TOKEN)), lang).toBe(true);
    const facts = realPages(app).map((page) => page.facts.items.some((f) => f.value === LANGUAGES_TOKEN_START));
    expect(facts).toEqual(facts.map(() => true));
    expect(facts).toHaveLength(12);
  });

  it('with betaLanguages ["de"] every one of them says beta, and leaves no token behind', () => {
    for (const [name, text] of outputs({ ...app, betaLanguages: ["de"] })) {
      if (!isFirstLoadOnly(name)) expect(withoutOnline(text), name).toMatch(MARK);
      expect(text, name).not.toMatch(UNFILLED);
    }
  });

  it("with betaLanguages [] none of them does", () => {
    for (const [name, text] of outputs({ ...app, betaLanguages: [] })) {
      expect(withoutOnline(text), name).not.toMatch(MARK);
      expect(text, name).not.toMatch(UNFILLED);
    }
  });
});

describe("the first-load texts", () => {
  it("a tagline or title tail that names the languages is filled in the shell config and in each language's chunk", () => {
    const named = (text: AppText): AppText => ({ ...text, tagline: `${text.tagline} ${LANGUAGES_TOKEN_START}`, titleTail: `${LANGUAGES_TOKEN} · ${text.titleTail}` });
    const l10n = Object.fromEntries(Object.entries(app.l10n ?? {}).map(([lang, text]) => [lang, named(text)]));
    const written = outputs({ ...app, ...named(app), l10n });
    for (const lang of app.languages) {
      const name = lang === "en" ? SHELL_CONFIG : `${lang} chunk`;
      expect(written.get(name), name).toContain(languagesPhrase(app, lang));
    }
    for (const [name, text] of written) expect(text, name).not.toMatch(UNFILLED);
  });
});

describe("the tool pages as a set", () => {
  it("refuses a version that writes the language list by hand while the others use the token", () => {
    const pages = realPages(app).filter((page) => page.slug === "quiz-maker");
    const byHand = pages.map((page) => (page.lang !== "de" ? page : { ...page, facts: { ...page.facts, items: page.facts.items.map((f) => (f.value === LANGUAGES_TOKEN_START ? { ...f, value: "Englisch, Bulgarisch und Deutsch (Beta)" } : f)) } }));
    expect(() => { checkToolPages(pages, app); }).not.toThrow();
    expect(() => { checkToolPages(byHand, app); }).toThrow(ToolPageError);
    expect(() => { checkToolPages(byHand, app); }).toThrow(/quiz-maker\.de\.md: names the languages by \{languages\} or \{Languages\} 0 times, quiz-maker\.en\.md 1/);
  });
});
