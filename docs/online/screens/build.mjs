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

/**
 * A QR-shaped PLACEHOLDER (not a readable code — the real one is task ON-B2): a version-2 grid of 25 modules with its
 * three finders, timing lines and alignment mark, and a fixed pseudo-random fill, drawn in currentColor.
 */
function qrPlaceholder() {
  const size = 25;
  const dark = [];
  let seed = 20261215;
  const finder = (x, y) => Math.max(Math.abs(x - 3), Math.abs(y - 3)) !== 1 && Math.max(Math.abs(x - 3), Math.abs(y - 3)) <= 3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const corner = [[0, 0], [size - 7, 0], [0, size - 7]].find(([cx, cy]) => x >= cx - 1 && x <= cx + 7 && y >= cy - 1 && y <= cy + 7);
      const align = Math.max(Math.abs(x - 18), Math.abs(y - 18));
      let isDark;
      if (corner) isDark = x >= corner[0] && x < corner[0] + 7 && y >= corner[1] && y < corner[1] + 7 && finder(x - corner[0], y - corner[1]);
      else if (align <= 2) isDark = align !== 1;
      else if (x === 6 || y === 6) isDark = (x + y) % 2 === 0;
      else { seed = (seed * 1103515245 + 12345) % 2147483648; isDark = seed % 7 < 3; }
      if (isDark) dark.push(`M${x + 4} ${y + 4}h1v1h-1z`);
    }
  }
  return `<svg class="qp-lobby-qr-code" viewBox="0 0 33 33" role="img" aria-label="QR код (заместител)" shape-rendering="crispEdges"><path fill="currentColor" d="${dark.join("")}"/></svg>`;
}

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
    .replace(/<!--qr-->/g, qrPlaceholder);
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
