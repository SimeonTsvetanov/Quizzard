/**
 * Generates everything user-facing from app.config.ts (APP-STANDARD §0). Run: `pnpm generate`
 * (also runs before dev/build). Writes into app/public/: robots.txt, sitemap.xml, llms.txt,
 * 404.html + error-page assets, tokens.css, standalone policy pages from content/legal/*.md, the tool
 * pages of every language from content/pages/*.md (+ their pictures),
 * third-party-licenses.txt (full licence texts of everything shipped), and LICENSE (current
 * year) at the repo root. Never hand-edit the outputs.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { app as config, type AppConfig } from "../app.config.ts";
import { draftGuide } from "../miniapps/quiz/packages/core/src/draft/guide.ts";
import { accentCss, resolveAccent } from "./accent.ts";
import { POLICY_TITLES, legalFills, policyBodyHtml, policyDescription, policyHeading } from "./legal.ts";
import { llmsFullTxt, llmsTxt } from "./llms.ts";
import { sitemapPages } from "./site-pages.ts";
import { staticPageHtml } from "./static-page.ts";
import { STATIC_PAGE_TEXTS } from "./static-page-texts.ts";
import { type ToolPagePicture, toolPageHtml, toolPagePictureFiles } from "./tool-page-html.ts";
import { type ToolPage, checkToolPages, checkToolPagesExist, parseToolPage } from "./tool-pages.ts";
import { TOOLS_TITLE, toolsBody, toolsDescription } from "./tools-page.ts";
import { type PackSong, musicPackTxt, readUpstreamLicenseTexts, shippedPackages, thirdPartyLicensesTxt, withFallbackLicenseTexts } from "./licenses.ts";
import { POLICY_PAGES, checkPageTitles, indexNowKey, lastUpdatedDate, latestReleaseDate, perAppRobotsTxt, sitemapXml, toolPagePath } from "./seo.ts";
import { chunkLanguages, languagePackFile, languagePackModule, localesModule, pageTextsModule, shellConfigModule } from "./shell-config.ts";

// Widen the `as const` literal types so optional modes (null today) type-check when enabled.
const app: AppConfig = config;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "app", "public");
const assets = join(root, "scripts", "page-assets");
// The site's path (app.config.basePath, "/" on its own domain): never derived from the id.
const base = app.basePath;
if (!app.url.endsWith(base)) throw new Error(`app.config.url (${app.url}) must end with basePath (${base}).`);
const repoName = app.repo.slice(app.repo.lastIndexOf("/") + 1);
const year = String(new Date().getFullYear());
// One version: root package.json = app.config.version (the build injects it into HTML + JSON-LD).
const pkgVersion = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version?: string }).version;
if (pkgVersion !== app.version) throw new Error(`app.config.version (${app.version}) must equal package.json version (${String(pkgVersion)}).`);
const write = (rel: string, text: string): void => {
  const path = join(pub, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const fill = (text: string): string =>
  text
    .replace(/<!--[\s\S]*?-->\s*/g, "") // internal template notes never ship
    .replaceAll("APP_MORE_TOOLS", app.moreTools.replaceAll("&", "&amp;"))
    .replaceAll("/APP_BASE/", base)
    .replaceAll("APP_NAME", app.name)
    .replaceAll("APP_REPO", repoName)
    .replaceAll("APP_LANG", app.languages[0] ?? "en")
    .replaceAll("APP_URL", app.url)
    .replaceAll("APP_ID", app.id)
    .replaceAll("BUILD_YEAR", year);

// robots.txt — the hub's host-root policy, kept per app as documentation only (seo-geo §6).
write("robots.txt", perAppRobotsTxt(readFileSync(join(assets, "robots.txt"), "utf8"), app));

const changelogText = readFileSync(join(root, "CHANGELOG.md"), "utf8");

