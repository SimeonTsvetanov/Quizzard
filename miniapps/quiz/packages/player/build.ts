// `pnpm build` of the player (run by the repo's `pnpm build` and `pnpm verify` before the app is
// built): bundles src/standalone.ts and its stylesheets with Vite and writes ONE self-contained page,
// dist/template.html — scripts and styles inline, the fonts as data URLs, no address of any other
// file. The creator loads that page as text and "Export to play" (core `assembleExport`) puts a quiz
// into it at the data mark. The heroes (src/heroes/standalone.ts) are a second bundle with their own
// script and style blocks, so their size is measured apart (heroes PLAN §1.5–1.6; Vite's `iife` lib
// build would inline a dynamic import into the one script).
//
// Content-Security-Policy of the page: `default-src 'none'` — nothing is ever fetched — and exactly
// two scripts and two styles are allowed (the player's and the heroes'), each by the SHA-256 hash of
// its text. Hashes instead of
// `'unsafe-inline'`: the script is the same in every exported file (the quiz is added as inert data
// blocks, which need no grant), so the hash can be computed here once, and an edited or injected
// script in a copy of the file does not run. No `unsafe-eval`: the bundle has no Zod and no `eval`
// (checked below). Pictures, audio and video come from `data:`/`blob:` only; fonts from `data:`.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Plugin, build } from "vite";
import { EXPORT_DATA_MARK } from "../core/src/export.ts";
import { HEROES_GLOBAL } from "./src/hero-types.ts";
import { HEROES_MARK } from "./src/heroes/mark.ts";

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/** The subsets embedded, with the characters each covers (as @fontsource declares them). */
const RANGES = {
  latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  cyrillic: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116",
} as const;

/** The fonts and weights the player's stylesheets use — the same as the app's. */
const FACES = [
  { family: "Manrope", pkg: "manrope", weights: [400, 600, 700] },
  { family: "Unbounded", pkg: "unbounded", weights: [700] },
] as const;

const packageDir = (name: string): string => dirname(require.resolve(`${name}/package.json`));

/** `@font-face` rules with every font file inline. */
function fontCss(): string {
  const rules: string[] = [];
  for (const face of FACES) {
    for (const weight of face.weights) {
      for (const [subset, range] of Object.entries(RANGES)) {
        const file = join(packageDir(`@fontsource/${face.pkg}`), "files", `${face.pkg}-${subset}-${String(weight)}-normal.woff2`);
        const data = readFileSync(file).toString("base64");
        rules.push(`@font-face{font-family:"${face.family}";font-style:normal;font-display:block;font-weight:${String(weight)};src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`);
      }
    }
  }
  return rules.join("");
}

/** A licence file as its copyright lines (up to the first blank line) and the licence text after them. */
function splitLicence(file: string): { readonly copyright: string; readonly body: string } {
  const text = readFileSync(file, "utf8").trim();
  const at = text.indexOf("\n\n");
  return { copyright: text.slice(0, at), body: text.slice(at).trim() };
}

/**
 * The fonts' licences. Both are under the SIL OFL 1.1: when the licence text after their copyright lines is
 * the same, it is carried once below both copyright lines (DECISIONS 2026-12-01, room for AC6); else each in full.
 */
function fontLicences(): readonly (readonly [string, string])[] {
  const manropeFile = join(packageDir("@fontsource/manrope"), "LICENSE");
  const unboundedFile = join(packageDir("@fontsource/unbounded"), "LICENSE");
  const manrope = splitLicence(manropeFile);
  const unbounded = splitLicence(unboundedFile);
  if (manrope.body !== unbounded.body) return [["Manrope (font)", readFileSync(manropeFile, "utf8")], ["Unbounded (font)", readFileSync(unboundedFile, "utf8")]];
  return [["Manrope and Unbounded (fonts)", `${manrope.copyright}\n${unbounded.copyright}\n\n${manrope.body}`]];
}

/** The licences of what the page carries: its fonts (OFL needs the licence with every copy) and its icons. */
function licences(): string {
  const parts = [
    ...fontLicences(),
    ["Lucide (icons)", readFileSync(join(packageDir("lucide"), "LICENSE"), "utf8")],
    ["Quizmage (the player)", readFileSync(join(root, "../../LICENSE"), "utf8")],
  ] as const;
  return parts.map(([title, text]) => `${"=".repeat(72)}\n${title}\n${"=".repeat(72)}\n\n${text.trim()}\n`).join("\n");
}

const hash = (text: string): string => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

