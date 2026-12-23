/**
 * The chunk of "Connect an assistant" (and its stylesheet) stays out of the service worker's precache (docs/agents/PLAN.md
 * fence 2: with the beta switch off the app fetches and keeps exactly what it did before). app/vite.config.ts takes the
 * globIgnores from here; scripts/size-check.ts fails when the built worker precaches the chunk, or any script or
 * stylesheet with the assistant's code in it. With the switch on the chunk is fetched from the network; offline, the
 * creator says that it needs a connection (miniapp `app/mount.ts`).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { precacheUrls } from "./precache.ts";
import { type BudgetResult, miniAppChunkPrefix } from "./size-budget.ts";

/**
 * The start of the chunk's name: the quiz's lazy module `agent/agent.ts`, named by app/build/miniapp-chunks.ts
 * (`assets/miniapp-quiz-agent-<hash>.js`).
 */
export const AGENT_CHUNK = `assets/${miniAppChunkPrefix("quiz")}agent-`;

/** A tool's name (agent-tools `tools/open.ts`): only the assistant's code has it. */
export const AGENT_MARK = "open_in_app";

/** The chunk's stylesheet (the quiz's `styles/agent.css`, imported by `agent/agent.ts`): `assets/agent-<hash>.css`. */
export const AGENT_STYLE = "assets/agent-";

/** A class only that stylesheet has (the banner of a running session). */
export const AGENT_STYLE_MARK = ".quiz-agent-banner";

/** Returns the Workbox `globIgnores` of the assistant's chunk and its stylesheet. */
export function agentGlobIgnores(): string[] {
  return [`${AGENT_CHUNK}*.js`, `${AGENT_STYLE}*.css`];
}

/**
 * Returns the precached addresses that are the assistant's code: the chunk and its stylesheet by their names, any
 * script holding the mark, and any stylesheet with the banner's rules.
 * @param urls - from `precacheUrls`, relative to the build folder
 * @param read - reads a built file's text by its address
 */
export function precachedAgentFiles(urls: readonly string[], read: (url: string) => string): string[] {
  const isNamed = (url: string): boolean => (url.startsWith(AGENT_CHUNK) && url.endsWith(".js")) || (url.startsWith(AGENT_STYLE) && url.endsWith(".css"));
  return urls.filter((url) => isNamed(url) || (url.endsWith(".js") && read(url).includes(AGENT_MARK)) || (url.endsWith(".css") && read(url).includes(AGENT_STYLE_MARK)));
}

/** The assistant's chunks in the build (one; none means the name rule changed and the globIgnores match nothing). */
function builtAgentChunks(distDir: string): string[] {
  const assets = join(distDir, "assets");
  if (!existsSync(assets)) return [];
  return readdirSync(assets).map((file) => `assets/${file}`).filter((file) => file.startsWith(AGENT_CHUNK) && file.endsWith(".js"));
}

/**
 * Checks the built worker: the build has the assistant's chunk, and its precache names neither it, nor its stylesheet,
 * nor any other file with the assistant's code.
 * @param distDir - the build folder; its `service-worker.js`, scripts and stylesheets are read
 */
export function checkAgentNotPrecached(distDir: string): BudgetResult {
  const urls = precacheUrls(readFileSync(join(distDir, "service-worker.js"), "utf8"));
  if (urls.length === 0) return { isWithinBudget: false, totalKb: 0, report: "size-check FAIL: service-worker.js lists no precache entries (has vite-plugin-pwa changed its output?)" };
  const chunks = builtAgentChunks(distDir);
  if (chunks.length === 0) return { isWithinBudget: false, totalKb: 0, report: `size-check FAIL: the build has no ${AGENT_CHUNK}*.js (has the chunk's name changed? scripts/precache-agent.ts)` };
  const found = precachedAgentFiles(urls, (url) => readFileSync(join(distDir, url), "utf8"));
  const isWithinBudget = found.length === 0;
  const report = isWithinBudget
    ? `size-check PASS: the precache (${String(urls.length)} entries) names no code of "Connect an assistant" (${chunks.join(" · ")} is fetched only while its switch is on)`
    : `size-check FAIL: the precache names code of "Connect an assistant" — ${found.join(" · ")} (app/vite.config.ts globIgnores, scripts/precache-agent.ts)`;
  return { isWithinBudget, totalKb: 0, report };
}