// IndexNow key file (seo-geo §6): `<key>.txt` holding the key, at the root of an app on its own host —
// the protocol reads it there; below a shared host's path a root key file is the host's to serve.
{
  const key = indexNowKey(app);
  if (key !== undefined && base === "/") write(`${key}.txt`, key);
}

// llms.txt — llmstxt.org format for agents (seo-geo §8); details go to llms-full.txt below.
write("llms.txt", llmsTxt(app));
// ai.md — the guide an AI assistant follows to write a quiz Quizzes can take (core draft/guide.ts).
write("ai.md", draftGuide());
// Error page + shared page assets (app-shell error-pages / pages).
write("404.html", fill(readFileSync(join(assets, "404.html"), "utf8")));
for (const f of ["error-page.css", "error-page.js", "page.css", "year.js"]) {
  copyFileSync(join(assets, f), join(pub, f));
}
copyFileSync(join(root, "design", "tokens.css"), join(pub, "tokens.css"));

// The animated background for the static pages: the app's own styles and DOM code (types stripped), so the
// policies and the 404 show the same sky as the app. theme-init.js sets data-backdrop (Simple turns it off).
copyFileSync(join(root, "app", "src", "styles", "components", "scene.css"), join(pub, "scene.css"));
writeFileSync(
  join(pub, "scene.js"),
  `// public/scene.js — generated by scripts/generate.ts from app/src/ui/scene-dom.ts. Never edit.\n${stripTypeScriptTypes(readFileSync(join(root, "app", "src", "ui", "scene-dom.ts"), "utf8"))}\nif (document.documentElement.dataset["backdrop"] === "scene") buildScene();\n`,
);

// The app's fonts for the static pages (policies, 404), which are not built by Vite: Latin and Cyrillic of the
// weights they use, under fonts/ (not precached: those pages fall back to the system font offline).
{
  const fontsDir = join(pub, "fonts");
  mkdirSync(fontsDir, { recursive: true });
  const ranges = {
    latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    cyrillic: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116",
  } as const;
  const faces: { family: string; pkg: string; weights: readonly number[] }[] = [
    { family: "Manrope", pkg: "manrope", weights: [400, 600, 700] },
    { family: "Unbounded", pkg: "unbounded", weights: [700] },
  ];
  let fontsCss = "/* public/fonts.css — generated by scripts/generate.ts: the app's fonts for the static pages. */\n";
  for (const face of faces) {
    for (const weight of face.weights) {
      for (const [subset, range] of Object.entries(ranges)) {
        const file = `${face.pkg}-${subset}-${String(weight)}-normal.woff2`;
        copyFileSync(join(root, "app", "node_modules", "@fontsource", face.pkg, "files", file), join(fontsDir, file));
        fontsCss += `@font-face { font-family: "${face.family}"; font-style: normal; font-display: swap; font-weight: ${String(weight)}; src: url("./fonts/${file}") format("woff2"); unicode-range: ${range}; }\n`;
      }
    }
  }
  writeFileSync(join(pub, "fonts.css"), fontsCss);
}

// The static page shell (scripts/page-assets/page.html): APP_* values here, each page's own in scripts/static-page.ts.
const shell = fill(readFileSync(join(assets, "page.html"), "utf8"));
const firstLang = app.languages[0] ?? "en";
// The policy pages and the tools page are English only (languages SPEC D4: translations come in step 4).
const englishPage = { lang: firstLang, policyLang: firstLang, home: base, appName: app.name, texts: STATIC_PAGE_TEXTS[firstLang] } as const;

// Standalone policy pages from content/legal/*.md (same text as the in-app dialogs); a placeholder
// left in a text fails the run (scripts/legal.ts).
const legalFillValues = legalFills(app);
for (const slug of POLICY_PAGES) {
  const title = POLICY_TITLES[slug]; // optional pages live in content/legal/optional until enabled
  const [name, source] = [`content/legal/${slug}.md`, readFileSync(join(root, "content", "legal", `${slug}.md`), "utf8")];
  const body = policyHeading(name, title, policyBodyHtml(name, source, legalFillValues));
  const description = policyDescription(name, source, legalFillValues);
  write(join(slug, "index.html"), staticPageHtml(shell, { ...englishPage, path: `${slug}/`, title: `${title} · ${app.name}`, description, body }));
}

