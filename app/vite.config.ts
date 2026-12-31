import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type Rolldown } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { app as config, languageChoiceName, pageTitle, roomsSources, type AppConfig, type AppLang } from "../app.config.ts";
import { visitsTag, withVisitsCsp } from "../scripts/visits.ts";
import { OG_IMAGE, alternateLinks, escapeHtml, fillHeadLine, languagePath, ogImageUrl, ogLocale, ogLocaleAlternates, originTrialTag, siteVerificationTag, structuredData } from "../scripts/seo.ts";
import { shareCardGlobIgnores, toolPageGlobIgnores } from "../scripts/precache.ts";
import { agentGlobIgnores } from "../scripts/precache-agent.ts";
import { onlineHostGlobIgnores } from "../scripts/precache-online.ts";
import { homeCard, shareCardAlt } from "../scripts/share-cards.ts";
import { withLanguagesFilled } from "../scripts/languages-phrase.ts";
import { SHARE_TARGET_FILE, SHARE_TARGET_PATH, shareTargetScript } from "../scripts/share-target.ts";
import { SW_HANDOVER_FILE, swHandoverScript } from "../scripts/sw-handover.ts";
import { vitePreset as teamsPreset } from "@simeonts/teamsync-random-team-generator-miniapp/vite-preset";
import { vitePreset as scoresPreset } from "gg-counter-miniapp/vite-preset";
import { vitePreset as sheetPreset } from "@simeonts/quizzard-sheet-miniapp/vite-preset";
import { vitePreset as quizPreset } from "@simeonts/quizzard-quiz-miniapp/vite-preset";
import { languageManifest, languagePage, withPageTexts, type Dictionary } from "./build/language-pages.ts";
import { mergeMiniAppPresets, type MiniAppPackage, type ShellStyles } from "./build/miniapp-presets.ts";
import { languagePackFile } from "../scripts/shell-config.ts";
import { languagePacks } from "./src/generated/locales.ts";
import { pageTexts } from "./src/generated/page-texts.ts";

// The language lists of the texts ({languages}) filled from app.languages + betaLanguages (scripts/languages-phrase.ts).
const app: AppConfig = withLanguagesFilled(config);

// The site's path from app.config ("/" on its own domain; never derived from the id); dev, build and preview use it.
const BASE = app.basePath;

const fromHere = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** The web app manifest's file name (each language's copy keeps it in its folder). */
const MANIFEST_FILE = "manifest.json";

/**
 * Mini-app packages and their folders; their CSS is scoped at build time (PLAN §1.3) and checked
 * against the shell's tokens. They live in this repo under `miniapps/` (DECISIONS 2026-11-23).
 */
/** The quiz creator's package: also built into the /mascots playground page (vite.mascots.config.ts). */
export const QUIZ_PACKAGE: MiniAppPackage = { preset: quizPreset, root: fromHere("../miniapps/quiz/packages/miniapp") };

const MINIAPP_PACKAGES: readonly MiniAppPackage[] = [
  { preset: teamsPreset, root: fromHere("../miniapps/teams/packages/miniapp") },
  { preset: scoresPreset, root: fromHere("../miniapps/scores/packages/miniapp") },
  { preset: sheetPreset, root: fromHere("../miniapps/sheet/packages/miniapp") },
  QUIZ_PACKAGE,
];

/** The shell's stylesheets (global names) and token files (what mini-app CSS may use), for the mini-app CSS plugin. */
export const SHELL_STYLES: ShellStyles = {
  paths: [fromHere("./src/styles"), fromHere("../design/tokens.css"), fromHere("./src/generated/accent.css")],
  tokenFiles: [fromHere("../design/tokens.css"), fromHere("./src/generated/accent.css")],
  projectRoot: fromHere(".."),
};

const miniApps = mergeMiniAppPresets(MINIAPP_PACKAGES, SHELL_STYLES);

/** A shortcut's own 96 px icon (scripts/generate.ts makes one per mini-app), else the app's. */
const shortcutIcon = (url: string): string => {
  const file = `shortcut-${url.split("#/")[1] ?? ""}-96x96.png`;
  return existsSync(new URL(`./public/${file}`, import.meta.url)) ? file : "pwa-96x96.png";
};

/**
 * Points the tab icon at the small mark (public/favicon.svg, favicon-48x48.png): the assets generator
 * links the full wizard (favicon.ico, logo.svg), which is a blur at 16 px. Runs after it.
 */
