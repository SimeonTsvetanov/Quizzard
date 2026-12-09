// The eager meta, Help and build preset a host reads without loading the body (contract v1).
import { describe, expect, it } from "vitest";
import { CONTRACT_VERSION } from "../src/contract.ts";
import { help } from "../src/help.ts";
import { bg } from "../src/i18n/bg.ts";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import { meta } from "../src/meta.ts";
import { vitePreset } from "../vite-preset.ts";

describe("meta", () => {
  it("is a valid contract v1 entry for the route #/teams", () => {
    expect(meta.contract).toBe(CONTRACT_VERSION);
    expect(meta.id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    expect(meta.status).toBe("ready");
    expect(meta.languages).toEqual(["en", "bg", "de"]);
    for (const lang of meta.languages) {
      expect(meta.name[lang]?.trim()).toBeTruthy();
      expect(meta.tagline[lang]?.trim()).toBeTruthy();
    }
    expect(meta.icon).toMatch(/\.svg$/);
  });

  it("declares Teams' own storage area and nothing else", () => {
    expect(meta.storage).toEqual({ prefix: "quizzard-teams:v1:" });
  });

  it("has a build preset for the same id, in shared CSS mode", () => {
    expect(vitePreset).toEqual({ id: meta.id, css: "shared", alias: {}, plugins: [] });
  });
});

describe("help", () => {
  it("has the same number of steps, features and questions in every language", () => {
    for (const part of ["steps", "features", "faq"] as const) {
      expect(help.bg[part]).toHaveLength(help.en[part].length);
      expect(help.de[part]).toHaveLength(help.en[part].length);
      expect(help.en[part].length).toBeGreaterThan(0);
    }
  });

  // The steps name the screen's buttons: each quoted label is the button's own text in that language.
  it.each([["en", en, "“", "”"], ["bg", bg, "„", "“"], ["de", de, "„", "“"]] as const)("%s steps quote the buttons exactly", (lang, words, open, close) => {
    const steps = help[lang].steps.join(" ");
    for (const label of [words.generate, words.regenerate]) expect(steps).toContain(`${open}${label}${close}`);
  });
});
