// Dictionary checks for every language file in this folder (app-shell → i18n §5).
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { en, enPage } from "./en.ts";

interface Tree { readonly [k: string]: string | Tree }
const flat = (t: Tree, prefix = ""): Map<string, string> => {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(t)) {
    if (typeof v === "string") out.set(prefix + k, v);
    else for (const [kk, vv] of flat(v, `${prefix}${k}.`)) out.set(kk, vv);
  }
  return out;
};
const vars = (s: string): string[] => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1] ?? "").sort();
const dir = dirname(fileURLToPath(import.meta.url));
const langs = readdirSync(dir).filter((f) => /^[a-z]{2}\.ts$/.test(f) && f !== "en.ts").map((f) => f.slice(0, 2));
// The app's words and those only the build writes (`<lang>Page`) are checked as one dictionary.
const words = (messages: Tree | undefined, page: Tree | undefined): Map<string, string> =>
  new Map([...flat(messages ?? {}), ...flat(page ?? {}, "page:")]);
const base = words(en, enPage);

describe("i18n dictionaries", () => {
  it("English has no empty strings", () => {
    for (const [k, v] of base) expect(v.trim(), k).not.toBe("");
  });
  it.each(langs)("%s has the same keys and {{placeholders}} as English", async (lang) => {
    const mod = (await import(/* @vite-ignore */ `./${lang}.ts`)) as Record<string, Tree>;
    const other = words(mod[lang], mod[`${lang}Page`]);
    expect([...other.keys()].sort()).toEqual([...base.keys()].sort());
    for (const [k, v] of base) {
      const tr = other.get(k) ?? "";
      expect(tr.trim(), `${lang}:${k} empty`).not.toBe("");
      expect(vars(tr), `${lang}:${k} placeholders`).toEqual(vars(v));
    }
  });
  it("Bulgarian writes the adverbs of place as one word (отдолу, отгоре, отпред, отзад: code review 2026-12-11)", async () => {
    const { bg, bgPage } = (await import("./bg.ts")) as Record<string, Tree>;
    for (const [k, v] of words(bg, bgPage)) expect(v, `bg:${k}`).not.toMatch(/(?:^|[^\p{L}])от (?:долу|горе|пред|зад)(?![\p{L}])/iu);
  });
});