function smallMarkIcon(): Plugin {
  const swap = (html: string): string => html
    .replace(/<link rel="icon" href="[^"]*favicon\.ico"[^>]*>/, `<link rel="icon" href="${BASE}favicon-48x48.png" sizes="48x48" type="image/png">`)
    .replace(/<link rel="icon" href="[^"]*logo\.svg"[^>]*>/, `<link rel="icon" href="${BASE}favicon.svg" sizes="any" type="image/svg+xml">`);
  let outDirectory = "";
  return {
    name: "quizzard-small-mark-icon",
    apply: "build",
    enforce: "post",
    configResolved(resolved) { outDirectory = resolve(resolved.root, resolved.build.outDir); },
    // The generator writes its links when the bundle is written, after every HTML transform: the built
    // page is patched once it is on disk (before the service worker hashes it — this plugin is listed first).
    writeBundle() {
      const file = join(outDirectory, "index.html");
      if (existsSync(file)) writeFileSync(file, swap(readFileSync(file, "utf8")));
    },
  };
}

// Manifest screenshots for the richer install dialog (Chrome/Edge) — made by `pnpm screenshots`
// (tests/screenshots) before a release and committed; skipped until they exist.
const shot = (file: string, sizes: string, formFactor: "narrow" | "wide", label: string) =>
  existsSync(new URL(`./public/screenshots/${file}`, import.meta.url)) ? [{ src: `screenshots/${file}`, sizes, type: "image/png", form_factor: formFactor, label }] : [];
const screenshots = [
  ...shot("narrow.png", "780x1688", "narrow", `${app.name} on a phone`),
  ...shot("wide.png", "1280x800", "wide", `${app.name} on a computer`),
];

/**
 * Fills %APP_*% placeholders, the head tags and the JSON-LD block in index.html from app.config.ts (seo-geo §2–§5).
 * @param page - "app" widens connect-src with the feedback webhook and app.csp.connect; "mascots" (the unlisted
 *   playground, which sends nothing) keeps connect-src 'self'; "join" (the phone page of "Play online", online
 *   ARCHITECTURE §7) adds only the room server, over https and wss, from app.config `online.rooms`
 */
