// One language list per package (docs/languages/PLAN.md G-01): the shell (app.config `APP_LANGUAGES`), the mini-app
// contract (packages/core, copied into every mini-app) and each mini-app's `meta.languages`, the quiz core
// (`QUIZ_LANGUAGES`) and the player (`PLAYER_LANGUAGES`, a bundle apart). They cannot import each other, so this
// test keeps them the same list — and every language on show (`app.languages`) in it.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_LANGUAGES, app } from "../app.config.ts";
import { QUIZ_LANGUAGES } from "../miniapps/quiz/packages/core/src/languages.ts";
import { PICTURE_WIKIS } from "../miniapps/quiz/packages/core/src/draft/pictures.ts";
import { PLAYER_LANGUAGES } from "../miniapps/quiz/packages/player/src/hero-types.ts";
import { LANGUAGES } from "../packages/core/src/contract.ts";

/**
 * Reads `meta.languages` of a mini-app (its light `./meta` module). Loaded at run time, like scripts/contract-sync.test.ts
 * does: Teams, Scores and the Answer sheet are not part of the tools' type-check.
 */
async function metaLanguages(name: string): Promise<unknown> {
  const loaded: unknown = await import(new URL(`../miniapps/${name}/packages/miniapp/src/meta.ts`, import.meta.url).href);
  const meta: unknown = typeof loaded === "object" && loaded !== null ? Reflect.get(loaded, "meta") : undefined;
  return typeof meta === "object" && meta !== null ? Reflect.get(meta, "languages") : undefined;
}

/** Every package's own list, by where it lives. */
const LISTS: Readonly<Record<string, unknown>> = {
  "packages/core contract LANGUAGES (copied into every mini-app)": LANGUAGES,
  "Teams meta.languages": await metaLanguages("teams"),
  "Scores meta.languages": await metaLanguages("scores"),
  "Answer sheet meta.languages": await metaLanguages("sheet"),
  "Quizzes meta.languages": await metaLanguages("quiz"),
  "quiz core QUIZ_LANGUAGES": QUIZ_LANGUAGES,
  "player PLAYER_LANGUAGES": PLAYER_LANGUAGES,
};

describe("the packages' language lists", () => {
  it.each(Object.entries(LISTS))("%s is the app's list, in its order", (_where, list) => {
    expect(list).toEqual(APP_LANGUAGES);
  });

  it("every language on show has words in every package, English first", () => {
    expect(app.languages[0]).toBe("en");
    for (const lang of app.languages) expect(APP_LANGUAGES).toContain(lang);
  });

  it("every language of the app has the shell's dictionary (app/src/i18n/<code>.ts)", () => {
    for (const lang of APP_LANGUAGES) expect(existsSync(new URL(`../app/src/i18n/${lang}.ts`, import.meta.url)), lang).toBe(true);
  });

  it("every Wikipedia a quiz's pictures come from is in the CSP's connect-src", () => {
    for (const wiki of PICTURE_WIKIS) expect(app.csp.connect).toContain(`https://${wiki}.wikipedia.org`);
  });
});