// "More free tools" (footer, 404): scripts/tools-page.ts.
write(join("tools", "index.html"), staticPageHtml(shell, { ...englishPage, path: "tools/", title: `${TOOLS_TITLE} · ${app.name}`, description: toolsDescription(app), body: toolsBody(app) }));

// Tool pages (docs/languages/SPEC.md §2.3): content/pages/<slug>.<lang>.md → <lang folder><slug>/index.html, checked
// as a set (scripts/tool-pages.ts). The picture comes from docs/images (light + dark PNG), made a WebP of at most
// 1280 px once per slug. Neither the pages nor their pictures are precached (app/vite.config.ts globIgnores,
// scripts/precache.ts): reading pages for visitors from search, not needed offline.
const pagesDir = join(root, "content", "pages");
const toolPageFiles = existsSync(pagesDir) ? readdirSync(pagesDir).filter((name) => name.endsWith(".md")).sort() : [];
const toolPages: readonly ToolPage[] = toolPageFiles.map((name) => parseToolPage(name, readFileSync(join(pagesDir, name), "utf8"), app));
checkToolPagesExist(toolPages, app);
checkToolPages(toolPages, app);
{
  const pictures = new Map<string, ToolPagePicture>();
  for (const page of toolPages) {
    let picture = pictures.get(page.slug);
    if (picture === undefined) {
      const out = toolPagePictureFiles(page);
      const make = async (theme: "light" | "dark", file: string): Promise<{ width: number; height: number }> => {
        const source = join(root, "docs", "images", `${page.picture}-${theme}.png`);
        if (!existsSync(source)) throw new Error(`TOOL_PAGE_PICTURE: ${page.slug}: docs/images/${page.picture}-${theme}.png is missing.`);
        mkdirSync(dirname(join(pub, file)), { recursive: true });
        return sharp(source).resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 80 }).toFile(join(pub, file));
      };
      const [light, dark] = [await make("light", out.light), await make("dark", out.dark)];
      if (light.width !== dark.width || light.height !== dark.height) throw new Error(`TOOL_PAGE_PICTURE: ${page.picture}: the light and dark pictures differ in size.`);
      picture = { light: `${base}${out.light}`, dark: `${base}${out.dark}`, width: light.width, height: light.height };
      pictures.set(page.slug, picture);
    }
    write(join(toolPagePath(app, page.slug, page.lang), "index.html"), toolPageHtml(shell, app, page, picture));
  }
}

// sitemap.xml — every page of scripts/site-pages.ts: the app and each tool page in every language (each entry with all
// its versions), the policy pages and the tools page. lastmod = each page's real last change, never the build date
// (seo-geo §6): the app = the latest CHANGELOG release, a tool page = its content file's lastUpdated, a policy = its
// "Last updated" date; no date → no lastmod (never borrow the app's).
{
  const releaseDate = latestReleaseDate(changelogText);
  write("sitemap.xml", sitemapXml(app.url, sitemapPages(app, {
    ...(releaseDate ? { release: releaseDate } : {}),
    policy: (slug) => lastUpdatedDate(readFileSync(join(root, "content", "legal", `${slug}.md`), "utf8")),
    toolPage: (slug, lang) => toolPages.find((page) => page.slug === slug && page.lang === lang)?.lastUpdated,
  })));
}

// llms-full.txt — complete reference for agents (APP-STANDARD §10), from app.config only.
write("llms-full.txt", llmsFullTxt(app));

