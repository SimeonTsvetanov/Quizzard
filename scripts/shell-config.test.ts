// The shell's generated modules (scripts/shell-config.ts): the config copy carries English's first-load texts only, every
// other language on show is a chunk of its own — its dictionary and its first-load app.config texts (languages PLAN
// G-02, G-07) — and each language's long texts, English's too, are one more chunk (DECISIONS 2026-12-14).
import { describe, expect, it } from "vitest";
import { BUILD_ONLY_FIELDS, FIRST_LOAD_TEXT_FIELDS, LONG_TEXT_FIELDS, app, textsOf, type AppConfig } from "../app.config.ts";
import { chunkLanguages, firstLoadTexts, languagePackFile, languagePackModule, localesModule, longTexts, longTextsFile, longTextsModule, pageTextsModule, shellConfig, shellConfigModule } from "./shell-config.ts";

/** The JSON value after `marker` up to `end` in a generated module. */
const jsonIn = (module: string, marker: string, end: string): unknown => JSON.parse(module.slice(module.indexOf(marker) + marker.length, module.lastIndexOf(end)));
const LONG: readonly string[] = LONG_TEXT_FIELDS;

describe("the shell's copy of the config", () => {
  it("keeps every value the app reads, but not the other languages' texts, the long texts nor the fields only the build reads", () => {
    const copy = shellConfig(app);
    const left: readonly string[] = [...BUILD_ONLY_FIELDS, ...LONG_TEXT_FIELDS];
    const read = Object.fromEntries(Object.entries(app).filter(([field]) => !left.includes(field)));
    expect(copy).toEqual({ ...read, l10n: {} });
    expect(Object.keys(copy).filter((field) => left.includes(field))).toEqual([]);
    expect(Object.keys(copy)).toEqual(expect.arrayContaining(["name", "languages", "policyLanguages", "tagline", "titleTail", "toolPages", "author", "modes"]));
    expect(shellConfigModule(app)).not.toContain(app.faq[0].q);
    expect(shellConfigModule(app)).not.toContain(app.help.steps[0]);
    expect(shellConfigModule(app)).not.toContain(app.seo.indexNowKey);
    expect(shellConfigModule(app)).not.toContain(app.otherTools[0].text);
  });

  it("writes a module whose value is the copy", () => {
    const module = shellConfigModule(app);
    expect(module).toContain("export const shellApp = ");
    const json = module.slice(module.indexOf("= ") + 2, module.lastIndexOf(" as const;"));
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(shellConfig(app))));
    expect(module).not.toContain(app.l10n.de.tagline); // German texts travel in German's chunk
    // Its header names the type the app reads it as: a ShellConfig, without the fields only the build reads (G-07).
    const header = module.slice(0, module.indexOf("export const"));
    expect(header).toContain("as the ShellConfig it is");
    expect(header).not.toContain("AppConfig");
  });
});

describe("Home's first load carries the short app texts only (DECISIONS 2026-12-14)", () => {
  it("the first-load texts are exactly the tagline and the tab title's tail: a long text cannot slip back", () => {
    expect(FIRST_LOAD_TEXT_FIELDS).toEqual(["tagline", "titleTail"]);
    expect(LONG_TEXT_FIELDS).toEqual(["description", "about", "help", "faq"]);
  });

  it("every app text is in exactly one of the two lists", () => {
    const fields = Object.keys(textsOf(app, "en")).sort();
    expect([...FIRST_LOAD_TEXT_FIELDS, ...LONG_TEXT_FIELDS].sort()).toEqual(fields);
    expect(FIRST_LOAD_TEXT_FIELDS.filter((field) => LONG.includes(field))).toEqual([]);
    for (const lang of app.languages) expect(Object.keys(textsOf(app, lang)).sort(), lang).toEqual(fields);
  });

  it("what Home's entry and each language's chunk carry stays short", () => {
    const english = JSON.stringify(firstLoadTexts(textsOf(app, "en")));
    expect(english.length).toBeLessThan(200);
    for (const lang of chunkLanguages(app)) expect(JSON.stringify(jsonIn(languagePackModule(app, lang), "texts: ", " };")).length, lang).toBeLessThan(300);
  });
});

