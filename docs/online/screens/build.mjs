// The mock-up pages of docs/online/screens/src, served the way shoot.mjs (and a person, with `--serve`) opens them:
// a small static server over the repo, so the pages link the app's real stylesheets, fonts and logo, and a few
// markers in the HTML filled in at serve time with the real things the app draws in code — the heroes' art in their
// team colours, the player's Lucide marks and its parts (the control bar). Nothing here is shipped; the PNGs it helps
// to take are not committed (README.md).
import { readFileSync, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HERE = import.meta.dirname;
/** The repo root: every address the pages use is a path from here (`/design/tokens.css`). */
export const ROOT = resolve(HERE, "..", "..", "..");
const SRC = join(HERE, "src");
const PLAYER = join(ROOT, "miniapps", "quiz", "packages", "player");

/** Lucide, the player's own icon set, resolved from the player package (no dependency of its own). */
const lucide = await import(pathToFileURL(createRequire(join(PLAYER, "package.json")).resolve("lucide")).href);

/** The twelve team colours, read from the heroes' catalogue (data in TS; the file cannot be imported as is). */
const TEAM_COLOURS = [...readFileSync(join(PLAYER, "src", "heroes", "catalogue.ts"), "utf8").matchAll(/\{ main: "(#[0-9A-F]{6})", dark: "(#[0-9A-F]{6})" \}/g)].map((m) => ({ main: m[1], dark: m[2] }));

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

/** A hero's art as the rig draws it: the SVG text without line breaks, hidden from screen readers. */
function art(hero) {
  const file = join(PLAYER, "src", "heroes", "art", `${hero}.svg`);
  if (!existsSync(file)) throw new Error(`no hero "${hero}"`);
  return readFileSync(file, "utf8").replace(/\n/g, "").replace('<svg class="ch"', '<svg class="ch" aria-hidden="true"');
}

/** A still hero figure on its ring, in team colour `colour` (rig/figure.ts createFigure, mode "still"). */
function figure(hero, colour) {
  const tone = TEAM_COLOURS[Number(colour)];
  if (tone === undefined) throw new Error(`no team colour ${colour}`);
  return `<span class="qh-figure qh-still" aria-hidden="true" style="--c-hat: ${tone.main}; --c-hatd: ${tone.dark};"><span class="qh-ring"></span>${art(hero)}</span>`;
}

/** A Lucide mark as the player draws it (render/icons.ts): stroke 1.75, currentColor, hidden. */
function icon(name, size = "24") {
  const node = lucide[name];
  if (!Array.isArray(node)) throw new Error(`no Lucide icon "${name}"`);
  const parts = node.map(([tag, attributes]) => `<${tag} ${Object.entries(attributes).map(([key, value]) => `${key}="${value}"`).join(" ")}/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${parts}</svg>`;
}

/** The address the lobby's QR code opens (the PIN of the mock-ups). */
const JOIN_ADDRESS = "https://quizmage.com/join#482913";

/**
 * The lobby's real QR code for JOIN_ADDRESS (task ON-B2): the core's QR module, compiled to packages/core/dist by
 * `pnpm build` (or `pnpm -F @simeonts/quizzard-core build`), black on the white plate as the lobby shows it.
 */
async function qrCode() {
  const module = join(ROOT, "packages", "core", "dist", "qr", "index.js");
  if (!existsSync(module)) throw new Error("no packages/core/dist/qr — run `pnpm -F @simeonts/quizzard-core build` first");
  const { encodeQr, qrToSvg } = await import(pathToFileURL(module).href);
  const result = encodeQr(JOIN_ADDRESS);
  if (!result.ok) throw new Error(result.error.message);
  return qrToSvg(result.value, { label: `QR код: ${JOIN_ADDRESS.replace("https://", "")}` }).replace("<svg ", '<svg class="qp-lobby-qr-code" ');
}

const QR_CODE = await qrCode();

/** `key="value"` pairs of a marker. */
function attributesOf(text) {
  return Object.fromEntries([...text.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
}

/** Fills `<!--include:part key="value"-->` with src/parts/<part>.html, its `{{key}}`s replaced (a key not given is ""). */
function includeParts(html) {
  return html.replace(/<!--include:([\w-]+)((?:\s+\w+="[^"]*")*)\s*-->/g, (_all, part, rest) => {
    const values = attributesOf(rest);
    return readFileSync(join(SRC, "parts", `${part}.html`), "utf8").replace(/\{\{(\w+)\}\}/g, (_m, key) => values[key] ?? "");
  });
}

/**
 * Turns a page of src/ into what a browser gets: parts first (they hold markers and parts of their own), then
 * `<!--hero:id:colour-->` (a figure), `<!--head:id:colour-->` (a hero head, views/heroes.ts), `<!--icon:Name[:size]-->`
 * and `<!--qr-->`.
 * @param html - the page as written
 */
export function render(html) {
  let filled = html;
  // Parts may include parts (a page → the stage's end → the control bar): fill until none is left, a few levels deep.
  for (let depth = 0; depth < 5 && filled.includes("<!--include:"); depth += 1) filled = includeParts(filled);
  return filled
    .replace(/<!--hero:([\w-]+):(\d+)-->/g, (_m, hero, colour) => figure(hero, colour))
    .replace(/<!--head:([\w-]+):(\d+)-->/g, (_m, hero, colour) => `<span class="qp-head">${figure(hero, colour)}</span>`)
    .replace(/<!--icon:(\w+)(?::(\d+))?-->/g, (_m, name, size) => icon(name, size))
    .replace(/<!--qr-->/g, QR_CODE);
}

/** The file a request asks for, inside the repo only; `null` for anything else. */
function fileOf(url) {
  const path = normalize(decodeURIComponent(new URL(url, "http://x").pathname));
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) return null;
  return file;
}

/**
 * Starts the server on a free port of 127.0.0.1 (never 4173, the app's preview).
 * @returns the server and its base address
 */
export function serve() {
  const server = createServer((request, response) => {
    const file = fileOf(request.url ?? "/");
    if (file === null) {
      response.writeHead(404).end();
      return;
    }
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    try {
      const isPage = file.startsWith(SRC) && file.endsWith(".html");
      response.writeHead(200, { "content-type": type }).end(isPage ? render(readFileSync(file, "utf8")) : readFileSync(file));
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain" }).end(String(error));
    }
  });
  return new Promise((done) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      done({ server, base: `http://127.0.0.1:${String(port)}/docs/online/screens/src/` });
    });
  });
}
