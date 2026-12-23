// @vitest-environment jsdom
// What the banner and the sheet say of a running session (agent/banner.ts, agent/sheet.ts, session.ts `standingOf`):
// "An assistant is connected" only once an assistant is let in. With the door for assistants outside the browser open
// and nobody let in, both say "Waiting for an assistant"; with only the browser's door on, what the page knows of it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountBanner } from "../src/agent/banner.ts";
import { joinSession, standingOf } from "../src/agent/session.ts";
import { openAgentSheet } from "../src/agent/sheet.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { connected, letIn, signIn, stubDialogs } from "./agent-remote-door.ts";

const LANGUAGES = ["en", "bg", "de"] as const;

stubDialogs();
// jsdom lays nothing out and has no ResizeObserver: the banner only measures itself with it.
Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: class { observe(): void { /* nothing to measure */ } disconnect(): void { /* nothing to stop */ } } });
afterEach(() => { document.body.replaceChildren(); });

/** Door B connected (nobody let in yet), with the creator in the page and its banner mounted. */
async function waiting() {
  const made = await connected();
  document.body.append(made.state.app.host);
  mountBanner(made.state);
  return made;
}

function bannerOf(host: HTMLElement): { text: string; standing: string | undefined } {
  const banner = host.querySelector<HTMLElement>("[data-agent-banner]");
  return { text: banner?.querySelector("strong")?.textContent ?? "", standing: banner?.dataset["agentBanner"] };
}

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

describe("the banner and the sheet's line, door B on", () => {
  it("say \"Waiting for an assistant\" until one is let in, then \"An assistant is connected\", and waiting again when it is dropped", async () => {
    const made = await waiting();
    const host = made.state.app.host;
    openAgentSheet(made.state);
    expect(made.state.session).not.toBeNull();
    expect(bannerOf(host)).toEqual({ text: "Waiting for an assistant", standing: "waiting" });
    expect(stateLine(host)).toEqual({ text: "Waiting for an assistant.", state: "waiting" });
    expect(host.textContent).not.toContain("An assistant is connected");

    // A sign-in that waits for the person's answer is not connected either: the banner asks for the answer.
    made.relay.last().say({ t: "asking", ...signIn() });
    await vi.waitFor(() => { expect(bannerOf(host).standing).toBe("asking"); });
    expect(bannerOf(host).text).toBe(AGENT_WORDS.en.remotePendingBanner);
    expect(stateLine(host).text).toBe("Waiting for an assistant.");

    const [link] = letIn(made);
    await vi.waitFor(() => { expect(bannerOf(host)).toEqual({ text: "An assistant is connected", standing: "connected" }); });
    expect(stateLine(host)).toEqual({ text: "An assistant is connected.", state: "on" });

    made.door.drop(link?.link ?? "");
    await vi.waitFor(() => { expect(bannerOf(host)).toEqual({ text: "Waiting for an assistant", standing: "waiting" }); });
    expect(stateLine(host).text).toBe("Waiting for an assistant.");
  });

  it.each(LANGUAGES)("in %s", async (lang) => {
    const made = await waiting();
    made.state.app.lang = lang;
    for (const changed of made.state.changed) changed();
    expect(bannerOf(made.state.app.host).text).toBe({ en: "Waiting for an assistant", bg: "Чака се асистент", de: "Warten auf einen Assistenten" }[lang]);
  });
});

describe("the banner and the sheet's line, only the browser's door on", () => {
  it("say that the browser's assistant can use the tools, not that an assistant is connected", async () => {
    const made = await waiting();
    const host = made.state.app.host;
    made.door.stop();
    expect(made.state.session).toBeNull();
    joinSession(made.state, "browser");
    openAgentSheet(made.state);
    for (const changed of made.state.changed) changed();
    expect(bannerOf(host)).toEqual({ text: "This browser's assistant can use Quizmage's tools", standing: "browser" });
    expect(stateLine(host)).toEqual({ text: "This browser's assistant can use Quizmage's tools.", state: "browser" });
  });
});
