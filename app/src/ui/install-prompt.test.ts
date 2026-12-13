// Unit tests for install-prompt.ts: the captured prompt is used once, every answer of the browser ends in an outcome.
import { afterEach, describe, expect, it, vi } from "vitest";
import { askToInstall, capturePrompt, forgetPrompt, hasPrompt, isPromptEvent, onPromptArrived, takePrompt, type PromptEvent } from "./install-prompt.ts";

/** A prompt event whose `prompt()` and `userChoice` the test decides. */
function promptEvent(prompt: () => Promise<unknown>, userChoice: Promise<{ outcome: string }>): PromptEvent {
  return { prompt: vi.fn(prompt), userChoice };
}

const never = <T>(): Promise<T> => new Promise<T>(() => undefined);

afterEach(() => { forgetPrompt(); });

describe("capture and take", () => {
  it("an event is taken once: the second take finds nothing", () => {
    capturePrompt(promptEvent(() => Promise.resolve(), never()));
    expect(hasPrompt()).toBe(true);
    expect(takePrompt()).not.toBeNull();
    expect(hasPrompt()).toBe(false);
    expect(takePrompt()).toBeNull();
  });
  it("a new event re-arms and tells the listeners; a stopped listener hears nothing", () => {
    const heard = vi.fn();
    const stop = onPromptArrived(heard);
    capturePrompt(promptEvent(() => Promise.resolve(), never()));
    expect(heard).toHaveBeenCalledOnce();
    takePrompt();
    stop();
    capturePrompt(promptEvent(() => Promise.resolve(), never()));
    expect(heard).toHaveBeenCalledOnce();
    expect(hasPrompt()).toBe(true);
  });
  it("recognises an event by its prompt() and userChoice only", () => {
    expect(isPromptEvent(promptEvent(() => Promise.resolve(), never()))).toBe(true);
    expect(isPromptEvent(new Event("beforeinstallprompt"))).toBe(false);
    expect(isPromptEvent({ prompt: "no", userChoice: Promise.resolve() })).toBe(false);
    expect(isPromptEvent(null)).toBe(false);
  });
});

describe("askToInstall", () => {
  it("accepted", async () => {
    await expect(askToInstall(promptEvent(() => Promise.resolve(), Promise.resolve({ outcome: "accepted" })))).resolves.toBe("accepted");
  });
  it("dismissed", async () => {
    await expect(askToInstall(promptEvent(() => Promise.resolve(), Promise.resolve({ outcome: "dismissed" })))).resolves.toBe("dismissed");
  });
  it("a rejected prompt() is a refusal, even when userChoice never settles", async () => {
    await expect(askToInstall(promptEvent(() => Promise.reject(new DOMException("no gesture", "NotAllowedError")), never()))).resolves.toBe("refused");
  });
  it("a prompt() that throws at once is a refusal", async () => {
    await expect(askToInstall(promptEvent(() => { throw new Error("spent"); }, never()))).resolves.toBe("refused");
  });
  it("a userChoice that rejects later is handled too (no unhandled rejection)", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    let reject: (reason: Error) => void = () => undefined;
    const choice = new Promise<{ outcome: string }>((_resolve, rejectChoice) => { reject = rejectChoice; });
    const outcome = askToInstall(promptEvent(() => Promise.reject(new Error("refused")), choice));
    reject(new Error("later"));
    await expect(outcome).resolves.toBe("refused");
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
  it("a browser that never answers leaves the outcome open", async () => {
    const outcome = askToInstall(promptEvent(() => never(), never()));
    const first = await Promise.race([outcome, new Promise((resolve) => { setTimeout(() => { resolve("open"); }, 10); })]);
    expect(first).toBe("open");
  });
});
