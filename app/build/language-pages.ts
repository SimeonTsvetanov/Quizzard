/**
 * The app's page and web app manifest in each language but the first (docs/languages/SPEC.md §2):
 * `bg/index.html` is the built `index.html` with the language's words in the markup and in the head,
 * so a crawler and a browser without JavaScript read Bulgarian at `/bg/`. The body is translated by
 * the same function the browser runs (src/i18n/static.ts); only the head is written here.
 */
import i18next from "i18next";
import { JSDOM } from "jsdom";
import { isBetaLanguage, pageTitle, policyPageLanguage, textsOf, type AppConfig, type AppLang } from "../../app.config.ts";
import { languagePath, languageUrl, ogImageUrl, ogLocale, structuredData } from "../../scripts/seo.ts";
import { translateStatic } from "../src/i18n/static.ts";
import { pointFirstStepPicture } from "./first-step-picture.ts";

/** A language's dictionary: nested keys → texts (src/i18n/<lang>.ts). */
export interface Dictionary { readonly [key: string]: string | Dictionary }

/**
 * Returns a language's whole dictionary for its page: the app's words plus those only the build writes
 * (src/i18n/<lang>.ts `<lang>Page`, kept out of the language's chunk — languages PLAN G-07). Both share the `shell.` keys.
 * @param messages - the dictionary the app loads
 * @param page - the build-only words
 */
export function withPageTexts(messages: Dictionary, page: Dictionary): Dictionary {
  const merged: Record<string, string | Dictionary> = { ...messages };
  for (const [key, value] of Object.entries(page)) {
    const own = merged[key];
    merged[key] = typeof value === "object" && typeof own === "object" ? withPageTexts(own, value) : value;
  }
  return merged;
}

/** The fields of the built manifest that a language's copy changes. */
interface Manifest {
  readonly [field: string]: unknown;
  readonly icons?: readonly { readonly src: string }[];
  readonly screenshots?: readonly { readonly src: string; readonly form_factor?: string }[];
  readonly shortcuts?: readonly { readonly name: string; readonly url: string; readonly icons?: readonly { readonly src: string }[] }[];
}

/** Returns the dictionary lookup of one language; `{{name}}` is the app's name. */
function translator(app: AppConfig, lang: AppLang, dictionary: Dictionary): (key: string, vars?: Readonly<Record<string, string>>) => string {
  const i18n = i18next.createInstance();
  // because `initAsync: false` makes init synchronous: the promise is already settled
  void i18n.init({ lng: lang, resources: { [lang]: { translation: dictionary } }, interpolation: { escapeValue: false }, initAsync: false });
  // because the app types `t`'s keys from the English dictionary (src/i18n/index.ts) and these keys come from markup attributes
  const translate = i18n.t.bind(i18n) as unknown as (key: string, options: Readonly<Record<string, string>>) => string;
  return (key, vars = {}) => translate(key, { name: app.name, ...vars });
}

/**
 * Returns the app's page in `lang`.
 * @param html - the built page of the first language (every asset address already absolute)
 * @param app - the app; its `l10n` holds the language's app texts
 * @param lang - a language of `app.languages` other than the first
 * @param dictionary - the language's UI dictionary with its build-only words ({@link withPageTexts})
 * @param preload - addresses of the language's own chunk and its imports (languages PLAN G-07): each gets a
 * `<link rel="modulepreload">` after the app's script, so its words load with the app and never after it
 * @throws {@link Error} `LANGUAGE_PAGE` when the page lacks a head tag this function fills
 */