// What's new + Credits data for the app (generated, never hand-edited).
const gen = join(root, "app", "src", "generated");
mkdirSync(gen, { recursive: true });
const changelog = changelogText
  .split(/^## /m).slice(1)
  .map((block) => {
    const [head = "", ...lines] = block.split("\n");
    const version = /\[([^\]]+)\]/.exec(head)?.[1] ?? head.trim();
    const date = /(\d{4}-\d{2}-\d{2})/.exec(head)?.[1] ?? "";
    return { version, date, items: lines.filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim()) };
  })
  .filter((v) => v.items.length)
  .slice(0, 3);
writeFileSync(join(gen, "changelog.json"), `${JSON.stringify(changelog, null, 2)}\n`);
const depNames = new Set<string>();
// The shell's packages and the vendored mini-apps' (their libraries ship in this app too). The
// packages themselves are Moni's own code, not credits.
const creditDirs = ["app", "packages/core", ...["teams", "scores", "sheet", "quiz"].flatMap((v) => ["core", "miniapp"].map((part) => `miniapps/${v}/packages/${part}`))]
  .filter((dir) => existsSync(join(root, dir, "package.json")));
const creditPackages = creditDirs.map((dir) => JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as { name?: string; dependencies?: Record<string, string> });
const ownNames = new Set(creditPackages.map((pj) => pj.name));
for (const pj of creditPackages) {
  for (const d of Object.keys(pj.dependencies ?? {})) if (!d.startsWith("@simeonts/") && !ownNames.has(d)) depNames.add(d);
}
// Credits in words people understand (About → "Made with"): a known name + what it does (i18n key
// shell.credit.<kind>); unknown packages fall back to their own description.
const KNOWN: Record<string, { title: string; kind: string }> = {
  "@fontsource/manrope": { title: "Manrope", kind: "font" },
  "@fontsource/unbounded": { title: "Unbounded", kind: "font" },
  lucide: { title: "Lucide", kind: "icons" },
  i18next: { title: "i18next", kind: "translations" },
  zod: { title: "Zod", kind: "validation" },
  // Scores (GG Counter) is built with these.
  react: { title: "React", kind: "ui" },
  "react-dom": { title: "React DOM", kind: "ui" },
  "@radix-ui/react-alert-dialog": { title: "Radix Alert Dialog", kind: "ui" },
  "@radix-ui/react-dialog": { title: "Radix Dialog", kind: "ui" },
  "@radix-ui/react-slot": { title: "Radix Slot", kind: "ui" },
  "class-variance-authority": { title: "Class Variance Authority", kind: "ui" },
  clsx: { title: "clsx", kind: "ui" },
  "tailwind-merge": { title: "tailwind-merge", kind: "ui" },
  "lucide-react": { title: "Lucide for React", kind: "icons" },
};
const credits = [...depNames].sort().map((name) => {
  for (const pkg of [...creditDirs, "."]) {
    const f = join(root, pkg, "node_modules", name, "package.json");
    if (existsSync(f)) {
      const license = (JSON.parse(readFileSync(f, "utf8")) as { license?: string }).license ?? "see package";
      // Apache-2.0 §4(d): a NOTICE file shipped by the dependency must be reproduced (About → Credits).
      const noticeFile = ["NOTICE", "NOTICE.md", "NOTICE.txt"].map((n) => join(dirname(f), n)).find((n) => existsSync(n));
      const pkg = JSON.parse(readFileSync(f, "utf8")) as { description?: string; homepage?: string };
      const known = KNOWN[name];
      const base = { name, title: known?.title ?? name, kind: known?.kind ?? "", what: pkg.description ?? "", url: pkg.homepage ?? `https://www.npmjs.com/package/${name}`, license };
      return noticeFile ? { ...base, notice: readFileSync(noticeFile, "utf8").trim().slice(0, 2000) } : base;
    }
  }
  return { name, title: KNOWN[name]?.title ?? name, kind: KNOWN[name]?.kind ?? "", what: "", url: `https://www.npmjs.com/package/${name}`, license: "see package" };
});
writeFileSync(join(gen, "credits.json"), `${JSON.stringify(credits, null, 2)}\n`);

