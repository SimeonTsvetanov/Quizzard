// The phone page /join of "Play online" (online ARCHITECTURE §7): a build of its own, run by `pnpm build` after the app's
// (and with `--mode e2e` after the e2e build), into `<outDir>/join/`, as the /mascots page is built. Its own module graph,
// so it shares no chunk with the app: Home's first load and the quiz's chunks stay exactly as they are, and the page has
// its own size budget (scripts/size-join.ts). The app's service worker never precaches it (vite.config.ts globIgnores; it
// is written after the worker), and the page registers none. The /mascots CSP with the room server in connect-src.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { app } from "../app.config.ts";
import { E2E_ROOMS, localRooms } from "./build/e2e-rooms.ts";
import { appHtml } from "./vite.config.ts";

const fromHere = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => ({
  root: fromHere("./join"),
  base: `${app.basePath}join/`,
  // The app's public files are the app's build's: the page links theme-init.js and the logo from there (../).
  publicDir: false,
  // The room server: app.config's, or in the e2e build the local one (its CSP too, localRooms).
  define: { __QUIZZARD_ROOMS__: JSON.stringify(mode === "e2e" ? E2E_ROOMS : app.online.rooms) },
  build: {
    target: "es2024",
    outDir: fromHere(`./${mode === "e2e" ? "test/dist" : "dist"}/join`),
    emptyOutDir: true,
    // Fonts are never inlined: a `data:` URL is blocked by `font-src 'self'` (CSP).
    assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
  },
  plugins: [appHtml("join"), ...(mode === "e2e" ? [localRooms()] : [])],
}));
