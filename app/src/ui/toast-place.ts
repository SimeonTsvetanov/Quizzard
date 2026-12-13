// Where a toast goes and what the page around it is doing (ui/toast.ts): the region of the topmost open modal or the
// page's own, whether a tool is open, whether Home is settled for its offer, whether fonts still load, where focus is.
import { isBusy } from "../state.ts";
import { h } from "./dom.ts";
import { islandRegion, topMiniAppModal } from "./toast-island.ts";

/** Whether a tool is on screen (router/screen.ts sets `data-tool` on the root while one is). */
export function isToolOpen(): boolean {
  return document.documentElement.hasAttribute("data-tool");
}

/** Home is on show and settled: no tool, the launch splash is over (ui/splash.ts) and nothing is busy. */
export function isHomeSettled(region: HTMLElement): boolean {
  const root = document.documentElement;
  return !root.hasAttribute("data-tool") && !root.hasAttribute("data-splash") && !isBusy() && region.matches("body > [data-toasts]");
}

/** Whether the page still waits for a font (never true where the browser has no font loading API). */
export function isLoadingFonts(): boolean {
  return (document.fonts as FontFaceSet | undefined)?.status === "loading";
}

/** Returns a new, empty polite toast region; dialog.ts puts one in every sheet. */
export function createToastRegion(): HTMLDivElement {
  return h("div", { class: "toast-region", role: "status", "aria-live": "polite", "data-toasts": "" });
}

/**
 * The region inside the topmost open modal (created on demand): a shell `<dialog>` first — it is in the
 * top layer, above anything a mini-app renders — then a mini-app's own dialog, else the page's region.
 */
export function currentRegion(): HTMLElement | null {
  const dialog = [...document.querySelectorAll("dialog")].filter((d) => d.matches(":modal")).at(-1);
  if (dialog) return dialog.querySelector<HTMLElement>(":scope > [data-toasts]") ?? dialog.appendChild(createToastRegion());
  const miniAppModal = topMiniAppModal();
  if (miniAppModal) return islandRegion(miniAppModal, createToastRegion);
  return document.querySelector<HTMLElement>("body > [data-toasts]");
}

/** Focus is inside `element` — also when it sits in a shadow root (toast-island.ts), whose focus the document only sees as its host. */
export function hasFocusWithin(element: HTMLElement): boolean {
  const root = element.getRootNode();
  const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
  return element.contains(active);
}