// third-party-licenses.txt — full licence (+ NOTICE) of every package and font the web app ships
// (legal-pages §5: MIT/Apache-2.0/OFL need the text, not just the name); linked from About → Credits.
{
  const shipped = shippedPackages(join(root, "app"));
  const packages = withFallbackLicenseTexts(shipped.packages, readUpstreamLicenseTexts(join(assets, "licenses")));
  const problems = [
    ...shipped.missing.map((name) => `${name}: not installed — run pnpm i`),
    ...packages.filter((p) => p.licenseText === undefined).map((p) => `${p.name}: no licence file — add the upstream text to scripts/page-assets/licenses/`),
  ];
  if (problems.length) throw new Error(`third-party-licenses.txt:\n- ${problems.join("\n- ")}`);
  // Quizmage's own music (DECISIONS 2026-12-02) is named from its manifest, after the packages.
  const pack = JSON.parse(readFileSync(join(pub, "music", "v1", "manifest.json"), "utf8")) as { tracks: PackSong[] };
  write("third-party-licenses.txt", `${thirdPartyLicensesTxt(app.name, packages)}\n${musicPackTxt(pack.tracks)}`);
}

// Small mark (PLAN T-18): app/public/favicon.svg — the wizard's hat with a star, readable at 16–48 px where
// the full wizard is not (source copy: brand/quizzard-mark.svg). A PNG of it for browsers without SVG favicons.
if (existsSync(join(pub, "favicon.svg"))) await sharp(join(pub, "favicon.svg"), { density: 300 }).resize(48, 48).png().toFile(join(pub, "favicon-48x48.png"));

// Shortcut icons (PLAN T-21): one 96 px PNG per mini-app from its Home icon, on the cream tile — Android
// needs raster icons for the long-press menu, and the full wizard on every entry told them apart badly.
for (const shortcut of app.shortcuts ?? []) {
  const id = shortcut.url.split("#/")[1] ?? "";
  const source = join(pub, "miniapps", `${id}.svg`);
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(source)) continue;
  const glyph = readFileSync(source, "utf8").replace(/<svg/, '<svg x="22" y="22" width="52" height="52"');
  const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="#F3E9CF"/>${glyph}</svg>`;
  await sharp(Buffer.from(tile), { density: 300 }).resize(96, 96).png().toFile(join(pub, `shortcut-${id}-96x96.png`));
}

// og-image.png 1200×630 (logo + name + tagline on the light background).
const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const logoSvg = readFileSync(join(pub, "logo.svg"), "utf8");
const logo = logoSvg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
// The logo box is 160 px whatever the viewBox (template placeholder 64, Quizmage's wizard 512 — PLAN T-03).
const logoScale = 160 / Number(/viewBox="0 0 ([\d.]+)/.exec(logoSvg)?.[1] ?? "64");
const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#F5F5F7"/>
<g transform="translate(96 150) scale(${String(logoScale)})">${logo}</g>
<text x="96" y="420" font-family="Inter, Helvetica, Arial, sans-serif" font-size="76" font-weight="700" fill="#1D1D1F">${esc(app.name)}</text>
<text x="96" y="500" font-family="Inter, Helvetica, Arial, sans-serif" font-size="40" fill="#6E6E73">${esc(app.tagline)}</text>
</svg>`;
await sharp(Buffer.from(ogSvg)).png().toFile(join(pub, "og-image.png"));