export function appHtml(page: "app" | "mascots" | "join" = "app"): Plugin {
  const verification = siteVerificationTag(app);
  const origin = (u: string | null | undefined): string => (u ? new URL(u).origin : "");
  const sources: Readonly<Record<typeof page, readonly string[]>> = {
    app: ["'self'", origin(app.feedback.webhook), ...(app.csp?.connect ?? [])],
    mascots: ["'self'"],
    join: ["'self'", ...roomsSources(config.online.rooms)],
  };
  const connect = sources[page].filter(Boolean).join(" ");
  // One address per language (docs/languages/SPEC.md): this page is the first language's; languagePages()
  // writes the others from it. Every version lists all of them (hreflang) and names the footer's language list.
  const first = app.languages[0] ?? "en";
  const alternateTags = alternateLinks(app);
  const localeAlternates = ogLocaleAlternates(app, first);
  const languageLinks = app.languages.length > 1
    ? `<nav class="languages" aria-label="Language" data-i18n-aria-label="shell.language.label">${app.languages
      .map((lang) => `<a href="${BASE}${languagePath(app, lang)}" hreflang="${lang}" lang="${lang}" data-lang="${lang}"${lang === first ? ' aria-current="true"' : ""}>${escapeHtml(languageChoiceName(app, lang))}</a>`)
      .join(" · ")}</nav>`
    : "";
  // Each tool's own page in the first language; the language pages and a switch in place rewrite label and address
  // (src/i18n/static.ts). A no-break space before each "·", so a wrapped line never starts with one.
  const toolLinks = app.toolPages
    .map((p) => `<a href="${BASE}${languagePath(app, first)}${p.slug}/" data-tool-page="${p.slug}">${escapeHtml(p.label[first])}</a>`)
    .join("&nbsp;· ");
  return {
    name: "forge-app-html",
    transformIndexHtml(html, ctx) {
      // Vite's dev server injects inline <style> tags; allow them ONLY in dev. Production keeps style-src 'self'.
      const dev = ctx.server !== undefined;
      // Replacer functions everywhere config text goes in: "$&", "$'" in a string would be expanded.
      // Chrome's WebMCP origin trial (docs/agents/PLAN.md §0): one meta tag while app.config holds a token, nothing otherwise.
      const filled = fillHeadLine(html, "%APP_ORIGIN_TRIAL%", originTrialTag(app))
        .replace("style-src 'self'", dev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'")
        // Least privilege: WebAssembly compilation only for apps that ship .wasm (security §1).
        .replace("script-src 'self'", () => (app.csp?.wasm ? "script-src 'self' 'wasm-unsafe-eval'" : "script-src 'self'"))
        // The wordmark (splash, Home, footer): the name letter by letter, each letter a span the CSS animates (wordmark.css).
        .replaceAll("%APP_WORDMARK%", () => Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(app.name), ({ segment }) => `<span>${escapeHtml(segment)}</span>`).join(""))
        .replaceAll("%APP_PAGE_TITLE%", () => escapeHtml(pageTitle(app, first)))
        .replaceAll("%APP_TOOL_LINKS%", () => toolLinks)
        .replaceAll("%APP_NAME%", () => escapeHtml(app.name))
        .replaceAll("%APP_TAGLINE%", () => escapeHtml(app.tagline))
        .replaceAll("%APP_DESCRIPTION%", () => escapeHtml(app.description))
        .replaceAll("%APP_ABOUT%", () => escapeHtml(app.about))
        .replaceAll("%APP_URL%", () => app.url)
        .replaceAll("%APP_REPO%", () => app.repo)
        .replaceAll("%APP_OG_IMAGE_ALT%", () => escapeHtml(shareCardAlt(homeCard(app, first))))
        .replaceAll("%OG_IMAGE_WIDTH%", () => String(OG_IMAGE.width))
        .replaceAll("%OG_IMAGE_HEIGHT%", () => String(OG_IMAGE.height))
        .replaceAll("%OG_IMAGE_TYPE%", () => OG_IMAGE.type)
        .replaceAll("%OG_IMAGE_URL%", () => ogImageUrl(app, first))
        .replace(/^ *%APP_SITE_VERIFICATION%\n/m, () => verification ? `    ${verification}\n` : "") // no empty line when unset
        .replace(/^ *%APP_ALTERNATES%\n/m, () => alternateTags ? `    ${alternateTags}\n` : "")
        .replace(/^ *%APP_OG_LOCALE_ALTERNATES%\n/m, () => localeAlternates ? `    ${localeAlternates}\n` : "")
        .replace(/^ *%APP_LANGUAGE_LINKS%\n/m, () => languageLinks ? `      ${languageLinks}\n` : "")
        .replaceAll("%APP_OG_LOCALE%", () => ogLocale(first))
        .replaceAll("%APP_MORE_TOOLS%", () => app.moreTools.replaceAll("&", "&amp;"))
        .replaceAll("%APP_LANG%", () => app.languages[0] ?? "en")
        .replaceAll("%APP_VERSION%", () => escapeHtml(app.version)) // no-JS footer too; = package.json (generate.ts checks)
        .replaceAll("%BUILD_YEAR%", () => String(new Date().getFullYear()))
        .replace("%APP_JSONLD%", () => JSON.stringify(structuredData(app)).replace(/</g, "\\u003c")) // never "</script>" inside the block
        .replace("connect-src 'self'", () => `connect-src ${connect}`)
        .replace("%APP_TOOLS_LIST%", () => app.help.features.map((f) => `<li><strong>${escapeHtml(f.name)}</strong>: ${escapeHtml(f.text)}</li>`).join(""))
        .replace("%APP_FAQ%", () => app.faq.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join(""))
        // Addresses from the app's path, not the page's: the same markup is served at `/bg/`, and the app
        // moves between the languages' addresses without a load (src/i18n/index.ts).
        .replace(/\b(href|src)="\.\//g, (_match, attribute: string) => `${attribute}="${BASE}`);
      // Anonymous visit counting: the app's pages only, never /join or /mascots (scripts/visits.ts).
      return page === "app" ? withVisitsCsp(fillHeadLine(filled, "%APP_VISITS%", visitsTag(app)), app) : filled;
    },
  };
}

/** The shell's language chunks (generated/locales.ts): every language on show but the first, by language. */
const packLoaders: Readonly<Partial<Record<AppLang, () => Promise<{ readonly pack: { readonly messages: Dictionary } }>>>> = languagePacks;
/** The words only the build writes (generated/page-texts.ts), by language: never in a chunk. */
const buildTexts: Readonly<Partial<Record<AppLang, Dictionary>>> = pageTexts;

/**
 * Returns a language's shell dictionary for its page: the words of the same chunk module the app loads, plus those only
 * the build writes.
 * @throws {@link Error} when generated/locales.ts or page-texts.ts lacks the language (run pnpm generate)
 */
async function dictionaryOf(lang: AppLang): Promise<Dictionary> {
  const load = packLoaders[lang];
  const page = buildTexts[lang];
  if (load === undefined || page === undefined) throw new Error(`language pages: ${lang} is not in src/generated/ — run pnpm generate`);
  return withPageTexts((await load()).pack.messages, page);
}

/**
 * Returns the built files a language's page preloads (languages PLAN G-07): its chunk (src/generated/language-<lang>.ts)
 * and every chunk that one imports, as addresses below the base path.
 * @throws {@link Error} when the build has no chunk for the language
 */
function languageChunkAddresses(bundle: Rolldown.OutputBundle, lang: AppLang): readonly string[] {
  const module = fromHere(`./src/generated/${languagePackFile(lang)}`);
  const chunk = Object.values(bundle).find((item) => item.type === "chunk" && item.facadeModuleId === module);
  if (chunk?.type !== "chunk") throw new Error(`language pages: the build has no chunk of src/generated/${languagePackFile(lang)}`);
  return [chunk.fileName, ...chunk.imports].map((file) => `${BASE}${file}`);
}

/**
 * Writes the page and the manifest of every language but the first into its folder (`bg/index.html`,
 * `bg/manifest.json`) from the built ones (build/language-pages.ts); each page preloads its own language's chunk.
 * Listed after the plugins that finish `index.html` on disk; the service worker is made later (closeBundle) and
 * precaches them.
 */
function languagePages(): Plugin {
  let outDirectory = "";
  return {
    name: "quizzard-language-pages",
    apply: "build",
    enforce: "post",
    configResolved(resolved) { outDirectory = resolve(resolved.root, resolved.build.outDir); },
    async writeBundle(_options, bundle) {
      const page = join(outDirectory, "index.html");
      if (!existsSync(page)) return; // a build without the app's page (the mascots playground)
      const html = readFileSync(page, "utf8");
      const manifest = join(outDirectory, MANIFEST_FILE);
      for (const lang of app.languages.slice(1)) {
        const dictionary = await dictionaryOf(lang);
        const folder = join(outDirectory, lang);
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "index.html"), languagePage(html, app, lang, dictionary, languageChunkAddresses(bundle, lang)));
        if (existsSync(manifest)) writeFileSync(join(folder, MANIFEST_FILE), languageManifest(readFileSync(manifest, "utf8"), app, lang, dictionary));
      }
    },
  };
}

/**
 * Makes `vite preview` answer like GitHub Pages: an unknown path gets 404.html with status 404
 * instead of Vite's index.html fallback, so e2e sees production's online behaviour (pwa §4, §9).
 */
function pagesNotFound(): Plugin {
  return {
    name: "forge-pages-404",
    configurePreviewServer(server) {
      const dist = resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
        if (!path.startsWith(BASE)) { next(); return; }
        const file = join(dist, path.slice(BASE.length));
        // As Pages: a folder asked for without its slash (quizmage.com/join, the address of every room) is sent to it.
        if (!path.endsWith("/") && existsSync(join(file, "index.html"))) {
          res.statusCode = 301;
          res.setHeader("location", `${path}/${new URL(req.url ?? "/", "http://x").search}`);
          res.end();
          return;
        }
        if (existsSync(file) && (!statSync(file).isDirectory() || existsSync(join(file, "index.html")))) { next(); return; }
        res.statusCode = 404;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(readFileSync(join(dist, "404.html")));
      });
    },
  };
}

/** Emits sw-handover.js next to the service worker, which imports it (scripts/sw-handover.ts, PLAN T-02). */
function swHandover(): Plugin {
  return {
    name: "quizzard-sw-handover",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: SW_HANDOVER_FILE, source: swHandoverScript(app) });
      this.emitFile({ type: "asset", fileName: SHARE_TARGET_FILE, source: shareTargetScript(BASE) });
    },
  };
}

/** Cookie with which tests/e2e/pwa.spec.ts asks `vite preview` for the next deploy's worker. */
const NEXT_DEPLOY_COOKIE = /(?:^|;\s*)e2e-next-deploy=(\w+)/;
/** With it, the next deploy's worker takes this many ms to install, as a real download of the whole app does. */
const SLOW_INSTALL_COOKIE = /(?:^|;\s*)e2e-slow-install=(\d{1,5})(?:;|$)/;

/**
 * `vite preview` only (GitHub Pages never runs it): with the cookie `e2e-next-deploy=<id>` the service
 * worker gets a comment added, so the browser sees a new version — how the e2e makes an update wait
 * for Reload (Playwright cannot intercept a service worker's own script request). With `e2e-slow-install=<ms>` too,
 * its install waits that long: the files are already cached, so only this makes "Check for updates" wait for a download.
 */
function previewNextDeploy(): Plugin {
  return {
    name: "quizzard-preview-next-deploy",
    configurePreviewServer(server) {
      const script = join(resolve(server.config.root, server.config.build.outDir), "service-worker.js");
      server.middlewares.use((req, res, next) => {
        const deploy = NEXT_DEPLOY_COOKIE.exec(req.headers.cookie ?? "")?.[1];
        if (deploy === undefined || req.url?.split("?")[0] !== `${BASE}service-worker.js`) { next(); return; }
        res.setHeader("content-type", "text/javascript; charset=utf-8");
        res.setHeader("cache-control", "no-cache");
        const slowMs = SLOW_INSTALL_COOKIE.exec(req.headers.cookie ?? "")?.[1];
        const slow = slowMs === undefined ? "" : `self.addEventListener("install", (event) => { event.waitUntil(new Promise((done) => { setTimeout(done, ${slowMs}); })); });\n`;
        res.end(`${readFileSync(script, "utf8")}\n${slow}// e2e next deploy ${deploy}\n`);
      });
    },
  };
}

