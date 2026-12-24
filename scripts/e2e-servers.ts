// The servers Playwright starts for an e2e run (playwright*.config.ts `webServer`): the app's preview and, for "Play
// online" and "Connect an assistant", a Worker in wrangler's local workerd. Each is started as the tool itself — never
// through `pnpm`, which starts its command in a process group of its own: Playwright stops a server by signalling the
// group of the command it started, so behind `pnpm` neither wrangler nor workerd nor Vite ever got the signal. They
// ended only when their pipes closed, after the run had already returned, and a run that was cut short left them
// behind (workerd as defunct processes). And each is asked to stop (SIGTERM) and given time to: wrangler then stops
// workerd and waits for it; whatever is still there after that is killed.
import { join } from "node:path";

/** The repo's root. */
const ROOT = join(import.meta.dirname, "..");

/** How a server is stopped: asked first, killed if it has not gone within the time. */
export const STOP = { signal: "SIGTERM", timeout: 10_000 } as const;

/** What Playwright needs of a server this file starts. */
export interface StartedServer {
  readonly command: string;
  /** The folder the command runs in: the package whose own `node_modules` holds the tool. */
  readonly cwd: string;
  readonly gracefulShutdown: typeof STOP;
}

/**
 * The app's preview (`vite preview`, the `preview` script of app/package.json) on a port of its own.
 * @param port - the port; the run stops when it is taken
 */
export function previewServer(port: number | string): StartedServer {
  return { command: `node node_modules/vite/bin/vite.js preview --port ${String(port)} --strictPort`, cwd: join(ROOT, "app"), gracefulShutdown: STOP };
}

/**
 * A service's Worker in wrangler's local workerd (`wrangler dev`).
 * @param service - the folder under services/
 * @param args - what follows `wrangler dev` on the command line
 */
export function workerServer(service: "agents" | "rooms", args: string): StartedServer {
  return { command: `node node_modules/wrangler/bin/wrangler.js dev ${args}`, cwd: join(ROOT, "services", service), gracefulShutdown: STOP };
}
