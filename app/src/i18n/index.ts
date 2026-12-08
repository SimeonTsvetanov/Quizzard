/**
 * i18n (app-shell → i18n): i18next with typed keys. English is the default and the
 * fallback; other languages come only from app.config `languages` (generated/locales.ts).
 * The address decides (docs/languages/SPEC.md §3): `/bg/` shows Bulgarian, the app's own address
 * English. Only at the app's own address a choice saved in Settings (pref "lang") or an old
 * `?lang=xx` link counts, and the address then moves to that language's. No browser auto-detect
 * (Moni's decision 2026-11-05). Each language's page carries its own static HTML (SEO, no-JS); the
 * same `data-i18n` / `data-i18n-aria-label` attributes translate it here when the language changes.
 */
import i18next from "i18next";
import { app, appText, LANGUAGE_NAMES, type AppText } from "../config.ts";
import { resources } from "../generated/locales.ts";
import { prefs } from "../storage/index.ts";
import { langOfPath, pathOfLang } from "./address.ts";
import type { en } from "./en.ts";
import { translateStatic } from "./static.ts";

/** Deep "string" version of the English dictionary — the type every other language must satisfy. */
type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof en>;
export type Lang = AppConfigLang;
type AppConfigLang = (typeof app.languages)[number];

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}

/** Native names — never translated (a user must find their own language). */
export const LANG_NAMES: Readonly<Record<Lang, string>> = LANGUAGE_NAMES;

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

/** Synchronous (all bundles are in the build) so even the error screen is translated. */
export function initI18n(): void {
  const lng = pick();
  void i18next.init({
    lng,
    fallbackLng: "en",
    supportedLngs: [...app.languages],
    resources: Object.fromEntries(Object.entries(resources).map(([k, v]) => [k, { translation: v }])),
    interpolation: { escapeValue: false }, // the DOM is built with textContent only — never innerHTML
    initAsync: false,
  });
  showAddress(lng); // a saved choice or `?lang=` opened at the app's own address
  applyStatic();
  watchLanguageLinks();
  // Back and Forward reach entries written before a switch, with the other language's address: no page
  // loads there, so the language on show stays and the entry's address is put right.
  addEventListener("popstate", () => { showAddress(getLanguage()); });
}

export const t = i18next.t.bind(i18next);
export const getLanguage = (): Lang => (supported(i18next.language) ? i18next.language : "en");
/** App texts from app.config (tagline, help, FAQ …) in the current language. */
export const text = (): AppText => appText(getLanguage());
/** The app's address in the language on show, absolute: what "Share app" sends. */
export const languageUrl = (): string => new URL(pathOfLang(getLanguage(), app.basePath, app.languages), app.url).href;

/** Switches language, remembers it, moves to its address, re-translates static HTML and notifies the app (`i18n:change`). */
export function setLanguage(lang: Lang): void {
  if (lang === "en") prefs.remove("lang");
  else prefs.set("lang", lang);
  void i18next.changeLanguage(lang);
  showAddress(lang);
  applyStatic();
  document.dispatchEvent(new CustomEvent("i18n:change", { detail: lang }));
}

/** Translates the static shell (i18n/static.ts) into the language on show. */
export function applyStatic(root: ParentNode = document): void {
  const vars = { name: app.name };
  const lang = getLanguage();
  translateStatic(document, root, { lang, text: text(), t: (key) => t(key as never, vars), home: pathOfLang(lang, app.basePath, app.languages), toolPages: app.toolPages });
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
    setLanguage(lang);
  });
}