// README: generated usage section between markers (no drift).
const readmePath = join(root, "README.md");
const readme = readFileSync(readmePath, "utf8");
const usage = [
  "<!-- forge:usage:start -->",
  `- **Browser:** ${app.url}`,
  `- **For AI agents:** [llms.txt](${app.url}llms.txt) · [llms-full.txt](${app.url}llms-full.txt)`,
  "<!-- forge:usage:end -->",
].join("\n");
if (readme.includes("<!-- forge:usage:start -->")) {
  writeFileSync(readmePath, readme.replace(/<!-- forge:usage:start -->[\s\S]*?<!-- forge:usage:end -->/, usage));
}

// Accent (design → design-system §3, accessibility §2): derive the full accent set from
// app.config.accent (one hex or a light/dark pair); resolveAccent() throws (fails the build) when
// text < 4.5:1 or focus < 3:1.
// Empty file = default Apple-style blue.
{
  let css = "/* GENERATED by scripts/generate.ts from app.config.accent — do not edit. */\n";
  if (app.accent) css += accentCss(resolveAccent(app.accent));
  // One colour per tool (app.config.toolAccents): the same six accent tokens, checked the same way,
  // for the tool's Home tile and — while the tool is open — the whole page. A pair that fails WCAG
  // fails the build, like the app's own accent.
  let toolCss = "";
  for (const [id, accent] of Object.entries(app.toolAccents ?? {})) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`app.config.toolAccents: "${id}" is not a mini-app id`);
    toolCss += accentCss(resolveAccent(accent)).replace(":root {", `:root[data-tool="${id}"],\n  [data-card="${id}"] {`);
  }
  writeFileSync(join(gen, "accent.css"), css + toolCss);
  // Static pages (404, offline, policies) use public/tokens.css — give them the same accent.
  const pubTokens = join(pub, "tokens.css");
  if (existsSync(pubTokens) && app.accent) writeFileSync(pubTokens, `${readFileSync(pubTokens, "utf8")}\n${css}`);
}

// UI languages (app-shell → i18n): only the languages in app.config, English first.
{
  const langs = app.languages;
  if (langs[0] !== "en") throw new Error(`app.config.languages must start with "en" (default language), got ${langs.join(", ")}`);
  for (const lang of langs) {
    if (!existsSync(join(root, "app", "src", "i18n", `${lang}.ts`))) throw new Error(`Missing app/src/i18n/${lang}.ts for language "${lang}".`);
    if (lang === "en") continue;
    const t = app.l10n?.[lang];
    if (!t) throw new Error(`app.config.l10n.${lang} is missing (tagline, titleTail, description, help, faq) for language "${lang}".`);
    const same = (a: readonly unknown[], b: readonly unknown[], what: string): void => {
      if (a.length !== b.length) throw new Error(`app.config.l10n.${lang}.${what} has ${String(b.length)} items, English has ${String(a.length)}.`);
    };
    same(app.help.steps, t.help.steps, "help.steps");
    same(app.help.features, t.help.features, "help.features");
    same(app.faq, t.faq, "faq");
  }
  checkPageTitles(app);
  // English in Home's bundle, every other language in a chunk of its own (languages PLAN G-07); a language taken off
  // show leaves no stale chunk module behind.
  for (const file of readdirSync(gen)) if (/^language-[a-z]{2}\.ts$/.test(file)) rmSync(join(gen, file));
  writeFileSync(join(gen, "locales.ts"), localesModule(app));
  writeFileSync(join(gen, "page-texts.ts"), pageTextsModule(app));
  for (const lang of chunkLanguages(app)) writeFileSync(join(gen, languagePackFile(lang)), languagePackModule(app, lang));
  writeFileSync(join(gen, "app.ts"), shellConfigModule(app));
}

// LICENSE with the current year (never hard-coded).
writeFileSync(
  join(root, "LICENSE"),
  readFileSync(join(assets, "LICENSE.mit"), "utf8").replace("{year}", year),
);

if (!existsSync(join(pub, "logo.svg"))) console.warn("generate: app/public/logo.svg missing — run /icons.");
console.log(`generate: done for ${app.id}`);
