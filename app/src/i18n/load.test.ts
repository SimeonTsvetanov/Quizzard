// @vitest-environment jsdom
// Loading only the language on show (languages PLAN G-07): English is there at once, another language is drawn only
// once its chunk is in, a quick second choice wins over a slow first, and a chunk that fails keeps the app working —
// announced once, with the address and the saved choice left as they were so the next load tries again.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../config.ts";
import { pack as bgPack } from "../generated/language-bg.ts";
import { pack as dePack } from "../generated/language-de.ts";
import { de } from "./de.ts";
import { en } from "./en.ts";
import type * as I18n from "./index.ts";
import type { LanguagePack } from "./pack.ts";

type Lang = "bg" | "de";
type Module = { readonly pack: LanguagePack } | undefined;

/** A chunk import the test settles by hand. */
interface Chunk {
  readonly load: () => Promise<Module>;
  readonly arrive: () => void;
  readonly fail: () => void;
  readonly vanish: () => void;
  readonly calls: () => number;
}

// The generated chunk modules themselves (scripts/shell-config.ts writes them from app.config.ts).
const PACKS: Readonly<Record<Lang, LanguagePack>> = { bg: bgPack, de: dePack };
const SAVED = `${app.id}:v1:lang`;

function chunk(lang: Lang): Chunk {
  let settle: { resolve: (module: Module) => void; reject: (error: Error) => void } | null = null;
  let calls = 0;
  return {
    load: () => {
      calls += 1;
      return new Promise<Module>((resolve, reject) => { settle = { resolve, reject }; });
    },
    arrive: () => { settle?.resolve({ pack: PACKS[lang] }); },
    fail: () => { settle?.reject(new Error(`Failed to fetch dynamically imported module: language-${lang}.js`)); },
    vanish: () => { settle?.resolve(undefined); },
    calls: () => calls,
  };
}

/** A fresh i18n module at `address`, with chunks the test controls, and what it announced. */
async function start(address: string): Promise<{ i18n: typeof I18n; chunks: Readonly<Record<Lang, Chunk>>; said: string[] }> {
  vi.resetModules();
  history.replaceState(null, "", address);
  const chunks = { bg: chunk("bg"), de: chunk("de") };
  vi.doMock("../generated/locales.ts", () => ({ en, languagePacks: { bg: chunks.bg.load, de: chunks.de.load } }));
  const i18n = await import("./index.ts");
  return { i18n, chunks, said: [] };
}

const flush = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = "en";
});

describe("the language on show at the start", () => {
  it("English at the app's address: drawn at once, no chunk requested", async () => {
    const { i18n, chunks, said } = await start("/");
    await expect(i18n.initI18n({ announce: (m) => said.push(m) })).resolves.toBe("shown");
    expect(i18n.getLanguage()).toBe("en");
    expect(i18n.text().tagline).toBe(app.tagline);
    expect(chunks.bg.calls() + chunks.de.calls()).toBe(0);
    expect(said).toEqual([]);
  });

  it("a language's address: English only until its chunk is in, then that language, the address kept", async () => {
    document.documentElement.lang = "de"; // the static page of /de/ is German already
    const { i18n, chunks } = await start("/de/");
    const shown = i18n.initI18n({ announce: () => undefined });
    expect(i18n.t("shell.back")).toBe("Back"); // the error screen can speak before the chunk is in
    await flush();
    expect(document.documentElement.lang).toBe("de"); // nothing re-translated the German page into English meanwhile
    chunks.de.arrive();
    await expect(shown).resolves.toBe("shown");
    expect(i18n.getLanguage()).toBe("de");
    expect(i18n.t("shell.back")).toBe(de.shell.back);
    expect(i18n.text().tagline).toBe(dePack.texts.tagline);
    expect(dePack.texts.tagline).toBe("Alles für den Quizabend");
    expect(location.pathname).toBe("/de/");
    expect(chunks.bg.calls()).toBe(0); // never another language's chunk
  });

  it("a chunk that fails: English everywhere, announced once, the address and the saved choice left for the next load", async () => {
    document.documentElement.lang = "de";
    const { i18n, chunks, said } = await start("/de/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.de.fail();
    await expect(shown).resolves.toBe("failed");
    expect(i18n.getLanguage()).toBe("en");
    expect(document.documentElement.lang).toBe("en"); // the German static words were put back into English
    expect(said).toEqual(["Couldn't load Deutsch. Showing English. Try again when you're online."]);
    expect(location.pathname).toBe("/de/");
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^LANGUAGE_CHUNK_FAILED: de — /));
  });

  it("a saved choice whose chunk fails at the app's address stays saved, and the address stays English", async () => {
    localStorage.setItem(SAVED, JSON.stringify("bg"));
    const { i18n, chunks, said } = await start("/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.bg.fail();
    await expect(shown).resolves.toBe("failed");
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("bg"));
    expect(location.pathname).toBe("/");
    expect(said).toHaveLength(1);
  });

  it("a chunk replaced by a deploy (the page reloads for it): nothing is drawn or announced", async () => {
    const { i18n, chunks, said } = await start("/bg/");
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.bg.vanish();
    await expect(shown).resolves.toBe("reloading");
    expect(i18n.getLanguage()).toBe("en");
    expect(said).toEqual([]);
  });
});