export function languagePage(html: string, app: AppConfig, lang: AppLang, dictionary: Dictionary, preload: readonly string[] = []): string {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const t = translator(app, lang, dictionary);
  const text = textsOf(app, lang);
  // Also the header's name and the tool links: this language's Home and tool pages; and the policy links' language.
  const policyLang = policyPageLanguage(app, lang);
  translateStatic(doc, doc, { lang, text, longText: text, t, home: `${app.basePath}${languagePath(app, lang)}`, toolPages: app.toolPages, isBeta: isBetaLanguage(app, lang), policyLang });
  // Home's eager picture in this language: the build's job, so Home gets no script for it.
  pointFirstStepPicture(doc, lang, app.languages[0] ?? "en");

  const one = (selector: string): Element => {
    const found = doc.head.querySelector(selector);
    if (found === null) throw new Error(`LANGUAGE_PAGE: index.html has no ${selector} — the ${lang} page cannot be written.`);
    return found;
  };
  const content = (selector: string, value: string): void => { one(selector).setAttribute("content", value); };
  const title = pageTitle(app, lang);
  const url = languageUrl(app, lang);
  // This language's own share picture (scripts/share-cards.ts): the logo, the name and this language's tagline.
  const imageAlt = t("shell.ogImageAlt", { tagline: text.tagline });
  doc.title = title;
  content('meta[name="description"]', text.description);
  one('link[rel="canonical"]').setAttribute("href", url);
  content('meta[property="og:title"]', title);
  content('meta[property="og:description"]', text.description);
  content('meta[property="og:url"]', url);
  content('meta[property="og:locale"]', ogLocale(lang));
  content('meta[property="og:image"]', ogImageUrl(app, lang));
  content('meta[property="og:image:alt"]', imageAlt);
  content('meta[name="twitter:image:alt"]', imageAlt);
  // The other languages' locales, in the order of app.languages: as many tags as the first page has.
  const others = app.languages.filter((l) => l !== lang);
  doc.head.querySelectorAll('meta[property="og:locale:alternate"]').forEach((meta, i) => {
    const other = others[i];
    if (other) meta.setAttribute("content", ogLocale(other));
  });
  one('script[type="application/ld+json"]').textContent = JSON.stringify(structuredData(app, lang)).replace(/</g, "\\u003c"); // never "</script>" inside the block
  // This language's manifest: the installed app then starts at this language's address.
  const manifest = one('link[rel="manifest"]');
  manifest.setAttribute("href", `${app.basePath}${languagePath(app, lang)}${(manifest.getAttribute("href") ?? "").split("/").pop() ?? ""}`);
  if (preload.length > 0) preloadAfter(one('script[type="module"]'), preload);
  return dom.serialize();
}

/** Puts a `modulepreload` link per address right after the app's script, with the same CORS mode, so the browser reuses the fetch. */
function preloadAfter(script: Element, addresses: readonly string[]): void {
  const links = addresses.map((href) => {
    const link = script.ownerDocument.createElement("link");
    link.setAttribute("rel", "modulepreload");
    const crossOrigin = script.getAttribute("crossorigin");
    if (crossOrigin !== null) link.setAttribute("crossorigin", crossOrigin);
    link.setAttribute("href", href);
    return link;
  });
  script.after(...links);
}

/**
 * Returns the web app manifest of `lang`: the same app (`id`, `scope`, icons) that starts at the
 * language's address, with its description, shortcut names and picture labels in that language.
 * @param json - the built manifest of the first language
 * @param app - the app
 * @param lang - a language of `app.languages` other than the first
 * @param dictionary - the language's UI dictionary with its build-only words ({@link withPageTexts})
 */
export function languageManifest(json: string, app: AppConfig, lang: AppLang, dictionary: Dictionary): string {
  const manifest = JSON.parse(json) as Manifest;
  const t = translator(app, lang, dictionary);
  const text = textsOf(app, lang);
  const folder = `${app.basePath}${languagePath(app, lang)}`;
  // A manifest resolves addresses against its own: from `bg/` every file of the app needs its full path.
  const rooted = (src: string): string => (/^(?:[a-z]+:|\/)/i.test(src) ? src : `${app.basePath}${src}`);
  const toolName = (shortcutUrl: string, name: string): string => {
    const route = shortcutUrl.slice(shortcutUrl.indexOf("#"));
    const index = app.help.features.findIndex((f) => f.route === route);
    return text.help.features[index]?.name ?? name;
  };
  return JSON.stringify({
    ...manifest,
    lang,
    description: text.description,
    start_url: folder,
    ...(manifest.icons ? { icons: manifest.icons.map((icon) => ({ ...icon, src: rooted(icon.src) })) } : {}),
    ...(manifest.screenshots
      ? { screenshots: manifest.screenshots.map((shot) => ({ ...shot, src: rooted(shot.src), label: t(shot.form_factor === "wide" ? "shell.screenshot.wide" : "shell.screenshot.narrow") })) }
      : {}),
    ...(manifest.shortcuts
      ? {
        shortcuts: manifest.shortcuts.map((shortcut) => ({
          ...shortcut,
          name: toolName(shortcut.url, shortcut.name),
          // "/#/teams" → "/bg/#/teams"
          url: shortcut.url.startsWith(`${app.basePath}#`) ? `${folder}${shortcut.url.slice(app.basePath.length)}` : shortcut.url,
          ...(shortcut.icons ? { icons: shortcut.icons.map((icon) => ({ ...icon, src: rooted(icon.src) })) } : {}),
        })),
      }
      : {}),
  });
}
