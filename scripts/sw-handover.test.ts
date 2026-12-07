// Unit tests for the generated sw-handover.js (PLAN T-02): run in a fake service worker scope, it
// skips waiting only when a cache of an older site exists and deletes exactly those caches on activate.
// The sample is the 2025 site this app replaced at github.io/Quizzard/ (its browser test ran until 0.53.2;
// on its own domain the app has no older site, so app.config lists no names — DECISIONS 2026-12-07).
import { runInNewContext } from "node:vm";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { app, type AppConfig } from "../app.config.ts";
import { swHandoverScript } from "./sw-handover.ts";

type Listener = (event: { waitUntil: (promise: Promise<unknown>) => void }) => void;

interface WorkerRun {
  readonly skipped: boolean;
  readonly remaining: readonly string[];
}

/** Runs sw-handover.js in a fake worker whose Cache Storage holds `names`, then fires install + activate. */
async function installAndActivate(names: readonly string[], { failing = false, config = SAMPLE }: { failing?: boolean; config?: Pick<AppConfig, "legacyCacheNames"> } = {}): Promise<WorkerRun> {
  const listeners = new Map<string, Listener[]>();
  const stored = new Set(names);
  const skipWaiting = vi.fn(() => Promise.resolve());
  const caches = {
    keys: () => (failing ? Promise.reject(new Error("blocked")) : Promise.resolve([...stored])),
    delete: (name: string) => Promise.resolve(stored.delete(name)),
  };
  const self = {
    addEventListener: (type: string, listener: Listener) => { listeners.set(type, [...(listeners.get(type) ?? []), listener]); },
    skipWaiting,
  };
  runInNewContext(swHandoverScript(config), { self, caches, Promise });
  for (const type of ["install", "activate"]) {
    const pending: Promise<unknown>[] = [];
    for (const listener of listeners.get(type) ?? []) listener({ waitUntil: (promise) => { pending.push(promise); } });
    await Promise.all(pending);
  }
  return { skipped: skipWaiting.mock.calls.length > 0, remaining: [...stored] };
}

/** Every cache name the 2025 site's workers used (branch `legacy-2025`). */
const LEGACY: readonly string[] = [
  "quizzard-v1.0.1", "quizzard-static-v1.0.1", "quizzard-v2.1", "quizzard-simple", "quizzard-fixed-theme-2025",
  "quizzard-mint-icons-2025", "quizzard-favicons-new-logo-2024", "quizzard-complete-icons-2025", "quizzard-cache-v1",
];
const SAMPLE: Pick<AppConfig, "legacyCacheNames"> = { legacyCacheNames: LEGACY };
const ORIGIN = "https://simeontsvetanov.github.io";
const OWN_PRECACHE = `quizzard-precache-v2-${ORIGIN}/Quizzard/`;
const OTHER_APPS = [`teamsync-precache-v2-${ORIGIN}/teamsync-random-team-generator/`, `gg-counter-precache-v2-${ORIGIN}/GG-counter/`];

describe("swHandoverScript", () => {
  it("this app lists no older site: its worker always waits for Reload and deletes nothing", async () => {
    const config: Pick<AppConfig, "legacyCacheNames"> = app;
    expect(config.legacyCacheNames ?? []).toEqual([]);
    expect(await installAndActivate([...LEGACY, OWN_PRECACHE], { config })).toEqual({ skipped: false, remaining: [...LEGACY, OWN_PRECACHE] });
  });

  it("the live 2025 worker's cache → takes over at once and deletes it", async () => {
    expect(await installAndActivate(["quizzard-complete-icons-2025", OWN_PRECACHE])).toEqual({ skipped: true, remaining: [OWN_PRECACHE] });
  });

  it("an older 2025 version (sw.js era, two caches) → both deleted", async () => {
    expect(await installAndActivate(["quizzard-v1.0.1", "quizzard-static-v1.0.1"])).toEqual({ skipped: true, remaining: [] });
  });

  it("a later update of the new app (no 2025 cache) → waits for Reload, deletes nothing", async () => {
    expect(await installAndActivate([OWN_PRECACHE])).toEqual({ skipped: false, remaining: [OWN_PRECACHE] });
  });

  it("a first install (no caches) waits as usual", async () => {
    expect(await installAndActivate([])).toEqual({ skipped: false, remaining: [] });
  });

  it("other apps on the shared origin are never touched, even next to a 2025 cache", async () => {
    const result = await installAndActivate([...OTHER_APPS, "quizzard-cache-v1", "quizzard-cache-v2"]);
    expect(result).toEqual({ skipped: true, remaining: [...OTHER_APPS, "quizzard-cache-v2"] });
  });

  it("a Cache Storage error is swallowed: the worker waits as usual and deletes nothing", async () => {
    expect(await installAndActivate(["quizzard-cache-v1"], { failing: true })).toEqual({ skipped: false, remaining: ["quizzard-cache-v1"] });
  });

  it("property: deletes exactly the 2025 names and skips waiting iff one was there", async () => {
    const name = fc.oneof(fc.constantFrom(...LEGACY, OWN_PRECACHE, ...OTHER_APPS), fc.string({ maxLength: 40 }));
    await fc.assert(
      fc.asyncProperty(fc.uniqueArray(name, { maxLength: 12 }), async (names) => {
        const legacy = names.filter((n) => LEGACY.includes(n));
        const result = await installAndActivate(names);
        expect(result.skipped).toBe(legacy.length > 0);
        expect(result.remaining).toEqual(names.filter((n) => !LEGACY.includes(n)));
      }),
    );
  });
});