describe("a switch in place", () => {
  it("waits for the chunk, then draws, remembers and moves to the language's address", async () => {
    const { i18n, chunks } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const changes: unknown[] = [];
    document.addEventListener("i18n:change", (event) => { changes.push((event as CustomEvent).detail); });
    const switched = i18n.setLanguage("de");
    await flush();
    expect(i18n.getLanguage()).toBe("en");
    expect(changes).toEqual([]);
    chunks.de.arrive();
    await expect(switched).resolves.toBe("shown");
    expect(i18n.getLanguage()).toBe("de");
    expect(location.pathname).toBe("/de/");
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("de"));
    expect(changes).toEqual(["de"]);
    // Back and again: English is always there, German's chunk is not fetched twice.
    await expect(i18n.setLanguage("en")).resolves.toBe("shown");
    await expect(i18n.setLanguage("de")).resolves.toBe("shown");
    expect(chunks.de.calls()).toBe(1);
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("de"));
  });

  it("rapid switching ends on the last choice, whatever order the chunks arrive in", async () => {
    const { i18n, chunks } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const toGerman = i18n.setLanguage("de");
    const toBulgarian = i18n.setLanguage("bg");
    await flush();
    chunks.bg.arrive();
    await expect(toBulgarian).resolves.toBe("shown");
    chunks.de.arrive(); // the slow first choice arrives last
    await expect(toGerman).resolves.toBe("superseded");
    expect(i18n.getLanguage()).toBe("bg");
    expect(location.pathname).toBe("/bg/");
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("bg"));
  });

  it("back to English while a chunk is on its way: English stays", async () => {
    const { i18n, chunks } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const toGerman = i18n.setLanguage("de");
    await expect(i18n.setLanguage("en")).resolves.toBe("shown");
    chunks.de.arrive();
    await expect(toGerman).resolves.toBe("superseded");
    expect(i18n.getLanguage()).toBe("en");
    expect(location.pathname).toBe("/");
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it("a chunk that fails keeps the language on show, saves nothing and says so once in that language", async () => {
    const { i18n, chunks, said } = await start("/bg/");
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.bg.arrive();
    await shown;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.fail();
    await expect(switched).resolves.toBe("failed");
    expect(i18n.getLanguage()).toBe("bg");
    expect(location.pathname).toBe("/bg/");
    expect(localStorage.getItem(SAVED)).toBeNull();
    expect(said).toEqual(["Deutsch не се зареди. Показваме Български. Опитайте пак, когато сте онлайн."]);
  });
});