/**
 * The e2e build (test/vite.e2e.config.ts, part of `pnpm build`) goes to `app/test/dist`; `vite preview`
 * serves it when QUIZZARD_E2E=1 (playwright.config.ts). `app/dist` — what deploy.yml uploads — never
 * contains test code.
 */
const outDir = process.env["QUIZZARD_E2E"] === "1" ? "test/dist" : "dist";

export default defineConfig({
  base: BASE,
  // "Play online": the room server's origin for the quiz tool (miniapps/quiz/packages/miniapp/src/play/online-offer.ts),
  // from the one constant of app.config; the e2e build puts the local one in its place (test/vite.e2e.config.ts).
  // "Connect an assistant": the relay's origin, or "off" (miniapps/quiz/packages/miniapp/src/agent/remote.ts).
  define: { __QUIZZARD_ROOMS__: JSON.stringify(config.online.rooms), __QUIZZARD_EARLIER__: JSON.stringify(config.online.earlierAnswers), __QUIZZARD_AGENTS__: JSON.stringify(config.agents.relay) },
  // Fonts are never inlined: a small subset file as a `data:` URL is blocked by `font-src 'self'` (CSP).
  build: {
    target: "es2024",
    outDir,
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
    // Every module Home's entry imports stays in one chunk: with Settings, About and Report loaded on first use, the
    // chunker cut that code into six files (one named for Scores, whose `meta` Home reads), so Home paid five more
    // requests and size-check saw "mini-app code" in Home's first load (audit 2026-12-11, DECISIONS).
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: "home", tags: ["$initial"] }] } } },
  },
  resolve: { alias: miniApps.alias },
  plugins: [
    ...miniApps.plugins,
    appHtml(),
    previewNextDeploy(),
    pagesNotFound(),
    swHandover(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      // The names the app has always used for its worker and manifest (first chosen to match the 2025 site's).
      filename: "service-worker.js",
      manifestFilename: MANIFEST_FILE,
      // No includeAssets: globPatterns below already match every public file worth precaching.
      // injectThemeColor off: index.html has two media theme-color metas (light/dark); a third
      // media-less one would override both (pwa → pwa §2).
      pwaAssets: { config: true, overrideManifestIcons: true, injectThemeColor: false },
      manifest: {
        // id = start_url: an installed app is recognised by it, so it never changes at one address.
        id: BASE, name: app.name, short_name: app.name, description: app.description,
        lang: app.languages[0] ?? "en", start_url: BASE, scope: BASE, display: "standalone",
        background_color: "#000000", theme_color: "#000000", orientation: "any",
        categories: [...app.categories],
        launch_handler: { client_mode: ["navigate-existing", "auto"] },
        // Android, installed: "Share" in another app (an AI assistant's answer) lists Quizmage; the service
        // worker answers the POST on the device (scripts/share-target.ts). DECISIONS 2026-11-28.
        share_target: {
          action: `${BASE}${SHARE_TARGET_PATH}`,
          method: "POST",
          enctype: "multipart/form-data",
          params: { title: "title", text: "text", url: "url", files: [{ name: "file", accept: ["text/plain", "application/json", ".txt", ".json", ".md"] }] },
        },
        ...(screenshots.length ? { screenshots } : {}),
        // Long-press the app icon → jump straight to a task (app.config.shortcuts). Each shortcut
        // needs a 96 px icon (pwa §2); pwa-96x96.png comes from pwa-assets.config.ts.
        ...(app.shortcuts?.length
          ? { shortcuts: app.shortcuts.map((s) => ({ name: s.name, url: s.url, icons: [{ src: shortcutIcon(s.url), sizes: "96x96", type: "image/png" }] })) }
          : {}),
      },
      workbox: {
        cacheId: app.id,
        // + Home's "How it works" pictures (18 small WebP, ≈ 212 KB together), so Home is whole offline in either theme and language.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2,wasm,txt,json}", "how-it-works/*.webp"],
        globIgnores: [
          // Manrope and Unbounded: precache only latin + cyrillic; other subsets still load on demand (unicode-range).
          "**/{manrope,unbounded}-{latin-ext,cyrillic-ext,greek,greek-ext,vietnamese}-*",
          // The static pages' copies (scripts/generate.ts): those pages use the system font offline.
          "fonts/**",
          "fonts.css",
          "scene.css",
          "scene.js",
          // The unlisted /mascots playground (vite.mascots.config.ts, built after this one): never precached.
          "mascots/**",
          // The phone page of "Play online" (vite.join.config.ts, built after this one; online ARCHITECTURE §7): never
          // precached — it is opened in a room, online; `pnpm size` fails if the precache names one of its files.
          "join/**",
          // Quizmage's own music (DECISIONS 2026-12-02): fetched only when a host asks for it, then kept in the quiz.
          "music/**",
          // The tool pages of every language and their pictures (docs/languages/PLAN.md P-06): reading pages for visitors
          // from search; offline, a visit to one gets the offline 404 page. `pnpm size` fails if one is precached.
          ...toolPageGlobIgnores(app),
          // Install-dialog screenshots and the share pictures of every page are never needed offline (pwa §3); `pnpm size`
          // fails if a share picture is precached.
          "screenshots/**",
          ...shareCardGlobIgnores(),
          // "Play online"'s host (assets/miniapp-quiz-online-host-*.js): fetched only by its tap while the switch is
          // off for everyone (online PLAN fence 2); `pnpm size` fails if it is precached. ON-10 may precache it again.
          ...onlineHostGlobIgnores(),
          // "Connect an assistant" (assets/miniapp-quiz-agent-*.js and its stylesheet): fetched only while its beta
          // switch is on (agents PLAN fence 2); `pnpm size` fails if either is precached.
          ...agentGlobIgnores(),
          // Loaded by the worker itself (importScripts); the browser keeps it with the worker.
          SW_HANDOVER_FILE,
          SHARE_TARGET_FILE,
          // The plugin precaches the manifest itself; matched by "json" above it would be listed twice
          // with different revisions, and Workbox then fails to start its precache.
          "manifest.json",
        ],
        cleanupOutdatedCaches: true,
        // Takes over from an older site's worker at once (app.config.legacyCacheNames; none on this domain) and
        // answers Android's share (scripts/sw-handover.ts, share-target.ts).
        importScripts: [SW_HANDOVER_FILE, SHARE_TARGET_FILE],
        // Any query (?lang=, ?teams=) still matches the precached page.
        ignoreURLParametersMatching: [/.*/],
        // No navigateFallback (vite-plugin-pwa defaults it to index.html): Workbox would answer
        // every non-precached navigation with it, online too (sitemap.xml showed our page).
        navigateFallback: null,
        // Instead: precached pages are served first (the precache route wins); any other
        // navigation goes to the network (GitHub Pages sends its real file or 404) and only when
        // that fails, i.e. offline, our 404 page answers in its offline variant — never the
        // browser's dinosaur (pwa §4, DECISIONS 2026-11-07).
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkOnly",
            options: { precacheFallback: { fallbackURL: `${BASE}404.html` } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
    smallMarkIcon(), // after VitePWA: its icon links exist by then
    languagePages(), // last: copies of the finished page
  ],
});
