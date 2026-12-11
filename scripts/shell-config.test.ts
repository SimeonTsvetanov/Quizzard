// The shell's generated modules (scripts/shell-config.ts): the config copy carries English only, and every other
// language on show is a chunk of its own — its dictionary and its app.config texts (languages PLAN G-02, G-07).
import { describe, expect, it } from "vitest";
import { BUILD_ONLY_FIELDS, app, type AppConfig } from "../app.config.ts";
import { chunkLanguages, languagePackFile, languagePackModule, localesModule, pageTextsModule, shellConfig, shellConfigModule } from "./shell-config.ts";

describe("the shell's copy of the config", () => {
  it("keeps every value the app reads, but not the other languages' texts nor the fields only the build reads", () => {
    const copy = shellConfig(app);
    const read = Object.fromEntries(Object.entries(app).filter(([field]) => !(BUILD_ONLY_FIELDS as readonly string[]).includes(field)));
    expect(copy).toEqual({ ...read, l10n: {} });
    expect(Object.keys(copy).filter((field) => (BUILD_ONLY_FIELDS as readonly string[]).includes(field))).toEqual([]);
    expect(Object.keys(copy)).toEqual(expect.arrayContaining(["name", "languages", "policyLanguages", "help", "faq", "toolPages", "author"]));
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
    expect(module.match(/import\(/g)).toHaveLength(chunkLanguages(app).length);
    expect(module).not.toMatch(/import \{ (bg|de) \}/); // no static import of another dictionary
    expect(localesModule({ ...app, languages: ["en"] })).toContain("export const languagePacks = {\n} as const;");
  });

  it("a language's chunk carries its dictionary and exactly its app.config texts", () => {
    const module = languagePackModule(app, "de");
    expect(languagePackFile("de")).toBe("language-de.ts");
    expect(module).toContain('import { de } from "../i18n/de.ts";');
    const json = module.slice(module.indexOf("texts: ") + "texts: ".length, module.lastIndexOf(" };"));
    expect(JSON.parse(json)).toEqual(app.l10n.de);
    expect(module).not.toContain(app.l10n.bg.tagline);
    expect(module).not.toContain(app.tagline);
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
