/**
 * i18n (app-shell → i18n): i18next with typed keys. English is the default and the fallback, and the only language
 * in Home's bundle; each other language of app.config `languages` is a chunk of its own (dictionary + app texts,
 * generated/locales.ts), loaded when it is shown — its page preloads it, so it costs no extra round trip (languages
 * PLAN G-07). The address decides (docs/languages/SPEC.md §3): `/bg/` shows Bulgarian, the app's own address
 * English. Only at the app's own address a choice saved in Settings (pref "lang") or an old `?lang=xx` link counts,
 * and the address then moves to that language's. No browser auto-detect (Moni's decision 2026-11-05). Each
 * language's page carries its own static HTML (SEO, no-JS); the same `data-i18n` / `data-i18n-aria-label`
 * attributes translate it here when the language changes. The long app texts (FAQ, Help's texts …) are in no
 * language's first load (long-texts.ts): a change of language waits for them too, so the page changes in one step — a
 * saved choice at the app's address fetches two chunks (the language's and its long texts), a language's own page one.
 * The long texts of a change are optional chunks: one that fails keeps the page whole as it was, never reloads it.
 */
import i18next from "i18next";
import { LANGUAGE_NAMES, app, englishText, isBetaLanguage, policyPageLanguage, type FirstLoadText } from "../config.ts";
import { en, languagePacks } from "../generated/locales.ts";
import { prefs } from "../storage/index.ts";
import { langOfPath, pathOfLang } from "./address.ts";
import { bringLongTexts, longTextsIfLoaded } from "./long-texts.ts";
import { loadPack, type PackLoader } from "./pack.ts";
import { markLongTextsLanguage, translateStatic } from "./static.ts";
import type { enPage } from "./en.ts";

/** Deep "string" version of the English dictionary — the type every other language must satisfy. */
type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof en>;
/** The words only the build writes (en.ts `enPage`), in the shape every other language must give them. */
export type PageMessages = Widen<typeof enPage>;
export type Lang = AppConfigLang;
type AppConfigLang = (typeof app.languages)[number];

/** How a language request ended: on show, kept the language before it (its chunk failed), overtaken by a newer request, or the page reloads. */
export type LanguageOutcome = "shown" | "failed" | "superseded" | "reloading";

/** What the app gives i18n at the start. */
export interface I18nOptions {
  /** Says a language that could not be loaded out loud, once per request (main.ts: a toast). */
  readonly announce: (message: string) => void;
}

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}

/** Each language on show but English: the import of its chunk. */
const loaders: Readonly<Partial<Record<Lang, PackLoader>>> = languagePacks;
/** The first-load app texts of every language whose words are in: English from the start, another once its chunk arrived. */
const texts = new Map<Lang, FirstLoadText>([["en", englishText]]);
/** The language of the page's long static texts (FAQ …): the address's at the start (the build's page), then the last put in. */
let staticLongLang: Lang = "en";
let announce: I18nOptions["announce"] = () => undefined;
/** Numbers the language requests: only the newest one is shown, so a quick second choice wins over a slow first. */
let requests = 0;

const supported = (v: string | null | undefined): v is Lang => !!v && (app.languages as readonly string[]).includes(v);

function pick(): Lang {
  const here = langOfPath(location.pathname, app.basePath, app.languages);
  if (here !== null) return here; // a language's own address always shows that language
  const fromUrl = new URLSearchParams(location.search).get("lang");
  if (supported(fromUrl)) return fromUrl;
  const saved = prefs.get<string | null>("lang", null);
  return supported(saved) ? saved : "en";
}

/**
 * Puts the address of `lang` in the address bar, without a load: the same app runs at every
 * language's address. The screen (`#/…`) and other parameters stay; `?lang=` has done its work.
 */
function showAddress(lang: Lang): void {
  const path = pathOfLang(lang, app.basePath, app.languages);
  const query = new URLSearchParams(location.search);
  query.delete("lang");
  const search = query.size > 0 ? `?${query.toString()}` : "";
  if (path === location.pathname && search === location.search) return;
  history.replaceState(history.state, "", `${path}${search}${location.hash}`);
}

/**
 * Starts i18n: English at once (synchronous, so the error screen speaks from here on), then the language on show.
 * @param options - how a failed language is announced
 * @returns resolves when the language on show is drawn — after its chunk arrived, or in English when it failed
 */
export function initI18n(options: I18nOptions): Promise<LanguageOutcome> {
  announce = options.announce;
  staticLongLang = langOfPath(location.pathname, app.basePath, app.languages) ?? "en";
  void i18next.init({
    lng: "en",
    fallbackLng: "en",
    supportedLngs: [...app.languages],
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false }, // the DOM is built with textContent only — never innerHTML
    initAsync: false,
  });
  watchLanguageLinks();
  // Back and Forward reach entries written before a switch, with the other language's address: no page
  // loads there, so the language on show stays and the entry's address is put right.
  addEventListener("popstate", () => { showAddress(getLanguage()); });
  return showLanguage(pick(), false);
}

export const t = i18next.t.bind(i18next);
export const getLanguage = (): Lang => (supported(i18next.language) ? i18next.language : "en");
/** The first-load app texts (tagline, tab title tail) in the current language; the long ones are in long-texts.ts. */
export const text = (): FirstLoadText => texts.get(getLanguage()) ?? englishText;
/** The app's address in the language on show, absolute: what "Share app" sends. */
export const languageUrl = (): string => new URL(pathOfLang(getLanguage(), app.basePath, app.languages), app.url).href;

