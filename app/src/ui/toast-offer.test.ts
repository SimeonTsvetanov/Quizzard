// @vitest-environment jsdom
// Unit tests for the Home offer slot of toast.ts (code review 2026-12-13): it is announced on its first showing only,
// and while it is set a mini-app's modal that opens or closes in a tool gets no empty toast island.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../i18n/index.ts", () => ({ t: (key: string) => key }));

/** A fresh copy of the toast module (its slots are per page) over Home's own region. */
async function freshHome() {
  vi.resetModules();
  const outlet = document.createElement("main");
  outlet.setAttribute("data-outlet", "");
  const pageRegion = document.createElement("div");
  const attributes: readonly (readonly [string, string])[] = [["class", "toast-region"], ["role", "status"], ["aria-live", "polite"], ["data-toasts", ""]];
  for (const [name, value] of attributes) pageRegion.setAttribute(name, value);
  document.body.replaceChildren(outlet, pageRegion);
  const toast = await import("./toast.ts");
  const region = document.querySelector<HTMLElement>("body > [data-toasts]");
  if (region === null) throw new Error("no region");
  return { ...toast, region };
}

const OFFER = { message: "Install Quizmage as an app", persistent: true, action: { label: "Install", run: () => undefined } };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-tool");
});

describe("the Home offer and the screen reader", () => {
  it("is announced on its first showing; its returns after another note are silent, the next note is announced again", async () => {
    const { setHomeOffer, showToast, region } = await freshHome();
    setHomeOffer(OFFER);
    expect(region.querySelector(".toast--offer")).not.toBeNull();
    expect(region.getAttribute("aria-live")).toBe("polite");
    showToast({ message: "Copied" });
    expect(region.querySelector(".toast--offer")).toBeNull();
    expect(region.getAttribute("aria-live")).toBe("polite"); // "Copied" is announced
    vi.advanceTimersByTime(3_000); // the note ends: the offer is back
    const back = region.querySelector(".toast--offer");
    expect(back).not.toBeNull();
    expect(region.getAttribute("aria-live")).toBe("off");
    expect(back?.querySelector("button")?.textContent).toBe("Install"); // still reachable and labelled
    showToast({ message: "Copied" });
    expect(region.getAttribute("aria-live")).toBe("polite");
    setHomeOffer(null);
    expect(region.getAttribute("aria-live")).toBe("polite");
  });
});

describe("the Home offer in a tool", () => {
  it("a mini-app's modal that opens or closes gets no empty toast island", async () => {
    const { setHomeOffer, relocateToasts } = await freshHome();
    setHomeOffer(OFFER);
    document.documentElement.dataset["tool"] = "scores";
    await Promise.resolve(); // the screen watcher sends the offer away (a MutationObserver)
    expect(document.querySelector(".toast--offer")).toBeNull();
    const outlet = document.querySelector("[data-outlet]");
    const modal = document.createElement("div");
    modal.setAttribute("role", "dialog");
    const miniApp = document.createElement("section");
    miniApp.dataset["miniapp"] = "scores";
    miniApp.append(modal);
    outlet?.append(miniApp);
    relocateToasts();
    expect(modal.querySelector("[data-shell-island]")).toBeNull();
  });
});

describe("a background note that waited behind another (DECISIONS 2026-12-15: the download note)", () => {
  it("is dropped when its turn comes if it is no longer true; one that is still true shows", async () => {
    const { showToast, region } = await freshHome();
    let isDownloading = true;
    showToast({ message: "Round deleted", action: { label: "Undo", run: () => undefined } });
    showToast({ message: "Downloading", background: true, overTools: true, isCurrent: () => isDownloading });
    expect(region.textContent).toContain("Round deleted"); // it never replaces an Undo
    isDownloading = false;
    vi.advanceTimersByTime(6_000); // the Undo ends: the download is over by now
    expect(region.textContent).not.toContain("Downloading");
    showToast({ message: "Copied" });
    showToast({ message: "Downloading", background: true, overTools: true, isCurrent: () => true });
    vi.advanceTimersByTime(3_000);
    expect(region.textContent).toContain("Downloading");
  });
});

// Code review 2026-12-15: one slot holds the note that waits; the download note took the place of "Updated to …".
describe("a waiting note due over tools keeps its place", () => {
  it("a later background note does not replace a waiting 'Updated to …': it shows when the Undo ends", async () => {
    const { showToast, region } = await freshHome();
    showToast({ message: "Round deleted", action: { label: "Undo", run: () => undefined } });
    showToast({ message: "Updated to 1.0.0", background: true, overTools: true, action: { label: "What's new", run: () => undefined } });
    showToast({ message: "Downloading", background: true, overTools: true, isCurrent: () => true });
    showToast({ message: "Ready to work offline", background: true });
    vi.advanceTimersByTime(6_000);
    expect(region.textContent).toContain("Updated to 1.0.0");
  });
  it("one that is no longer true gives its place to the next", async () => {
    const { showToast, region } = await freshHome();
    let isDownloading = true;
    showToast({ message: "Round deleted", action: { label: "Undo", run: () => undefined } });
    showToast({ message: "Downloading", background: true, overTools: true, isCurrent: () => isDownloading });
    isDownloading = false;
    showToast({ message: "Updated to 1.0.0", background: true, overTools: true });
    vi.advanceTimersByTime(6_000);
    expect(region.textContent).toContain("Updated to 1.0.0");
  });
});