/** One bundle of the page: its script (one IIFE) and its stylesheet. */
export interface Bundle {
  readonly js: string;
  readonly css: string;
}

/** What {@link bundle} builds: the entry module, the IIFE's global and the base of its file names. */
interface BundleEntry {
  readonly entry: string;
  readonly name: string;
  readonly fileName: string;
  /** Terser's compress options. */
  readonly compress: Readonly<Record<string, number | boolean>>;
}

/**
 * The player's bundle and the heroes' bundle. The player's characters count for AC6: four passes, function expressions as
 * arrows (no code here calls `new` on one or reads its `prototype`), `unsafe` (the built-ins are the browser's own:
 * `String(x)` becomes `""+x`, and the code passes it no symbol) and hoisted function declarations took about 3,300 characters
 * off the page, at about the same gzip (DECISIONS 2026-12-12). The heroes count in gzip only, where two plain passes are
 * smaller.
 */
const PLAYER: BundleEntry = { entry: "src/standalone.ts", name: "QuizzardPlayer", fileName: "player", compress: { passes: 4, unsafe_arrows: true, unsafe: true, hoist_funs: true } };
const HEROES: BundleEntry = { entry: "src/heroes/standalone.ts", name: HEROES_GLOBAL, fileName: "heroes", compress: { passes: 2 } };

/**
 * The heroes' art (`src/heroes/art/*.svg?raw`) without the line breaks between its tags: the files keep one tag a
 * line to stay readable, the page carries them stripped (heroes PLAN §1.2; art/markup.ts reads both the same).
 */
const compactArt: Plugin = {
  name: "quizzard-compact-art",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".svg?raw")) return null;
    const art = readFileSync(id.slice(0, -"?raw".length), "utf8").replace(/>\s+</g, "><").trim();
    return `export default ${JSON.stringify(art)}`;
  },
};

