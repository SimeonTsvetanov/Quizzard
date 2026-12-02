// The heroes' boundary is ESLint's (heroes PLAN §1.1): main code reaches them only through the API handed
// in, they import neither the player's screens nor its words nor its game, the director's planning is pure,
// and the player-wide bans still hold inside heroes/ (in flat config a later block replaces an earlier one's
// options, so a missing repeat would silently lift them). Each case lints a snippet as a file at that path
// with the options the repo's config gives that path — the real config, only the import and global rules.
import { join } from "node:path";
import { ESLint, Linter } from "eslint";
import tseslint from "typescript-eslint";
import { beforeAll, describe, expect, it } from "vitest";

const REPO = join(import.meta.dirname, "../../../../../..");
const PLAYER = "miniapps/quiz/packages/player/src";
const MINIAPP = "miniapps/quiz/packages/miniapp/src";
/** The rules of the boundary. */
const RULES = ["no-restricted-imports", "@typescript-eslint/no-restricted-imports", "no-restricted-globals"] as const;

const eslint = new ESLint({ cwd: REPO });
const linter = new Linter({ configType: "flat", cwd: REPO });

/** The boundary rules as the repo's config sets them for a file. */
async function boundaryRules(file: string): Promise<Linter.RulesRecord> {
  const config: unknown = await eslint.calculateConfigForFile(join(REPO, file));
  const rules: unknown = typeof config === "object" && config !== null ? Reflect.get(config, "rules") : undefined;
  const picked: Linter.RulesRecord = {};
  for (const name of RULES) {
    const entry: unknown = typeof rules === "object" && rules !== null ? Reflect.get(rules, name) : undefined;
    if (entry !== undefined) picked[name] = entry as Linter.RuleEntry;
  }
  return picked;
}

/** The rule ids that a snippet breaks as a file at `file`. */
async function broken(file: string, code: string): Promise<string[]> {
  const rules = await boundaryRules(file);
  const config: Linter.Config[] = [{
    files: ["**/*.ts"],
    languageOptions: { parser: tseslint.parser, sourceType: "module" },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules,
  }];
  return linter.verify(code, config, { filename: join(REPO, file) }).map((message) => message.ruleId ?? message.message);
}