describe("each language's long texts: a chunk of their own, English's too", () => {
  it("locales.ts imports every language's long texts lazily, English first", () => {
    const module = localesModule(app);
    expect(longTextsFile("en")).toBe("long-texts-en.ts");
    for (const lang of app.languages) expect(module).toContain(`  ${lang}: () => import("./${longTextsFile(lang)}"),`);
    expect(module).not.toMatch(/import \{[^}]*\} from "\.\/long-texts/); // never a static import
  });

  it("carry exactly the long fields of the language, in order", () => {
    for (const lang of app.languages) {
      const texts = textsOf(app, lang);
      const long = jsonIn(longTextsModule(app, lang), "longTexts: LongText = ", ";");
      expect(Object.keys(long as object), lang).toEqual([...LONG_TEXT_FIELDS]);
      expect(long, lang).toMatchObject({ description: texts.description, about: texts.about, faq: texts.faq, help: { steps: texts.help.steps } });
      expect(longTextsModule(app, lang), lang).not.toContain(`"tagline"`);
    }
  });

  it("every language's Help features carry the first language's routes, in the same order", () => {
    const routes = app.help.features.map((feature) => feature.route);
    for (const lang of app.languages) {
      const features = longTexts(app, lang).help.features;
      expect(features.map((feature) => feature.route), lang).toEqual(routes);
      expect(features.map((feature) => feature.name), lang).toEqual(textsOf(app, lang).help.features.map((feature) => feature.name));
    }
  });

  it("refuses a language without texts", () => {
    expect(() => longTextsModule({ ...app, l10n: {} }, "de")).toThrow(/l10n\.de is missing/);
    expect(longTextsModule({ ...app, l10n: {} }, "en")).toContain(app.faq[0].q);
  });
});

describe("one chunk per language on show but English", () => {
  it("lists the languages on show without English, in their order", () => {
    expect(chunkLanguages(app)).toEqual(app.languages.filter((lang) => lang !== "en"));
    expect(chunkLanguages({ ...app, languages: ["en"] })).toEqual([]);
    const shown: AppConfig = { ...app, languages: ["en", "de", "bg"] };
    expect(chunkLanguages(shown)).toEqual(["de", "bg"]);
  });

  it("locales.ts bundles English and imports every other language lazily, nothing else", () => {
    const module = localesModule(app);
    expect(module).toContain('export { en } from "../i18n/en.ts";');
    for (const lang of chunkLanguages(app)) expect(module).toContain(`  ${lang}: () => import("./${languagePackFile(lang)}"),`);
    expect(module.match(/import\("\.\/language-/g)).toHaveLength(chunkLanguages(app).length);
    expect(module).not.toMatch(/import \{ (bg|de) \}/); // no static import of another dictionary
    expect(localesModule({ ...app, languages: ["en"] })).toContain("export const languagePacks = {\n} as const;");
  });

  it("a language's chunk carries its dictionary and exactly its first-load app.config texts", () => {
    const module = languagePackModule(app, "de");
    expect(languagePackFile("de")).toBe("language-de.ts");
    expect(module).toContain('import { de } from "../i18n/de.ts";');
    expect(jsonIn(module, "texts: ", " };")).toEqual({ tagline: app.l10n.de.tagline, titleTail: app.l10n.de.titleTail });
    expect(module).not.toContain(app.l10n.bg.tagline);
    expect(module).not.toContain(app.tagline);
    expect(module).not.toContain(app.l10n.de.faq[0].q);
  });

  it("refuses a language without texts", () => {
    expect(() => languagePackModule({ ...app, l10n: {} }, "bg")).toThrow(/l10n\.bg is missing/);
  });

  it("keeps the words only the build writes out of every chunk, in a module of their own", () => {
    for (const lang of chunkLanguages(app)) expect(languagePackModule(app, lang)).not.toContain("Page");
    const module = pageTextsModule(app);
    for (const lang of chunkLanguages(app)) {
      expect(module).toContain(`import { ${lang}Page } from "../i18n/${lang}.ts";`);
      expect(module).toContain(`  ${lang}: ${lang}Page,`);
    }
    expect(module).not.toContain("enPage");
  });
});
