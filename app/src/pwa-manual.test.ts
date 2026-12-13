// Unit tests for pwa-manual.ts: what "Check for updates" finds, with small stubs for the worker.
import { describe, expect, it, vi } from "vitest";
import { DOWNLOAD_STALL_MS, type InstallingWorker, type ManualRegistration, type ManualStage, findUpdate, isManualCheckRunning, runManualCheck, whenInstalled } from "./pwa-manual.ts";

/** A worker whose state the test moves; `to` tells its listeners. */
function worker(state: ServiceWorkerState): InstallingWorker & { to(next: ServiceWorkerState): void } {
  const listeners: (() => void)[] = [];
  const stub = {
    state,
    addEventListener: (_name: string, listener: () => void) => { listeners.push(listener); },
    to(next: ServiceWorkerState) {
      stub.state = next;
      for (const listener of listeners) listener();
    },
  };
  // because only the state and its change event matter here, not a real ServiceWorker
  return stub as unknown as InstallingWorker & { to(next: ServiceWorkerState): void };
}

interface Parts { waiting?: boolean; installing?: ReturnType<typeof worker>; afterUpdate?: (registration: { waiting: unknown; installing: unknown }) => void }

function setup({ waiting = false, installing, afterUpdate }: Parts = {}, isOnline = true, status = 200) {
  const registration: { waiting: unknown; installing: unknown; update: () => Promise<void> } = {
    waiting: waiting ? {} : null,
    installing: installing ?? null,
    update: vi.fn(() => { afterUpdate?.(registration); return Promise.resolve(); }),
  };
  const fetchScript = vi.fn(() => Promise.resolve({ status }));
  const run = () => findUpdate({ swUrl: "sw.js", registration: registration as unknown as ManualRegistration, isOnline: () => isOnline, fetchScript });
  return { registration, fetchScript, run };
}

describe("whenInstalled", () => {
  it("is true once the worker is installed and false when the install fails", async () => {
    const good = worker("installing");
    const first = whenInstalled(good);
    good.to("installed");
    await expect(first).resolves.toBe(true);
    const bad = worker("installing");
    const second = whenInstalled(bad);
    bad.to("redundant");
    await expect(second).resolves.toBe(false);
    await expect(whenInstalled(worker("activated"))).resolves.toBe(true);
  });
});

describe("findUpdate", () => {
  it("finds a version that already waits without asking the server", async () => {
    const { run, fetchScript } = setup({ waiting: true });
    await expect(run()).resolves.toBe("found");
    expect(fetchScript).not.toHaveBeenCalled();
  });

  it("says latest when the server has nothing new", async () => {
    const { run, registration } = setup();
    await expect(run()).resolves.toBe("latest");
    expect(registration.update).toHaveBeenCalledOnce();
  });

  it("finds the version the check brings, once it has finished installing", async () => {
    const incoming = worker("installing");
    const { run, registration } = setup({ afterUpdate: (found) => { found.installing = incoming; } });
    const result = run();
    await vi.waitFor(() => { expect(registration.update).toHaveBeenCalledOnce(); });
    registration.waiting = {};
    incoming.to("installed");
    await expect(result).resolves.toBe("found");
  });

  it("says failed when the new version fails to install (it used to say latest: DECISIONS 2026-12-13)", async () => {
    const incoming = worker("installing");
    const { run, registration } = setup({ afterUpdate: (found) => { found.installing = incoming; } });
    const result = run();
    await vi.waitFor(() => { expect(registration.update).toHaveBeenCalledOnce(); });
    incoming.to("redundant");
    await expect(result).resolves.toBe("failed");
  });

  it("says stalled when the download has not finished in time (the pinned note must not stay until the browser gives up)", async () => {
    vi.useFakeTimers();
    const incoming = worker("installing");
    const { registration, fetchScript } = setup({ installing: incoming });
    const result = findUpdate({ swUrl: "sw.js", registration: registration as unknown as ManualRegistration, isOnline: () => true, fetchScript });
    await vi.advanceTimersByTimeAsync(DOWNLOAD_STALL_MS - 1);
    incoming.to("installing"); // still downloading
    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    await expect(result).resolves.toBe("stalled");
    expect(fetchScript).not.toHaveBeenCalled();
  });

  it("a download that ends before the stall time is found as usual", async () => {
    const incoming = worker("installing");
    const { registration, fetchScript } = setup({ installing: incoming });
    const result = findUpdate({ swUrl: "sw.js", registration: registration as unknown as ManualRegistration, isOnline: () => true, fetchScript, stallAfterMs: 50 });
    registration.waiting = {};
    incoming.to("installed");
    await expect(result).resolves.toBe("found");
  });

  it("says offline when the device is offline or the server does not answer 200", async () => {
    await expect(setup({}, false).run()).resolves.toBe("offline");
    await expect(setup({}, true, 503).run()).resolves.toBe("offline");
  });
});