describe("the heroes' lint boundary", () => {
  beforeAll(async () => {
    // The config is read once; later calls are quick.
    await boundaryRules(`${PLAYER}/heroes/index.ts`);
  }, 60_000);

  it("lets the heroes import their own words, art and the shared types", async () => {
    expect(await broken(`${PLAYER}/heroes/scenes/board.ts`, 'import { en } from "../words/en.ts";\nimport { HEROES } from "../catalogue.ts";\nimport { h } from "../../render/h.ts";\nimport type { HeroId } from "../../hero-types.ts";\nexport const x = [en, HEROES, h];\nexport type Y = HeroId;')).toEqual([]);
  });

  it("keeps the player's screens, words and game out of the heroes", async () => {
    for (const path of ["../ui/x.ts", "../../ui/dialog.ts", "../../views/board.ts", "../../i18n/en.ts", "../../game/step.ts", "../../player.ts", "../../audience.ts", "../../channel.ts", "../../windows.ts"]) {
      expect(await broken(`${PLAYER}/heroes/scenes/board.ts`, `import { x } from "${path}";\nexport const y = x;`), path).toEqual(["no-restricted-imports"]);
    }
  });

  it("still bans Zod, the full core and the creator inside heroes/ (the player-wide bans are repeated)", async () => {
    for (const source of ["zod", "@simeonts/quizzard-quiz-core", "../../../../miniapp/src/app/state.ts", "../../../../core/src/export.ts"]) {
      expect(await broken(`${PLAYER}/heroes/index.ts`, `import { x } from "${source}";\nexport const y = x;`), source).toEqual(["no-restricted-imports"]);
    }
    expect(await broken(`${PLAYER}/heroes/rig/figure.ts`, "export const y = localStorage.length;")).toEqual(["no-restricted-globals"]);
  });

  it("keeps the player-wide bans in the stricter game/ and render/ blocks (they set the same rules again)", async () => {
    for (const file of [`${PLAYER}/game/cast.ts`, `${PLAYER}/render/slide.ts`]) {
      for (const source of ["zod", "@simeonts/quizzard-quiz-core", "../../../miniapp/src/app/state.ts", "../../../core/src/export.ts", "../../../../../../app/src/main.ts"]) {
        expect(await broken(file, `import { x } from "${source}";\nexport const y = x;`), `${file} ← ${source}`).toEqual(["no-restricted-imports"]);
      }
      expect(await broken(file, 'import { x } from "@simeonts/quizzard-quiz-core/play";\nexport const y = x;'), file).toEqual([]);
    }
    expect(await broken(`${PLAYER}/game/cast.ts`, "export const y = [caches, localStorage];")).toEqual(["no-restricted-globals", "no-restricted-globals"]);
  });

  it("lets main code import the heroes' types but never their code", async () => {
    expect(await broken(`${PLAYER}/views/board.ts`, 'import { heroes } from "../heroes/index.ts";\nexport const y = heroes;')).toEqual(["@typescript-eslint/no-restricted-imports"]);
    expect(await broken(`${PLAYER}/player.ts`, 'import { HEROES } from "./heroes/catalogue.ts";\nexport const y = HEROES;')).toEqual(["@typescript-eslint/no-restricted-imports"]);
    expect(await broken(`${PLAYER}/views/board.ts`, 'import type { Figure } from "../heroes/rig/figure.ts";\nimport { createCast } from "../hero-cast.ts";\nimport type { HeroesApi } from "../hero-types.ts";\nexport type Y = Figure | HeroesApi;\nexport const z = createCast;')).toEqual([]);
  });

  it("keeps the director's planning pure: no DOM, no clock, no storage", async () => {
    for (const file of ["planner", "route", "schedule", "schedule-context", "schedule-steps", "captions"]) {
      expect(await broken(`${PLAYER}/heroes/director/${file}.ts`, "export const y = [document, window, performance.now(), setTimeout, localStorage];"), file).toEqual(Array<string>(5).fill("no-restricted-globals"));
    }
    // The stage that runs a scene is not planning: it uses the DOM and timers.
    expect(await broken(`${PLAYER}/heroes/director/stage.ts`, "export const y = [document, setTimeout];")).toEqual([]);
  });

  it("keeps the mascot validator pure and browser-safe: no Node, no DOM, no figure code", async () => {
    for (const file of [`${PLAYER}/heroes/check/index.ts`, `${PLAYER}/heroes/art/subset.ts`]) {
      for (const source of ["node:fs", "node:path", "zod", "../../views/board.ts", "../rig/figure.ts", "../art/markup.ts"]) {
        expect(await broken(file, `import { x } from "${source}";\nexport const y = x;`), `${file} ← ${source}`).toEqual(["no-restricted-imports"]);
      }
      expect(await broken(file, "export const y = [document, window, process, localStorage];"), file).toEqual(Array<string>(4).fill("no-restricted-globals"));
    }
    expect(await broken(`${PLAYER}/heroes/check/tree.ts`, 'import { readTags } from "../art/subset.ts";\nimport type { Mascot } from "../../mascots.ts";\nexport const y = readTags;\nexport type Z = Mascot;')).toEqual([]);
  });

  it("lets the creator load the heroes only from src/play/", async () => {
    const code = 'import { heroes } from "@simeonts/quizzard-quiz-player/heroes";\nexport const y = heroes;';
    expect(await broken(`${MINIAPP}/play/heroes.ts`, code)).toEqual([]);
    expect(await broken(`${MINIAPP}/screens/quiz.ts`, code)).toEqual(["@typescript-eslint/no-restricted-imports"]);
    expect(await broken(`${MINIAPP}/screens/quiz.ts`, 'import type { heroes } from "@simeonts/quizzard-quiz-player/heroes";\nexport type Y = typeof heroes;')).toEqual([]);
  });
});
