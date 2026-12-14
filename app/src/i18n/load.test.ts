// @vitest-environment jsdom
// Loading only the language on show (languages PLAN G-07): English is there at once, another language is drawn only
// once its chunk is in, a quick second choice wins over a slow first, and a chunk that fails keeps the app working —
// announced once, with the address and the saved choice left as they were so the next load tries again. The long app
// texts (FAQ, Help's texts …) are in no first load (DECISIONS 2026-12-14): a language's own page is not redrawn at load,
// and a change of language waits for them too, then translates the page in one step.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../config.ts";
import { pack as bgPack } from "../generated/language-bg.ts";
import { pack as dePack } from "../generated/language-de.ts";
import { longTexts as bgLong } from "../generated/long-texts-bg.ts";
import { longTexts as deLong } from "../generated/long-texts-de.ts";
import { longTexts as enLong } from "../generated/long-texts-en.ts";
import { de } from "./de.ts";
import { en } from "./en.ts";
import type * as I18n from "./index.ts";

type Lang = "en" | "bg" | "de";
type Other = Exclude<Lang, "en">;

/** A chunk import the test settles by hand. */
interface Chunk {
  readonly load: () => Promise<unknown>;
  readonly arrive: () => void;
  readonly fail: () => void;
  readonly vanish: () => void;
  readonly calls: () => number;
}

// The generated chunk modules themselves (scripts/shell-config.ts writes them from app.config.ts).
const PACKS: Readonly<Record<Other, unknown>> = { bg: { pack: bgPack }, de: { pack: dePack } };
const LONG: Readonly<Record<Lang, unknown>> = { en: { longTexts: enLong }, bg: { longTexts: bgLong }, de: { longTexts: deLong } };
const SAVED = `${app.id}:v1:lang`;

function chunk(file: string, module: unknown): Chunk {
  let settle: { resolve: (module: unknown) => void; reject: (error: Error) => void } | null = null;
  let calls = 0;
  return {
    load: () => {
      calls += 1;
      return new Promise<unknown>((resolve, reject) => { settle = { resolve, reject }; });
    },
    arrive: () => { settle?.resolve(module); },
    fail: () => { settle?.reject(new Error(`Failed to fetch dynamically imported module: ${file}.js`)); },
    vanish: () => { settle?.resolve(undefined); },
    calls: () => calls,
  };
}

interface Started {
  readonly i18n: typeof I18n;
  /** Each language's dictionary chunk. */
  readonly chunks: Readonly<Record<Other, Chunk>>;
  /** Each language's long texts chunk. */
  readonly long: Readonly<Record<Lang, Chunk>>;
  readonly said: string[];
}

/** A fresh i18n module at `address`, with chunks the test controls, and what it announced. */
async function start(address: string): Promise<Started> {
  vi.resetModules();
  history.replaceState(null, "", address);
  const chunks = { bg: chunk("language-bg", PACKS.bg), de: chunk("language-de", PACKS.de) };
  const long = { en: chunk("long-texts-en", LONG.en), bg: chunk("long-texts-bg", LONG.bg), de: chunk("long-texts-de", LONG.de) };
  vi.doMock("../generated/locales.ts", () => ({
    en,
    languagePacks: { bg: chunks.bg.load, de: chunks.de.load },
    longTextLoaders: { en: long.en.load, bg: long.bg.load, de: long.de.load },
  }));
  const i18n = await import("./index.ts");
  return { i18n, chunks, long, said: [] };
}

const flush = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
const longCalls = (long: Started["long"]): number => long.en.calls() + long.bg.calls() + long.de.calls();

/** Home's long static texts as the build writes a language's page: the sentence about the app and the FAQ. */
function writePage(lang: Lang): void {
  const texts = { en: enLong, bg: bgLong, de: deLong }[lang];
  document.documentElement.lang = lang;
  const make = (tag: string, attribute: string, value: string): HTMLElement => {
    const el = document.createElement(tag);
    el.setAttribute(attribute, value);
    return el;
  };
  const faq = make("div", "data-text", "faq");
  document.body.replaceChildren(make("p", "data-text", "about"), faq, make("p", "data-i18n", "shell.back"));
  faq.append(...texts.faq.map((f) => {
    const details = document.createElement("details");
    details.append(Object.assign(document.createElement("summary"), { textContent: f.q }), Object.assign(document.createElement("p"), { textContent: f.a }));
    return details;
  }));
  const about = document.querySelector("[data-text=about]");
  if (about) about.textContent = texts.about;
}

