/**
 * The online host's chunk (and its stylesheet) stays out of the service worker's precache (docs/online/PLAN.md fence 2: with the switch off
 * the app fetches and keeps exactly what it did before "Play online"). app/vite.config.ts takes the globIgnores from
 * here; scripts/size-check.ts fails when the built worker precaches the chunk, or any script with online code in it.
 * At the public release (ON-10) the chunk may be precached again: then this check and the globIgnores go together.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { precacheUrls } from "./precache.ts";
import { type BudgetResult, miniAppChunkPrefix } from "./size-budget.ts";

/**
 * The start of the online host's chunk name: the quiz's lazy module `play/online-host.ts`, named by
 * app/build/miniapp-chunks.ts (`assets/miniapp-quiz-online-host-<hash>.js`).
 */
export const ONLINE_HOST_CHUNK = `assets/${miniAppChunkPrefix("quiz")}online-host-`;

/** The mark every online frame carries (online-core `protocol.ts`): only the online host's code has it. */
export const ONLINE_MARK = "quizzard-online";

/**
 * The online host's stylesheet (the quiz's `styles/online-host.css`, imported by `play/online-host.ts`): the bundler
 * names it after that file, `assets/online-host-<hash>.css`. It comes with the chunk, and is no use offline without it.
 */
export const ONLINE_HOST_STYLE = "assets/online-host-";

/** A class only the online host's stylesheet has (the lobby, online/src/host/styles/lobby.css). */
export const ONLINE_STYLE_MARK = ".qp-lobby-view";

/** Returns the Workbox `globIgnores` of the online host's chunk and its stylesheet. */
export function onlineHostGlobIgnores(): string[] {
  return [`${ONLINE_HOST_CHUNK}*.js`, `${ONLINE_HOST_STYLE}*.css`];
}

/**
 * Returns the precached addresses that are online code: the host's chunk by its name, any script holding the mark, and
 * any stylesheet with the host's own rules.
 * @param urls - from `precacheUrls`, relative to the build folder
 * @param read - reads a built file's text by its address
 */
export function precachedOnlineFiles(urls: readonly string[], read: (url: string) => string): string[] {
  return urls.filter((url) => url.startsWith(ONLINE_HOST_CHUNK) || (url.endsWith(".js") && read(url).includes(ONLINE_MARK)) || (url.endsWith(".css") && read(url).includes(ONLINE_STYLE_MARK)));
}

/** The online host's chunks in the build (one; none means the name rule changed and the globIgnores match nothing). */
function builtOnlineHostChunks(distDir: string): string[] {
  const assets = join(distDir, "assets");
  if (!existsSync(assets)) return [];
  return readdirSync(assets).map((file) => `assets/${file}`).filter((file) => file.startsWith(ONLINE_HOST_CHUNK) && file.endsWith(".js"));
}

/**
 * Checks the built worker: the build has the online host's chunk, and its precache names neither it nor any other
 * script with online code.
 * @param distDir - the build folder; its `service-worker.js` and scripts are read
 */
export function checkOnlineHostNotPrecached(distDir: string): BudgetResult {
  const urls = precacheUrls(readFileSync(join(distDir, "service-worker.js"), "utf8"));
  if (urls.length === 0) return { isWithinBudget: false, totalKb: 0, report: "size-check FAIL: service-worker.js lists no precache entries (has vite-plugin-pwa changed its output?)" };
  const chunks = builtOnlineHostChunks(distDir);
  if (chunks.length === 0) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: the build has no ${ONLINE_HOST_CHUNK}*.js (has the chunk's name changed? scripts/precache-online.ts)` };
  const found = precachedOnlineFiles(urls, (url) => readFileSync(join(distDir, url), "utf8"));
  const isWithinBudget = found.length === 0;
  const report = isWithinBudget
    ? `size-check PASS: the precache (${String(urls.length)} entries) names no online code (${chunks.join(" · ")} is fetched only by "Play online")`
    : `size-check FAIL: the precache names online code — ${found.join(" · ")} (app/vite.config.ts globIgnores, scripts/precache-online.ts)`;
  return { isWithinBudget, totalKb: 0, report };
}
