// The probe pages — the marking probe (online PLAN ON-07a), the stage probe (DECISIONS 2026-12-27) and the fill probe (agents media PLAN MD-05): a build of their
// own, run only at the end of the e2e build (vite.e2e.config.ts → probePage()), into app/test/dist/probe/. Its own module graph, as the /mascots page's
// (vite.mascots.config.ts): it shares no chunk with the app, so no budget, precache or exported template sees it, and
// app/dist never has it (app/build/probe-page.test.ts). Written after the e2e app's service worker, so never precached.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { app } from "../../app.config.ts";
import { mergeMiniAppPresets } from "../build/miniapp-presets.ts";
import { QUIZ_PACKAGE, SHELL_STYLES, appHtml } from "../vite.config.ts";

const fromHere = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** Only the quiz creator's package: the probe and the player's and online host's stylesheets are its CSS. */
const quiz = mergeMiniAppPresets([QUIZ_PACKAGE], SHELL_STYLES);

export default defineConfig({
  root: fromHere("./probe"),
  base: `${app.basePath}probe/`,
  // The e2e app's public files are its build's: the page links theme-init.js from there (../theme-init.js).
  publicDir: false,
  build: {
    target: "es2024",
    outDir: fromHere("./dist/probe"),
    emptyOutDir: true,
    rolldownOptions: { input: { marking: fromHere("./probe/marking.html"), stage: fromHere("./probe/stage.html"), filling: fromHere("./probe/filling.html") } },
    // Fonts are never inlined: a `data:` URL is blocked by `font-src 'self'` (CSP).
    assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
  },
  resolve: { alias: quiz.alias },
  // "mascots": the page's CSP keeps connect-src 'self' (appHtml widens it for the app's feedback only).
  plugins: [...quiz.plugins, appHtml("mascots")],
});
