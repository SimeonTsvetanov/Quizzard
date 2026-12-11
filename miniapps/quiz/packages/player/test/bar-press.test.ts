// @vitest-environment jsdom
// A bar button (ui/bar.ts) runs its command once per press: the second tap of a double tap is no second press
// (D-10 of the 2026-12-11 audit: a double tap on Start went past the Teams screen), a key press is one.
import { describe, expect, it, vi } from "vitest";
import { barButton } from "../src/ui/bar.ts";

describe("a bar button", () => {
  it("runs on a press and on a key press, not on the second tap of a double tap", () => {
    const run = vi.fn();
    const button = barButton("right", "Next", run);
    button.dispatchEvent(new MouseEvent("click", { detail: 1 }));
    button.dispatchEvent(new MouseEvent("click", { detail: 2 }));
    button.dispatchEvent(new MouseEvent("click", { detail: 0 }));
    expect(run).toHaveBeenCalledTimes(2);
  });
});
