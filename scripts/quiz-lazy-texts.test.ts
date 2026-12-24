// The quiz creator's AI windows bring their own English texts (miniapp `screens/ai/texts.ts`): the first open no longer
// carries them (scripts/size-check.ts `checkAiTextsApart`). So a module that shows one of those texts must import them
// itself — otherwise it could draw a bare key — and nothing outside the windows may show one. Read from the sources.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enAi } from "../miniapps/quiz/packages/miniapp/src/i18n/en-ai.ts";

const SRC = join(import.meta.dirname, "../miniapps/quiz/packages/miniapp/src");
const IMPORTS_TEXTS = /^import "(\.\.?\/)+texts\.ts";$/m;
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts")).map((file) => file.replaceAll("\\", "/"));
const read = (file: string): string => readFileSync(join(SRC, file), "utf8");

describe("the AI windows' texts in the creator's sources", () => {
  it("every module that shows one imports them itself", () => {
    expect(files.length).toBeGreaterThan(100);
    // A key's first part after `ai.`, plural endings aside; `storage/` names its own preferences `ai.*` and shows no text.
    const lazy = new Set(Object.keys(enAi.ai).map((key) => key.replace(/_(one|other)$/, "")));
    const bare = files.filter((file) => !/^(i18n|storage)\//.test(file)).filter((file) => {
      const code = read(file);
      return [...code.matchAll(/["`]ai\.(\w+)/g)].some((match) => lazy.has(match[1] ?? "")) && !IMPORTS_TEXTS.test(code);
    });
    expect(bare).toEqual([]);
  });

  it("only the windows' own modules do, the door first of all", () => {
    const users = files.filter((file) => IMPORTS_TEXTS.test(read(file)));
    expect(users.filter((file) => !file.startsWith("screens/ai/"))).toEqual([]);
    expect(users.length).toBeGreaterThan(10);
    const door = read("screens/ai/index.ts");
    expect(door.indexOf('import "./texts.ts";')).toBeGreaterThan(-1);
    expect(door.indexOf('import "./texts.ts";')).toBeLessThan(door.indexOf('from "./window.ts"'));
  });

  it("the creator's translator starts from the first open's texts, never from the whole dictionary", () => {
    const translate = read("i18n/translate.ts");
    expect(translate).toContain('import { enFirst } from "./en-first.ts";');
    expect(translate).toMatch(/^import type \{[^}]*\} from "\.\/en\.ts";$/m);
    expect(read("i18n/en-first.ts")).not.toContain("en-ai.ts\";");
  });
});