/** The first question of Home's FAQ. */
const faqText = (): string => document.querySelector("[data-text=faq] details summary")?.textContent ?? "";

beforeEach(() => {
  localStorage.clear();
  writePage("en");
});

describe("the language on show at the start", () => {
  it("English at the app's address: drawn at once, no chunk requested", async () => {
    const { i18n, chunks, long, said } = await start("/");
    await expect(i18n.initI18n({ announce: (m) => said.push(m) })).resolves.toBe("shown");
    expect(i18n.getLanguage()).toBe("en");
    expect(i18n.text().tagline).toBe(app.tagline);
    expect(chunks.bg.calls() + chunks.de.calls() + longCalls(long)).toBe(0);
    expect(said).toEqual([]);
  });

  it("a language's address: English only until its chunk is in, then that language, the address kept", async () => {
    writePage("de"); // the static page of /de/ is German already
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

  it("a language's own address: the FAQ and the sentence about the app are not redrawn, no long texts are asked for", async () => {
    writePage("bg");
    const faq = [...document.querySelectorAll("[data-text=faq] details")];
    const { i18n, chunks, long } = await start("/bg/");
    const shown = i18n.initI18n({ announce: () => undefined });
    await flush();
    chunks.bg.arrive();
    await expect(shown).resolves.toBe("shown");
    expect(document.querySelector("[data-i18n='shell.back']")?.textContent).toBe(bgPack.messages.shell.back); // the short words are put in
    expect([...document.querySelectorAll("[data-text=faq] details")]).toEqual(faq); // the very same elements: no redraw, no shift
    expect(faq.length).toBe(bgLong.faq.length);
    expect(longCalls(long)).toBe(0);
  });

  it("a chunk that fails: English everywhere, the long texts too, announced once, the address and the saved choice left for the next load", async () => {
    writePage("de");
    const { i18n, chunks, long, said } = await start("/de/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.de.fail();
    await flush();
    expect(said).toEqual([]); // English's long texts first, so the page changes in one step
    long.en.arrive();
    await expect(shown).resolves.toBe("failed");
    expect(i18n.getLanguage()).toBe("en");
    expect(document.documentElement.lang).toBe("en"); // the German static words were put back into English
    expect(faqText()).toBe(enLong.faq[0]?.q);
    expect(said).toEqual(["Couldn't load Deutsch. Showing English. Try again when you're online."]);
    expect(location.pathname).toBe("/de/");
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^LANGUAGE_CHUNK_FAILED: de — /));
  });

  it("the dictionary and English's long texts both fail: the long texts stay German and say so, until English's arrive", async () => {
    writePage("de");
    const { i18n, chunks, long, said } = await start("/de/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.de.fail();
    await flush();
    long.en.fail();
    await expect(shown).resolves.toBe("failed");
    expect(document.documentElement.lang).toBe("en");
    expect(faqText()).toBe(deLong.faq[0]?.q);
    expect(document.querySelector("[data-text=faq]")?.getAttribute("lang")).toBe("de");
    expect(document.querySelector("[data-text=about]")?.getAttribute("lang")).toBe("de");
    expect(document.querySelector("[data-i18n]")?.hasAttribute("lang")).toBe(false); // the short words are English
    expect(said).toHaveLength(1);
    // English again (Settings): its long texts arrive, the page is one language and the marks go.
    const english = i18n.setLanguage("en");
    await flush();
    long.en.arrive();
    await expect(english).resolves.toBe("shown");
    expect(faqText()).toBe(enLong.faq[0]?.q);
    expect(document.querySelector("[data-text=faq]")?.hasAttribute("lang")).toBe(false);
    expect(document.querySelector("[data-text=about]")?.hasAttribute("lang")).toBe(false);
  });

  it("a failed start overtaken while English's long texts load: the newer choice wins, the old failure is not said", async () => {
    writePage("de");
    const { i18n, chunks, long, said } = await start("/de/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.de.fail();
    await flush();
    const toBulgarian = i18n.setLanguage("bg");
    await flush();
    long.en.arrive();
    await expect(shown).resolves.toBe("superseded");
    chunks.bg.arrive();
    long.bg.arrive();
    await expect(toBulgarian).resolves.toBe("shown");
    expect(said).toEqual([]);
    expect(faqText()).toBe(bgLong.faq[0]?.q);
  });

  it("a failed start whose English long texts come back reloading: nothing is drawn or announced", async () => {
    writePage("de");
    const { i18n, chunks, long, said } = await start("/de/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.de.fail();
    await flush();
    long.en.vanish();
    await expect(shown).resolves.toBe("reloading");
    expect(said).toEqual([]);
    expect(document.documentElement.lang).toBe("de");
  });

  it("a saved choice at the app's address: the language's dictionary and long texts load together, the page is translated once both are in", async () => {
    localStorage.setItem(SAVED, JSON.stringify("bg"));
    const { i18n, chunks, long } = await start("/");
    const shown = i18n.initI18n({ announce: () => undefined });
    await flush();
    expect([chunks.bg.calls(), long.bg.calls()]).toEqual([1, 1]);
    chunks.bg.arrive();
    await flush();
    expect(document.documentElement.lang).toBe("en"); // still all English while the long texts are on their way
    expect(faqText()).toBe(enLong.faq[0]?.q);
    long.bg.arrive();
    await expect(shown).resolves.toBe("shown");
    expect(document.documentElement.lang).toBe("bg");
    expect(faqText()).toBe(bgLong.faq[0]?.q);
    expect(document.querySelector("[data-text=about]")?.textContent).toBe(bgLong.about);
    expect(location.pathname).toBe("/bg/");
  });

  it("a saved choice whose chunk fails at the app's address stays saved, and the address stays English", async () => {
    localStorage.setItem(SAVED, JSON.stringify("bg"));
    const { i18n, chunks, long, said } = await start("/");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.bg.fail();
    long.bg.arrive();
    await expect(shown).resolves.toBe("failed");
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("bg"));
    expect(location.pathname).toBe("/");
    expect(faqText()).toBe(enLong.faq[0]?.q);
    expect(long.en.calls()).toBe(0); // the page is English already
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
  it("waits for the chunk and the long texts, then draws, remembers and moves to the language's address", async () => {
    const { i18n, chunks, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const changes: unknown[] = [];
    document.addEventListener("i18n:change", (event) => { changes.push((event as CustomEvent).detail); });
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.arrive();
    await flush();
    expect(i18n.getLanguage()).toBe("en"); // the dictionary alone is not enough: no half-German page
    expect(changes).toEqual([]);
    long.de.arrive();
    await expect(switched).resolves.toBe("shown");
    expect(i18n.getLanguage()).toBe("de");
    expect(faqText()).toBe(deLong.faq[0]?.q);
    expect(location.pathname).toBe("/de/");
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("de"));
    expect(changes).toEqual(["de"]);
    // Back to English: its dictionary is there, its long texts are a chunk too.
    const back = i18n.setLanguage("en");
    await flush();
    long.en.arrive();
    await expect(back).resolves.toBe("shown");
    expect(faqText()).toBe(enLong.faq[0]?.q);
    // And again: nothing is fetched twice.
    await expect(i18n.setLanguage("de")).resolves.toBe("shown");
    expect(faqText()).toBe(deLong.faq[0]?.q);
    expect([chunks.de.calls(), long.de.calls(), long.en.calls()]).toEqual([1, 1, 1]);
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("de"));
  });

  it("back to a language's own page language: its long texts load, as the page shows another's now", async () => {
    writePage("bg");
    const { i18n, chunks, long } = await start("/bg/");
    const shown = i18n.initI18n({ announce: () => undefined });
    await flush();
    chunks.bg.arrive();
    await shown;
    const toEnglish = i18n.setLanguage("en");
    await flush();
    long.en.arrive();
    await expect(toEnglish).resolves.toBe("shown");
    expect(faqText()).toBe(enLong.faq[0]?.q);
    const toBulgarian = i18n.setLanguage("bg");
    await flush();
    expect(long.bg.calls()).toBe(1);
    long.bg.arrive();
    await expect(toBulgarian).resolves.toBe("shown");
    expect(faqText()).toBe(bgLong.faq[0]?.q);
  });

  it("rapid switching ends on the last choice, whatever order the chunks arrive in", async () => {
    const { i18n, chunks, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const toGerman = i18n.setLanguage("de");
    const toBulgarian = i18n.setLanguage("bg");
    await flush();
    chunks.bg.arrive();
    long.bg.arrive();
    await expect(toBulgarian).resolves.toBe("shown");
    chunks.de.arrive(); // the slow first choice arrives last
    long.de.arrive();
    await expect(toGerman).resolves.toBe("superseded");
    expect(i18n.getLanguage()).toBe("bg");
    expect(faqText()).toBe(bgLong.faq[0]?.q);
    expect(location.pathname).toBe("/bg/");
    expect(localStorage.getItem(SAVED)).toBe(JSON.stringify("bg"));
  });

  it("back to English while a chunk is on its way: English stays", async () => {
    const { i18n, chunks, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const toGerman = i18n.setLanguage("de");
    await expect(i18n.setLanguage("en")).resolves.toBe("shown"); // the page is English: nothing to load
    chunks.de.arrive();
    long.de.arrive();
    await expect(toGerman).resolves.toBe("superseded");
    expect(i18n.getLanguage()).toBe("en");
    expect(faqText()).toBe(enLong.faq[0]?.q);
    expect(location.pathname).toBe("/");
    expect(localStorage.getItem(SAVED)).toBeNull();
  });

  it("a chunk that fails keeps the language on show, saves nothing and says so once in that language", async () => {
    const { i18n, chunks, long, said } = await start("/bg/");
    const shown = i18n.initI18n({ announce: (m) => said.push(m) });
    await flush();
    chunks.bg.arrive();
    await shown;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.fail();
    long.de.arrive();
    await expect(switched).resolves.toBe("failed");
    expect(i18n.getLanguage()).toBe("bg");
    expect(location.pathname).toBe("/bg/");
    expect(localStorage.getItem(SAVED)).toBeNull();
    expect(said).toEqual(["Deutsch не се зареди. Показваме Български. Опитайте пак, когато сте онлайн."]);
  });

  it("long texts that fail: the same — the language on show stays whole, nothing is saved, said once", async () => {
    const { i18n, chunks, long, said } = await start("/");
    await i18n.initI18n({ announce: (m) => said.push(m) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.arrive();
    long.de.fail();
    await expect(switched).resolves.toBe("failed");
    expect(i18n.getLanguage()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(faqText()).toBe(enLong.faq[0]?.q);
    expect(localStorage.getItem(SAVED)).toBeNull();
    expect(said).toEqual(["Couldn't load Deutsch. Showing English. Try again when you're online."]);
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^LANGUAGE_CHUNK_FAILED: de long texts — /));
  });
});

describe("which failed chunk may reload the page (pwa.ts, optional-chunk.ts)", () => {
  const failure = (file: string): Error => new TypeError(`Failed to fetch dynamically imported module: https://quizmage.com/assets/${file}-Ab3dEf9h.js`);

  it("a switch's long texts are optional (offline on a first visit: no reload to the error page); its dictionary heals", async () => {
    const { i18n, chunks, long } = await start("/bg/");
    const { isOptionalChunkFailure } = await import("../optional-chunk.ts");
    const shown = i18n.initI18n({ announce: () => undefined });
    await flush();
    chunks.bg.arrive();
    await shown;
    const toEnglish = i18n.setLanguage("en");
    await flush();
    expect(isOptionalChunkFailure(failure("long-texts-en"))).toBe(true);
    const toGerman = i18n.setLanguage("de");
    await flush();
    expect(isOptionalChunkFailure(failure("language-de"))).toBe(false);
    long.en.arrive();
    chunks.de.arrive();
    long.de.arrive();
    await Promise.all([toEnglish, toGerman]);
    expect(isOptionalChunkFailure(failure("long-texts-de"))).toBe(false); // optional only while loading
  });

  it("Help's long texts heal like Help's own chunk", async () => {
    const { i18n, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const { isOptionalChunkFailure } = await import("../optional-chunk.ts");
    const { withLongTexts } = await import("./long-texts.ts");
    const opened = withLongTexts(() => Promise.resolve({ sheet: "help" }), i18n.getLanguage)();
    await flush();
    expect(isOptionalChunkFailure(failure("long-texts-en"))).toBe(false);
    long.en.arrive();
    await opened;
  });
});

describe("Help and About bring the long texts of the language on show", () => {
  it("with the sheet's code, once: later opens ask for nothing", async () => {
    const { i18n, chunks, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const { withLongTexts } = await import("./long-texts.ts");
    const open = withLongTexts(() => Promise.resolve({ sheet: "help" }), i18n.getLanguage);
    const first = open();
    await flush();
    long.en.arrive();
    await expect(first).resolves.toEqual({ module: { sheet: "help" }, texts: enLong });
    await expect(open()).resolves.toEqual({ module: { sheet: "help" }, texts: enLong });
    expect(long.en.calls()).toBe(1);
    // In German, German's texts.
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.arrive();
    long.de.arrive();
    await switched;
    await expect(open()).resolves.toMatchObject({ texts: { faq: deLong.faq } });
    expect(long.de.calls()).toBe(1);
  });

  it("long texts that fail reject like the sheet's own chunk (main.ts says so); a reload under way resolves with nothing", async () => {
    const { i18n, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { withLongTexts } = await import("./long-texts.ts");
    const open = withLongTexts(() => Promise.resolve({ sheet: "about" }), i18n.getLanguage);
    const failing = open();
    await flush();
    long.en.fail();
    await expect(failing).rejects.toThrow(/^LANGUAGE_CHUNK_FAILED: /);
    const reloading = open();
    await flush();
    long.en.vanish();
    await expect(reloading).resolves.toBeUndefined();
  });

  it("a switch while the long texts load: the sheet opens with the new language's, never two languages at once", async () => {
    const { i18n, chunks, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const { withLongTexts } = await import("./long-texts.ts");
    const opened = withLongTexts(() => Promise.resolve({ sheet: "help" }), i18n.getLanguage)();
    await flush();
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.arrive();
    long.de.arrive();
    await expect(switched).resolves.toBe("shown");
    long.en.arrive(); // English's, asked for when the sheet was, arrive last
    await expect(opened).resolves.toEqual({ module: { sheet: "help" }, texts: deLong });
  });

  it("a switch while the sheet's code loads, after its long texts: the new language's", async () => {
    const { i18n, chunks, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const { withLongTexts } = await import("./long-texts.ts");
    let arrive = (): void => undefined;
    const sheet = new Promise<{ sheet: string }>((resolve) => { arrive = () => { resolve({ sheet: "about" }); }; });
    const opened = withLongTexts(() => sheet, i18n.getLanguage)();
    await flush();
    long.en.arrive();
    await flush();
    const switched = i18n.setLanguage("de");
    await flush();
    chunks.de.arrive();
    long.de.arrive();
    await switched;
    arrive();
    await expect(opened).resolves.toEqual({ module: { sheet: "about" }, texts: deLong });
  });

  it("the sheet's chunk reloading while its long texts fail: nothing, no note before the reload", async () => {
    const { i18n, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { withLongTexts } = await import("./long-texts.ts");
    const opened = withLongTexts(() => Promise.resolve(undefined), i18n.getLanguage)();
    await flush();
    long.en.fail();
    await expect(opened).resolves.toBeUndefined();
  });

  it("the long texts reloading while the sheet's chunk fails: nothing either", async () => {
    const { i18n, long } = await start("/");
    await i18n.initI18n({ announce: () => undefined });
    const { withLongTexts } = await import("./long-texts.ts");
    const opened = withLongTexts(() => Promise.reject(new Error("Failed to fetch dynamically imported module: help.js")), i18n.getLanguage)();
    await flush();
    long.en.vanish();
    await expect(opened).resolves.toBeUndefined();
  });
});
