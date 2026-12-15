// The room server of "Play online" in the e2e builds (the app's, test/vite.e2e.config.ts, and the phone page's,
// vite.join.config.ts in mode e2e): `pnpm rooms:dev` on this machine (playwright.online.config.ts), in place of
// app.config's `online.rooms` — in the requests the code makes and in the pages' CSP. `E2E_ROOMS_PORT=<port>` moves it
// (build and `pnpm e2e:online` alike), for a machine where 8787 already serves another checkout's room server.
import type { Plugin } from "vite";
import { app, roomsSources } from "../../app.config.ts";

/** The local room server's origin. */
export const E2E_ROOMS = `http://localhost:${process.env["E2E_ROOMS_PORT"] ?? "8787"}`;

/** Puts the local room server in the CSP's `connect-src` in place of the real one (both of its sources). */
export function localRooms(): Plugin {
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