/** Bundles one entry; returns its script and its stylesheet. */
async function bundle({ entry, name, fileName, compress }: BundleEntry): Promise<Bundle> {
  const result = await build({
    configFile: false,
    root,
    logLevel: "warn",
    plugins: [compactArt],
    // The exported page takes no extension (online ARCHITECTURE §2): src/game/extensible.ts reads this, so `EXTENSIBLE`
    // is false here and terser drops every hook.
    define: { __QP_STANDALONE__: "true" },
    build: {
      write: false,
      target: "es2022",
      cssTarget: ["chrome123", "firefox121", "safari17.5"],
      // Terser instead of Vite's default (Oxc): smaller gzip on both scripts — the heroes' budget was measured with terser
      // (heroes PLAN §1.6), and the main script's characters count for AC6 (DECISIONS 2026-11-30).
      minify: "terser",
      terserOptions: { ecma: 2020, compress },
      lib: { entry: join(root, entry), formats: ["iife"], name, fileName, cssFileName: fileName },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((part) => ("output" in part ? part.output : []));
  const js = outputs.flatMap((file) => (file.type === "chunk" ? [file.code] : []));
  const css = outputs.flatMap((file) => (file.type === "asset" && file.fileName.endsWith(".css") ? [String(file.source)] : []));
  const [script] = js;
  if (js.length !== 1 || script === undefined || css.length !== 1) throw new Error(`player build (${fileName}): expected one script and one stylesheet, got ${String(js.length)} and ${String(css.length)}`);
  return { js: script.trim(), css: css.join("").trim() };
}

/** What must never be in a script or style of the page; each would break the page or its policy. */
function check({ js, css }: Bundle, label: string): void {
  const problems = [
    [/<\/script/i.test(js) || js.includes("<!--"), "the script contains </script or <!--"],
    [/<\/style/i.test(css), "the stylesheet contains </style"],
    [/\beval\(|new Function\(/.test(js), "the script uses eval or new Function (blocked by the page's policy)"],
    [/ZodError|\$ZodType/.test(js), "Zod is in the bundle (the player imports core's `play` entry only)"],
    [/url\((?!data:)/.test(css) || /https?:\/\//.test(css), "the stylesheet names an address outside the page"],
    [js.includes(EXPORT_DATA_MARK), "the script contains the data mark"],
  ] as const;
  const found = problems.filter(([isWrong]) => isWrong).map(([, message]) => message);
  if (found.length > 0) throw new Error(`player build (${label}):\n- ${found.join("\n- ")}`);
}

/** Words only the online code and the player's extension hooks carry: none may be in the exported page (online PLAN §0a fence 3). */
const ONLINE_MARKS = ["quizzard-online", "teamsActions"] as const;

/**
 * The heroes are in their own bundle only: the player's script lacks their mark, theirs has it. And no online code: the
 * player's script names no online package and none of the extension's hooks (they are dead code there, `EXTENSIBLE`).
 */
function checkSplit(player: Bundle, heroes: Bundle): void {
  if (player.js.includes(HEROES_MARK)) throw new Error(`player build: the player's script contains the heroes' code ("${HEROES_MARK}"); main code reaches it only through PlayerOptions.heroes`);
  if (!heroes.js.includes(HEROES_MARK)) throw new Error(`player build: the heroes' script lacks their mark "${HEROES_MARK}"`);
  const online = ONLINE_MARKS.filter((mark) => player.js.includes(mark) || heroes.js.includes(mark));
  if (online.length > 0) throw new Error(`player build: the page's script contains online code (${online.map((mark) => `"${mark}"`).join(", ")}); it reaches the player only through PlayerOptions.extension, never in the exported page`);
}

/** The id of the heroes' script block (scripts/size-check.ts measures the heroes by it). */
export const HEROES_SCRIPT_ID = "qp-heroes";
/** The id of the heroes' style block. */
export const HEROES_STYLE_ID = "qp-heroes-style";

const HEADER = `<!--
  A quiz made with Quizmage — https://quizmage.com/
  One file: the player, the quiz and its pictures, audio and video. Nothing is loaded from the internet.

  Player: Copyright (c) Simeon Tsvetanov, MIT License.
  Fonts: Manrope, Copyright 2019 The Manrope Project Authors; Unbounded, Copyright 2022 The Unbounded
  Project Authors. Both under the SIL Open Font License 1.1.
  Icons: Lucide, ISC License.
  The full licence texts are in the block "qp-licences" at the end of this file.
-->`;

/** The page: policy, the two styles, the data mark, the two scripts (heroes first), the licences. */
function page(player: Bundle, heroes: Bundle): string {
  const policy = [
    "default-src 'none'", `script-src ${hash(player.js)} ${hash(heroes.js)}`, `style-src ${hash(player.css)} ${hash(heroes.css)}`, "img-src data: blob:", "media-src data: blob:", "font-src data:", "base-uri 'none'", "form-action 'none'",
  ].join("; ");
  return [
    "<!doctype html>",
    HEADER,
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${policy}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta name="referrer" content="no-referrer">',
    '<meta name="robots" content="noindex">',
    '<meta name="color-scheme" content="light dark">',
    "<title>Quizmage quiz</title>",
    `<style>${player.css}</style>`,
    `<style id="${HEROES_STYLE_ID}">${heroes.css}</style>`,
    "</head>",
    "<body>",
    "<noscript>This quiz needs JavaScript to play. / Този куиз има нужда от JavaScript.</noscript>",
    EXPORT_DATA_MARK,
    `<script id="${HEROES_SCRIPT_ID}">${heroes.js}</script>`,
    `<script>${player.js}</script>`,
    `<script type="text/plain" id="qp-licences">\n${licences().replace(/<\/script/gi, "<\\/script")}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** The built template and its inline parts (the tests check the policy's hashes against them). */
export interface TemplateBuild {
  readonly html: string;
  /** The player's script and style (the fonts in front of the style). */
  readonly js: string;
  readonly css: string;
  /** The heroes' script and style. */
  readonly heroes: Bundle;
}

/**
 * Builds the player template in memory.
 * @throws {@link Error} when a bundle is not one script and one style, carries something the page must not have, or the heroes leak into the player's script
 */
export async function buildTemplate(): Promise<TemplateBuild> {
  const built = await bundle(PLAYER);
  const player: Bundle = { js: built.js, css: `${fontCss()}${built.css}` };
  const heroes = await bundle(HEROES);
  check(player, "player");
  check(heroes, "heroes");
  checkSplit(player, heroes);
  const html = page(player, heroes);
  if (html.split(EXPORT_DATA_MARK).length !== 2) throw new Error("player build: the page needs its data mark exactly once");
  return { html, js: player.js, css: player.css, heroes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { html, js, css, heroes } = await buildTemplate();
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(join(root, "dist/template.html"), html);
  const kb = (text: string): string => String(Math.round(text.length / 1024));
  process.stdout.write(`player template: ${kb(html)} KB (script ${kb(js)} KB, style with fonts ${kb(css)} KB; heroes script ${kb(heroes.js)} KB, style ${kb(heroes.css)} KB)\n`);
}