/**
 * Switches language once its words are in: remembers it, moves to its address, re-translates static HTML and
 * notifies the app (`i18n:change`). A failed chunk keeps the language on show and is announced.
 * @param lang - the language a person chose
 */
export function setLanguage(lang: Lang): Promise<LanguageOutcome> {
  return showLanguage(lang, true);
}

/**
 * Brings a language's words in and shows it, unless a newer request came meanwhile.
 * @param lang - the language asked for
 * @param isChoice - a person's choice (remembered, `i18n:change`), not the start
 */
async function showLanguage(lang: Lang, isChoice: boolean): Promise<LanguageOutcome> {
  requests += 1;
  const request = requests;
  const words = await bringWords(lang);
  if (request !== requests) return "superseded";
  if (words === "failed") return showFailure(lang, isChoice, request);
  if (words !== "ready") return words;
  void i18next.changeLanguage(lang); // its words are in: i18next switches synchronously
  if (isChoice && lang === "en") prefs.remove("lang");
  else if (isChoice) prefs.set("lang", lang);
  showAddress(lang);
  applyStatic();
  if (isChoice) document.dispatchEvent(new CustomEvent("i18n:change", { detail: lang }));
  return "shown";
}

/**
 * Keeps the language on show after a language's words failed, and says so — unless a newer request came meanwhile or
 * the page reloads. The address and the saved choice stay, so the next load tries again.
 * @param lang - the language that failed
 * @param isChoice - a person's choice, not the start
 * @param request - the number of the failed request
 */
async function showFailure(lang: Lang, isChoice: boolean, request: number): Promise<LanguageOutcome> {
  // At the start the page's static words may be the failed language's (its own page): English replaces them, the long
  // ones once English's are in (else they stay, marked with their language).
  if (!isChoice && staticLongLang !== "en") {
    const english = await bringLongTexts("en", "optional");
    if (english.status === "reloading") return "reloading";
    if (request !== requests) return "superseded";
  }
  if (!isChoice) applyStatic();
  announce(t("shell.language.loadFailed", { language: LANGUAGE_NAMES[lang], current: LANGUAGE_NAMES[getLanguage()] }));
  return "failed";
}

type Words = "ready" | "failed" | "reloading";

/**
 * Makes a language's words available: its dictionary and, unless the page's long static texts are in it already, its
 * long texts — both before anything changes, so a switch never shows half of the page in each language. The dictionary
 * heals like every lazy part (a chunk a deploy replaced reloads the page once); the long texts are optional (long-texts.ts).
 */
async function bringWords(lang: Lang): Promise<Words> {
  const [pack, long] = await Promise.all([bringPack(lang), staticLongLang === lang ? null : bringLongTexts(lang, "optional")]);
  const parts = [pack, long === null || long.status === "loaded" ? "ready" : long.status];
  if (parts.includes("reloading")) return "reloading";
  return parts.every((part) => part === "ready") ? "ready" : "failed";
}

/** Makes a language's dictionary available: at once for English and a language already loaded, else from its chunk. */
async function bringPack(lang: Lang): Promise<Words> {
  if (texts.has(lang)) return "ready";
  const loader = loaders[lang];
  // because generate.ts writes a loader for every language on show but English: none means a stale generated folder
  if (loader === undefined) return "failed";
  const load = await loadPack(loader);
  if (load.status === "reloading") return "reloading";
  if (load.status === "failed") {
    console.error(`${load.code}: ${lang} — ${load.message}`); // for the report dialog's details
    return "failed";
  }
  i18next.addResourceBundle(lang, "translation", load.value.messages);
  texts.set(lang, load.value.texts);
  return "ready";
}

/**
 * Translates the static shell (i18n/static.ts) into the language on show; its long texts only when they are in
 * another language and this one's are in (they are loaded first: {@link bringWords}).
 */
function applyStatic(): void {
  const vars = { name: app.name };
  const lang = getLanguage();
  const longText = staticLongLang === lang ? undefined : longTextsIfLoaded(lang);
  translateStatic(document, document, { lang, text: text(), longText, t: (key) => t(key as never, vars), home: pathOfLang(lang, app.basePath, app.languages), toolPages: app.toolPages, isBeta: isBetaLanguage(app, lang), policyLang: policyPageLanguage(app, lang) });
  if (longText !== undefined) staticLongLang = lang;
  // The page of a game played online is one for all languages: it is told which one to speak, else it would take the
  // browser's. Only here, in the browser: no address with `?lang=` stands in the static page.
  document.querySelectorAll<HTMLAnchorElement>("a[data-join-game]").forEach((link) => { link.search = `?lang=${lang}`; });
  // Long texts left in another language (both chunks failed at the start) say which, for a screen reader's voice.
  markLongTextsLanguage(document, staticLongLang === lang ? undefined : staticLongLang);
}

/**
 * The language list (footer): real links to each language's address for crawlers and no-JS; a click
 * switches in place, like Settings, and is remembered.
 */
function watchLanguageLinks(): void {
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLElement>("a[data-lang]") : null;
    const lang = link?.dataset["lang"];
    if (!supported(lang) || event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // a new tab is a real visit
    event.preventDefault();
    void setLanguage(lang);
  });
}
