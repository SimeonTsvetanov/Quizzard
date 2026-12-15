// The e2e build (`vite build --config test/vite.e2e.config.ts`, run by `pnpm build`): app/vite.config.ts
// plus the routing probe and the isolated-CSS probe (scoped by the mini-app CSS plugin), in mode "e2e" (main.ts validates the registry then), written to app/test/dist.
// tests/e2e run against it (playwright.config.ts); app/dist stays production-only.
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { app, roomsSources } from "../../app.config.ts";
import { miniAppCssPlugin, type MiniAppPackage } from "../build/miniapp-presets.ts";
import base, { SHELL_STYLES } from "../vite.config.ts";

/**
 * The room server of "Play online" in the e2e build: `pnpm rooms:dev` on this machine (playwright.online.config.ts), in
 * place of app.config's `online.rooms` — in the quiz tool's requests and in the page's CSP. `E2E_ROOMS_PORT=<port>` moves
 * it (build and `pnpm e2e:online` alike), for a machine where 8787 already serves another checkout's room server.
 */
const E2E_ROOMS = `http://localhost:${process.env["E2E_ROOMS_PORT"] ?? "8787"}`;

/** The isolated-CSS probe (tests/e2e/css-layers.spec.ts): its stylesheet is scoped like a mini-app's, under the probe's id. */
const CSS_PROBE: MiniAppPackage = {
  preset: { id: "probe", css: "isolated", alias: {}, plugins: [] },
  root: fileURLToPath(new URL("./fixtures/css-probe/", import.meta.url)),
};

/** Swaps src/miniapps/e2e-entries.ts (no entries) for the probe's registry line. */
function probeEntries(): Plugin {
  const shipped = fileURLToPath(new URL("../src/miniapps/e2e-entries.ts", import.meta.url));
  const probe = fileURLToPath(new URL("./fixtures/probe-entry.ts", import.meta.url));
  return {
    name: "quizzard-e2e-probe",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!source.endsWith("/e2e-entries.ts")) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved?.id === shipped ? probe : null;
    },
  };
}

/** Puts the local room server in the CSP's `connect-src` in place of the real one (both of its sources). */
function localRooms(): Plugin {
  const real = roomsSources(app.online.rooms).join(" ");
  return {
    name: "quizzard-e2e-rooms",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // Fails the build rather than ship an e2e page whose CSP still names the real server (or none).
        if (!html.includes(real)) throw new Error(`e2e build: the CSP has no "${real}" to replace`);
        return html.replace(real, () => roomsSources(E2E_ROOMS).join(" "));
      },
    },
  };
}

export default defineConfig(mergeConfig(base, { mode: "e2e", build: { outDir: "test/dist" }, define: { __QUIZZARD_ROOMS__: JSON.stringify(E2E_ROOMS) }, plugins: [probeEntries(), miniAppCssPlugin([CSS_PROBE], SHELL_STYLES), localRooms()] }));
