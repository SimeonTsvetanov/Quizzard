// The unlisted /mascots playground page (brief M-01, DECISIONS 2026-12-01): a build of its own, run by `pnpm build`
// after the app's (and with `--mode e2e` after the e2e build), into `<outDir>/mascots/`. Its own module graph, so it
// shares no chunk with the app: Home's first load, the quiz's chunks and the heroes' lazy chunk stay exactly as
// they are, and the page has its own size budget (scripts/size-check.ts). The app's service worker never precaches it
// (vite.config.ts globIgnores, and it is written after the worker). The app's CSP tightened (no blob, media, workers or
// manifest; connect-src 'self'), the same tokens and quiz CSS scoping.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { app } from "../app.config.ts";
import { mergeMiniAppPresets } from "./build/miniapp-presets.ts";
import { QUIZ_PACKAGE, SHELL_STYLES, appHtml } from "./vite.config.ts";

const fromHere = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** Only the quiz creator's package: the playground's parts and the player's stylesheets are its CSS. */
const quiz = mergeMiniAppPresets([QUIZ_PACKAGE], SHELL_STYLES);

export default defineConfig(({ mode }) => ({
  root: fromHere("./mascots"),
  base: `${app.basePath}mascots/`,
  // The app's public files are the app's build's: the page links theme-init.js from there (../theme-init.js).
  publicDir: false,
  build: {
    target: "es2024",
    outDir: fromHere(`./${mode === "e2e" ? "test/dist" : "dist"}/mascots`),
    emptyOutDir: true,
    // Fonts are never inlined: a `data:` URL is blocked by `font-src 'self'` (CSP).
    assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
  },
  resolve: { alias: quiz.alias },
  plugins: [...quiz.plugins, appHtml("mascots")],
}));
