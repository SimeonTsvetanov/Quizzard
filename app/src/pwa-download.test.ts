// Unit tests for pwa-download.ts: a new version found downloading is told once, and never on the first install.
import { describe, expect, it, vi } from "vitest";
import { type DownloadRegistration, watchDownloads } from "./pwa-download.ts";

/** A registration whose installing worker the test sets; `find()` sends `updatefound` as a check that found one does. */
function registration(installing: object | null = null) {
  const listeners: (() => void)[] = [];
  const fake: DownloadRegistration<object> & { installing: object | null } = {
    installing,
    addEventListener: (_type, listener) => { listeners.push(listener); },
  };
  const find = (worker: object | null): void => {
    fake.installing = worker;
    for (const listener of listeners) listener();
  };
  return { fake, find };
}

describe("watchDownloads", () => {
  it("tells each new worker found installing once — at the start's check, an hourly one, a return to the foreground", () => {
    const { fake, find } = registration();
    const onDownload = vi.fn();
    watchDownloads(fake, { isControlled: () => true, onDownload });
    expect(onDownload).not.toHaveBeenCalled();
    const first = { id: 1 };
    find(first);
    find(first); // the same download reported again
    expect(onDownload).toHaveBeenCalledExactlyOnceWith(first);
    const second = { id: 2 };
    find(second); // a later deploy
    expect(onDownload.mock.calls).toEqual([[first], [second]]);
  });
  it("tells a worker that already installs when the watch starts (the start's check found it first)", () => {
    const installing = { id: 1 };
    const { fake, find } = registration(installing);
    const onDownload = vi.fn();
    watchDownloads(fake, { isControlled: () => true, onDownload });
    find(installing);
    expect(onDownload).toHaveBeenCalledExactlyOnceWith(installing);
  });
  it("never tells the first install (no worker controls the page), nor an event with nothing installing", () => {
    const { fake, find } = registration({ id: 1 });
    const onDownload = vi.fn();
    watchDownloads(fake, { isControlled: () => false, onDownload });
    find({ id: 2 });
    find(null);
    expect(onDownload).not.toHaveBeenCalled();
  });
});
