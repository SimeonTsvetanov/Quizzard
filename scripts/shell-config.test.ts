// The shell's copy of the config (scripts/shell-config.ts): the same values as app.config.ts, with the texts of the
// languages on show only — a language that has words but is not on show yet never reaches Home's bundle.
import { describe, expect, it } from "vitest";
import { app, type AppConfig } from "../app.config.ts";
import { shellConfig, shellConfigModule } from "./shell-config.ts";

describe("the shell's copy of the config", () => {
  it("keeps every value of the config but the texts of languages not on show", () => {
    const copy = shellConfig(app);
    const withoutTexts = (config: AppConfig): Omit<AppConfig, "l10n"> & { readonly l10n: null } => ({ ...config, l10n: null });
    expect(withoutTexts(copy)).toEqual(withoutTexts(app));
    expect(Object.keys(copy.l10n ?? {})).toEqual(app.languages.filter((lang) => lang !== "en"));
    for (const lang of app.languages) if (lang !== "en") expect(copy.l10n?.[lang]).toEqual(app.l10n[lang]);
    expect(copy.l10n?.de?.tagline).toBe("Alles für den Quizabend"); // German is on show since 0.58.0 (languages PLAN G-05)
  });

  it("drops a language's texts until it is on show, and keeps them once it is", () => {
    const hidden: AppConfig = { ...app, languages: ["en"] };
    expect(shellConfig(hidden).l10n).toEqual({});
    const shown: AppConfig = { ...app, languages: ["en", "bg", "de"] };
    expect(Object.keys(shellConfig(shown).l10n ?? {})).toEqual(["bg", "de"]);
  });

  it("writes a module whose value is the copy", () => {
    const module = shellConfigModule(app);
    expect(module).toContain("export const shellApp = ");
    const json = module.slice(module.indexOf("= ") + 2, module.lastIndexOf(" as const;"));
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(shellConfig(app))));
  });
});
