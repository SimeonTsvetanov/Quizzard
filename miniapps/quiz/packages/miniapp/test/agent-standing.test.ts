// @vitest-environment jsdom
// What the header's mark and the sheet say of a running session (agent/mark.ts, agent/sheet.ts, session.ts `standingOf`):
// "An assistant is connected" only once an assistant is let in. With the door for assistants outside the browser open
// and nobody let in, both say "Waiting for an assistant"; with only the browser's door on, what the page knows of it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountMark } from "../src/agent/mark.ts";
import { joinSession, standingOf } from "../src/agent/session.ts";
import { openAgentSheet } from "../src/agent/sheet.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { connected, letIn, signIn, stubDialogs } from "./agent-remote-door.ts";

const LANGUAGES = ["en", "bg", "de"] as const;

stubDialogs();
afterEach(() => { document.body.replaceChildren(); });

/** Door B connected (nobody let in yet), with the creator and the host's header in the page and the mark in it. */
async function waiting() {
  const made = await connected();
  const header = document.createElement("header");
  document.body.append(header, made.state.app.host);
  // because the test's creator has only what the workspace reads: the host's header is this test's own
  Object.assign(made.state.app.context, { slots: { headerActions: header } });
  mountMark(made.state);
  return made;
}

/** What the mark in the header says to a screen reader, how the session stands, and the word on it. */
function markOf(): { text: string; standing: string | undefined } {
  const mark = document.querySelector<HTMLElement>("header [data-agent-mark]");
  return { text: mark?.querySelector("[role=status] strong")?.textContent ?? "", standing: mark?.dataset["agentBanner"] };
}

const labelOf = (): string => document.querySelector("header [data-agent-open]")?.textContent ?? "";

function stateLine(host: HTMLElement): { text: string; state: string | undefined } {
  const line = host.querySelector<HTMLElement>("[data-agent-state]");
  return { text: line?.textContent ?? "", state: line?.dataset["agentState"] };
}

describe("what a running session is called", () => {
  it("nobody let in through the door outside the browser: waiting, not connected", () => {
    expect(standingOf({ doors: new Set(["remote"]), letIn: 0 })).toBe("waiting");
    expect(standingOf({ doors: new Set(["remote"]), letIn: 1 })).toBe("connected");
    // The browser has the tools: that is all the page knows of its assistant, with or without the other door.
    expect(standingOf({ doors: new Set(["browser"]), letIn: 0 })).toBe("browser");
    expect(standingOf({ doors: new Set(["browser", "remote"]), letIn: 0 })).toBe("browser");
    expect(standingOf({ doors: new Set(["browser", "remote"]), letIn: 2 })).toBe("connected");
    // A session somebody started without a door is that somebody's.
    expect(standingOf({ doors: new Set([""]), letIn: 0 })).toBe("connected");
  });
});

describe("the mark and the sheet's line, door B on", () => {
  it("say \"Waiting for an assistant\" until one is let in, then \"An assistant is connected\", and waiting again when it is dropped", async () => {
    const made = await waiting();
    const host = made.state.app.host;
    openAgentSheet(made.state);
    expect(made.state.session).not.toBeNull();
    expect(markOf()).toEqual({ text: "Waiting for an assistant", standing: "waiting" });
    expect(stateLine(host)).toEqual({ text: "Waiting for an assistant.", state: "waiting" });
    expect(document.body.textContent).not.toContain("An assistant is connected");

    // A sign-in that waits for the person's answer is not connected either: the mark asks for the answer.
    made.relay.last().say({ t: "asking", ...signIn() });
    await vi.waitFor(() => { expect(markOf().standing).toBe("asking"); });
    expect(markOf().text).toBe(AGENT_WORDS.en.remotePendingBanner);
    expect(stateLine(host).text).toBe("Waiting for an assistant.");

    const [link] = letIn(made);
    await vi.waitFor(() => { expect(markOf()).toEqual({ text: "An assistant is connected", standing: "connected" }); });
    expect(stateLine(host)).toEqual({ text: "An assistant is connected.", state: "on" });

    made.door.drop(link?.link ?? "");
    await vi.waitFor(() => { expect(markOf()).toEqual({ text: "Waiting for an assistant", standing: "waiting" }); });
    expect(stateLine(host).text).toBe("Waiting for an assistant.");
  });

  it.each(LANGUAGES)("in %s", async (lang) => {
    const made = await waiting();
    made.state.app.lang = lang;
    for (const changed of made.state.changed) changed();
    expect(markOf().text).toBe({ en: "Waiting for an assistant", bg: "Чака се асистент", de: "Warten auf einen Assistenten" }[lang]);
  });
});

describe("the mark and the sheet's line, only the browser's door on", () => {
  it("say that the browser's assistant can use the tools, not that an assistant is connected", async () => {
    const made = await waiting();
    const host = made.state.app.host;
    made.door.stop();
    expect(made.state.session).toBeNull();
    joinSession(made.state, "browser");
    openAgentSheet(made.state);
    for (const changed of made.state.changed) changed();
    expect(markOf()).toEqual({ text: "This browser's assistant can use Quizmage's tools", standing: "browser" });
    expect(stateLine(host)).toEqual({ text: "This browser's assistant can use Quizmage's tools.", state: "browser" });
  });
});

describe("the mark in the header", () => {
  it("offers the assistant while nothing is connected, says nothing aloud, and opens the window", async () => {
    const made = await waiting();
    made.state.session?.stop();
    expect(markOf()).toEqual({ text: "", standing: undefined });
    expect(labelOf()).toBe("Connect an assistant (Beta)");
    document.querySelector<HTMLElement>("header [data-agent-open]")?.click();
    expect(made.state.app.host.querySelector("dialog[data-agent-sheet]")).not.toBeNull();
  });

  it("says that the assistant is at work while a call runs, and a moment after it", async () => {
    const made = await waiting();
    letIn(made);
    await vi.waitFor(() => { expect(labelOf()).toBe("Assistant connected"); });
    vi.useFakeTimers();
    try {
      const call = made.state.session?.run("get_guide", {});
      expect(labelOf()).toBe("Assistant is working…");
      await call;
      await vi.advanceTimersByTimeAsync(3000);
      expect(labelOf()).toBe("Assistant is working…");
      await vi.advanceTimersByTimeAsync(2000);
      expect(labelOf()).toBe("Assistant connected");
    } finally {
      vi.useRealTimers();
    }
  });

  it("says that the link is lost until it is back", async () => {
    const made = await waiting();
    letIn(made);
    await vi.waitFor(() => { expect(labelOf()).toBe("Assistant connected"); });
    made.state.lost = "lost";
    for (const changed of made.state.changed) changed();
    expect(labelOf()).toBe("Reconnecting…");
    expect(markOf().text).toBe("Reconnecting…");
    made.state.lost = "offline";
    for (const changed of made.state.changed) changed();
    expect(labelOf()).toBe("No internet");
    made.state.lost = null;
    for (const changed of made.state.changed) changed();
    expect(markOf().text).toBe("An assistant is connected");
  });
});
