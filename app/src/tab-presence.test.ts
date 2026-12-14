// Unit tests for tab-presence.ts: other tabs of the app answer an ask at once; a page in the back/forward cache does
// not, nor one that can be handed over; no BroadcastChannel means "unknown". Node's own BroadcastChannel plays the other tab.
import { afterEach, describe, expect, it, vi } from "vitest";

/** A fresh copy of the module (its channel is per page) on a window of its own. */
async function freshTab() {
  vi.resetModules();
  const page = new EventTarget();
  vi.stubGlobal("window", page);
  const presence = await import("./tab-presence.ts");
  return { ...presence, page };
}

/** Another tab of the app: answers every ask, and counts the answers it hears. */
function otherTab(name: string) {
  const channel = new BroadcastChannel(name);
  const heard: unknown[] = [];
  channel.addEventListener("message", (event: MessageEvent<unknown>) => {
    heard.push(event.data);
    if (event.data === "ask") channel.postMessage("here");
  });
  return { channel, heard };
}

const opened: BroadcastChannel[] = [];
let leave: (() => void) | null = null;

afterEach(() => {
  leave?.();
  leave = null;
  for (const channel of opened.splice(0)) channel.close();
  vi.unstubAllGlobals();
});

describe("askOtherTabs", () => {
  it("another tab open: 'others', as soon as it answers", async () => {
    const { joinTabs, askOtherTabs, page, TAB_CHANNEL_NAME } = await freshTab();
    joinTabs();
    leave = () => { page.dispatchEvent(new Event("pagehide")); };
    opened.push(otherTab(TAB_CHANNEL_NAME).channel);
    const started = Date.now();
    await expect(askOtherTabs(5_000)).resolves.toBe("others");
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("no other tab: 'alone' once the wait is over", async () => {
    const { joinTabs, askOtherTabs, page } = await freshTab();
    joinTabs();
    leave = () => { page.dispatchEvent(new Event("pagehide")); };
    await expect(askOtherTabs(50)).resolves.toBe("alone");
  });

  it("a tab that can be handed over (hidden, nothing open) stays silent; once it could be hurt, it answers again", async () => {
    const { joinTabs, page, TAB_CHANNEL_NAME } = await freshTab();
    let isFree = true;
    joinTabs(() => isFree);
    leave = () => { page.dispatchEvent(new Event("pagehide")); };
    const asker = new BroadcastChannel(TAB_CHANNEL_NAME);
    opened.push(asker);
    const answers: unknown[] = [];
    asker.addEventListener("message", (event: MessageEvent<unknown>) => { answers.push(event.data); });
    asker.postMessage("ask");
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(answers).toEqual([]);
    isFree = false;
    asker.postMessage("ask");
    await vi.waitFor(() => { expect(answers).toEqual(["here"]); });
  });

  it("this tab answers the others; in the back/forward cache (pagehide) it does not, back on show (pageshow) again", async () => {
    const { joinTabs, page, TAB_CHANNEL_NAME } = await freshTab();
    joinTabs();
    leave = () => { page.dispatchEvent(new Event("pagehide")); };
    const other = otherTab(TAB_CHANNEL_NAME);
    opened.push(other.channel);
    const asker = new BroadcastChannel(TAB_CHANNEL_NAME);
    opened.push(asker);
    const answers: unknown[] = [];
    asker.addEventListener("message", (event: MessageEvent<unknown>) => { answers.push(event.data); });
    asker.postMessage("ask");
    await vi.waitFor(() => { expect(answers.filter((data) => data === "here")).toHaveLength(2); }); // this tab and the other
    page.dispatchEvent(new Event("pagehide"));
    answers.length = 0;
    asker.postMessage("ask");
    await vi.waitFor(() => { expect(answers).toEqual(["here"]); }); // the other tab only
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(answers).toEqual(["here"]);
    page.dispatchEvent(new Event("pageshow"));
    answers.length = 0;
    asker.postMessage("ask");
    await vi.waitFor(() => { expect(answers).toHaveLength(2); });
  });

  it("a message that is not an ask gets no answer", async () => {
    const { joinTabs, page, TAB_CHANNEL_NAME } = await freshTab();
    joinTabs();
    leave = () => { page.dispatchEvent(new Event("pagehide")); };
    const other = otherTab(TAB_CHANNEL_NAME);
    opened.push(other.channel);
    other.channel.postMessage({ kind: "ask" });
    other.channel.postMessage("here");
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    expect(other.heard).toEqual([]);
  });

  it("no BroadcastChannel in the browser: 'unknown', at once (never known to be alone)", async () => {
    vi.resetModules();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("BroadcastChannel", undefined);
    const { joinTabs, askOtherTabs } = await import("./tab-presence.ts");
    joinTabs();
    await expect(askOtherTabs(5_000)).resolves.toBe("unknown");
  });
});
