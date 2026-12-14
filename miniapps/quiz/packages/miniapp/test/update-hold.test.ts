// @vitest-environment jsdom
// Updates held off while the creator works (app/update-hold.ts, dom/file-picker.ts; DECISIONS 2026-12-14, code review):
// a task holds them until it ends however it ends, and a file picker from the tap until its change or cancel — or,
// in a browser without `cancel`, a moment after the person is back on the page.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MiniAppContext } from "../src/contract.ts";
import { updateHold, whileHeld } from "../src/app/update-hold.ts";
import { PICKER_RETURN_MS, openFilePicker } from "../src/dom/file-picker.ts";

/** A hold that counts what is held. */
function counter() {
  let held = 0;
  const hold = vi.fn(() => {
    held += 1;
    let isOn = true;
    return () => {
      if (!isOn) return;
      isOn = false;
      held -= 1;
    };
  });
  return { hold, held: () => held };
}

/** Makes the page report `state` as its visibility and tells it so. */
function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** Opened pickers: a file input's click() opens nothing in jsdom, so it is counted instead. */
const opened = vi.fn();

/** A hidden file input whose click() is counted in {@link opened}. */
function fileInput(): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "file";
  input.addEventListener("click", opened);
  document.body.append(input);
  return input;
}

afterEach(() => {
  document.body.replaceChildren();
  setVisibility("visible");
  vi.useRealTimers();
  opened.mockClear();
});

describe("whileHeld", () => {
  it("holds updates while the task runs and lets go when it ends, also when it fails", async () => {
    const { hold, held } = counter();
    let finish: () => void = () => undefined;
    const running = whileHeld(hold, () => new Promise<string>((resolve) => { finish = () => { resolve("done"); }; }));
    expect(held()).toBe(1);
    finish();
    await expect(running).resolves.toBe("done");
    expect(held()).toBe(0);
    await expect(whileHeld(hold, () => Promise.reject(new Error("export failed")))).rejects.toThrow("export failed");
    expect(held()).toBe(0);
  });
});

describe("updateHold", () => {
  it("uses the host's hold, and holds nothing where the host has none (the member is optional)", () => {
    const release = vi.fn();
    const holdUpdates = vi.fn(() => release);
    // because only `shell.holdUpdates` is read here, not a full context
    const withHold = { shell: { holdUpdates } } as unknown as MiniAppContext;
    updateHold(withHold)()();
    expect(holdUpdates).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    // because only `shell` is read here, not a full context
    const without = { shell: {} } as unknown as MiniAppContext;
    expect(() => { updateHold(without)()(); }).not.toThrow();
  });
});

describe("openFilePicker", () => {
  it("holds updates from the tap until a file is picked", () => {
    const { hold, held } = counter();
    const input = fileInput();
    openFilePicker(input, hold);
    expect(opened).toHaveBeenCalledOnce();
    expect(held()).toBe(1);
    input.dispatchEvent(new Event("change"));
    expect(held()).toBe(0);
  });
  it("lets go when the picker is cancelled", () => {
    const { hold, held } = counter();
    const input = fileInput();
    openFilePicker(input, hold);
    input.dispatchEvent(new Event("cancel"));
    expect(held()).toBe(0);
  });
  it("on a phone the picker hides the page: held all the while; without a cancel event it lets go a moment after the page is back", async () => {
    vi.useFakeTimers();
    const { hold, held } = counter();
    const input = fileInput();
    openFilePicker(input, hold);
    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(60_000); // as long as the person looks for a file
    expect(held()).toBe(1);
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(PICKER_RETURN_MS - 1);
    expect(held()).toBe(1); // the picker's change may still come
    await vi.advanceTimersByTimeAsync(1);
    expect(held()).toBe(0);
  });
  it("a file picked late after the return: the reading's own hold starts before the picker's ends", async () => {
    vi.useFakeTimers();
    const { hold, held } = counter();
    const input = fileInput();
    let reading: Promise<void> = Promise.resolve();
    let finish: () => void = () => undefined;
    input.addEventListener("change", () => { reading = whileHeld(hold, () => new Promise<void>((resolve) => { finish = resolve; })); });
    openFilePicker(input, hold);
    window.dispatchEvent(new Event("focus")); // back from a computer's picker
    input.dispatchEvent(new Event("change"));
    expect(held()).toBe(1); // the reading's
    await vi.advanceTimersByTimeAsync(PICKER_RETURN_MS);
    expect(held()).toBe(1);
    finish();
    await reading;
    expect(held()).toBe(0);
  });
});
