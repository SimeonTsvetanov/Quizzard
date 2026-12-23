// The relay of "Connect an assistant" in the e2e build (the app's, test/vite.e2e.config.ts): the relay in wrangler's
// local workerd on this machine (playwright.agents.config.ts), in place of app.config's `agents.relay` — in the socket
// and the requests the code makes and in the page's CSP. `E2E_AGENTS_PORT=<port>` moves it (build and `pnpm e2e:agents`
// alike), for a machine where 8789 is taken; 8788 is left to `pnpm agents:dev`. Modelled on e2e-rooms.ts.
import type { Plugin } from "vite";
import { app, relaySources } from "../../app.config.ts";

/** The local relay's origin. */
export const E2E_AGENTS = `http://localhost:${process.env["E2E_AGENTS_PORT"] ?? "8789"}`;

/** Puts the local relay in the CSP's `connect-src` in place of the real one (both of its sources). */
export function localAgents(): Plugin {
  const real = relaySources(app.agents.relay).join(" ");
  return {
    name: "quizzard-e2e-agents",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // With the relay "off" the page names none: the e2e page gets the local one all the same, after the rooms'.
        if (real === "") return html.replace(/(connect-src[^;"]*)/, (whole) => `${whole} ${relaySources(E2E_AGENTS).join(" ")}`);
        // Fails the build rather than ship an e2e page whose CSP still names the real relay (or none).
        if (!html.includes(real)) throw new Error(`e2e build: the CSP has no "${real}" to replace`);
        return html.replace(real, () => relaySources(E2E_AGENTS).join(" "));
      },
    },
  };
}