describe("runManualCheck: the stages a person sees", () => {
  /** A check whose server brings a new version that installs when the test says so. */
  function slowNewVersion() {
    const incoming = worker("installing");
    const { registration, fetchScript } = setup({ afterUpdate: (found) => { found.installing = incoming; } });
    const stages: ManualStage[] = [];
    const options = { swUrl: "sw.js", registration: registration as unknown as ManualRegistration, isOnline: () => true, fetchScript };
    const finish = (): void => {
      registration.waiting = {};
      incoming.to("installed");
    };
    return { options, stages, finish, show: (stage: ManualStage) => { stages.push(stage); } };
  }

  it("checking, then downloading until the new version is installed, then found", async () => {
    const { options, stages, finish, show } = slowNewVersion();
    const result = runManualCheck(options, show);
    await vi.waitFor(() => { expect(stages).toEqual(["checking", "downloading"]); });
    expect(isManualCheckRunning()).toBe(true);
    finish();
    await expect(result).resolves.toBe("found");
    expect(isManualCheckRunning()).toBe(false);
  });

  it("a second tap while it runs starts nothing new: it shows the running stage again", async () => {
    const { options, stages, finish, show } = slowNewVersion();
    const first = runManualCheck(options, show);
    await vi.waitFor(() => { expect(stages.at(-1)).toBe("downloading"); });
    await expect(runManualCheck(options, show)).resolves.toBe("running");
    expect(stages).toEqual(["checking", "downloading", "downloading"]);
    expect(options.fetchScript).toHaveBeenCalledOnce();
    finish();
    await expect(first).resolves.toBe("found");
  });

  it("a version that was already downloading in the background shows the download at once", async () => {
    const incoming = worker("installing");
    const { registration, fetchScript } = setup({ installing: incoming });
    const stages: ManualStage[] = [];
    const result = runManualCheck({ swUrl: "sw.js", registration: registration as unknown as ManualRegistration, isOnline: () => true, fetchScript }, (stage) => { stages.push(stage); });
    expect(stages).toEqual(["checking", "downloading"]);
    registration.waiting = {};
    incoming.to("installed");
    await expect(result).resolves.toBe("found");
    expect(fetchScript).not.toHaveBeenCalled();
  });

  it("latest and offline end the check without a download stage", async () => {
    const stages: ManualStage[] = [];
    const latest = setup();
    await expect(runManualCheck({ swUrl: "sw.js", registration: latest.registration as unknown as ManualRegistration, isOnline: () => true, fetchScript: latest.fetchScript }, (stage) => { stages.push(stage); })).resolves.toBe("latest");
    await expect(runManualCheck({ swUrl: "sw.js", registration: latest.registration as unknown as ManualRegistration, isOnline: () => false, fetchScript: latest.fetchScript }, (stage) => { stages.push(stage); })).resolves.toBe("offline");
    expect(stages).toEqual(["checking", "checking"]);
    expect(isManualCheckRunning()).toBe(false);
  });
});
