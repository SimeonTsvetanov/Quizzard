// What the tests of door B share (agent-remote.test.ts, agent-remote-allow.test.ts): a fake creator with the door over
// a fake relay, the row as the sheet draws it, the question as the person sees it, and the steps of a sign-in the
// person lets in. jsdom has no modal dialogs: `stubDialogs` gives it the two calls the question makes.
import type { AllowedLink, LinkAsk } from "@simeonts/quizzard-quiz-agent-link";
import { expect, vi } from "vitest";
import { type RemoteEnv, connectRemoteDoor } from "../src/agent/remote.ts";
import { remoteDoorBody } from "../src/agent/remote-row.ts";
import { type AgentState, createAgentState } from "../src/agent/session.ts";
import { freeName } from "../src/app/library-load.ts";
import { readRemoteDoor } from "../src/storage/agent-door.ts";
import type { InboxStore } from "../src/storage/agent-inbox.ts";
import { takeGame } from "../src/storage/game.ts";
import { type FakeApp, fakeApp } from "./agent-app.ts";
import { type FakeRelay, fakeRelay } from "./agent-relay.ts";

/** A fake creator with "Connect an assistant" on, a fake relay, and door B over it. */
function make(given: { readonly fake?: FakeApp; readonly relay?: FakeRelay; readonly inbox?: InboxStore; readonly pictures?: RemoteEnv["pictures"] } = {}) {
  const fake = given.fake ?? fakeApp();
  Object.assign(fake.app, { host: document.createElement("div"), draw: () => { fake.redraws += 1; } });
  const state = createAgentState(fake.app, { freeName, takeGame });
  const relay = given.relay ?? fakeRelay();
  const env: RemoteEnv = { relay: relay.origin, fetch: relay.fetch, createSocket: relay.createSocket, random: () => 0, now: () => relay.now, isOnline: () => relay.online, isVisible: () => relay.visible, inbox: given.inbox, pictures: given.pictures };
  const door = connectRemoteDoor(state, env);
  const prefs = fake.app.context.storage.prefs;
  return { fake, state, relay, env, door, prefs, memory: () => readRemoteDoor(prefs) };
}

/** A fake creator, its fake relay and door B over them. */
export type Made = ReturnType<typeof make>;

/**
 * A fake creator with "Connect an assistant" on, a fake relay, and door B over it.
 * @param given - a creator or a relay to use in the place of new ones
 */
export function setup(given: Parameters<typeof make>[0] = {}): Made {
  return make(given);
}

/** Waits until the app has opened `count` sockets. */
export async function sockets(relay: FakeRelay, count: number): Promise<void> {
  await vi.waitFor(() => { expect(relay.sockets).toHaveLength(count); });
}

/** Lets the requests and promises on their way settle. */
export const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 5); });

/** "Connect" pressed, the socket made and welcomed, the code shown. */
export async function connected(given?: Parameters<typeof setup>[0]): Promise<Made> {
  const made = setup(given);
  made.door.connect();
  await sockets(made.relay, 1);
  made.relay.last().open();
  made.relay.last().say({ t: "welcome" });
  await vi.waitFor(() => { expect(made.door.code.kind).toBe("shown"); });
  return made;
}

/** The row as the sheet draws it now. */
function readRow(state: AgentState) {
  const body = remoteDoorBody(state);
  if (!(body instanceof HTMLElement)) throw new Error("the row is not an element");
  const text = (selector: string): string | null => body.querySelector(selector)?.textContent ?? null;
  return {
    body,
    status: body.getAttribute("data-agent-remote"),
    line: text("[data-agent-remote-line]"),
    /** The assistants the row lists as let in: where each came from. */
    assistants: [...body.querySelectorAll("[data-agent-link] [data-agent-link-host]")].map((host) => host.textContent),
    code: text("[data-agent-code]"),
    address: text("[data-agent-address]"),
    time: text("[data-agent-code-time]"),
    steps: [...body.querySelectorAll("[data-agent-steps] > li > span")].map((step) => step.textContent),
    buttons: [...body.querySelectorAll("button")].map((button) => button.textContent),
    alert: body.querySelector('[role="alert"]')?.textContent ?? null,
    press: (label: string): void => {
      const button = [...body.querySelectorAll("button")].find((one) => one.textContent === label);
      if (!button) throw new Error(`no button "${label}"`);
      button.click();
    },
  };
}

/** The row as the sheet draws it now. */
export function row(state: AgentState): ReturnType<typeof readRow> {
  return readRow(state);
}

/** The question on show, as the person sees it; `null` when none is. */
export function question(state: AgentState): ReturnType<typeof readQuestion> {
  return readQuestion(state);
}

/** Gives jsdom's dialogs `showModal` and `close` (it has neither): open, and closed with its `close` event. */
export function stubDialogs(): void {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}

/** A sign-in as the relay asks about it; `claude.ai`, calling itself "Claude", unless given otherwise. */
export function signIn(given: Partial<LinkAsk> = {}): LinkAsk {
  return { link: "L".repeat(22), host: "claude.ai", name: "Claude", verified: false, ...given };
}

/** The question on show, as the person sees it; `null` when none is. */
function readQuestion(state: AgentState) {
  const dialog = state.app.host.querySelector<HTMLDialogElement>("dialog[data-agent-ask-dialog]");
  if (dialog === null) return null;
  const text = (selector: string): string | null => dialog.querySelector(selector)?.textContent ?? null;
  const button = (kind: "allow" | "refuse"): HTMLButtonElement => {
    const found = dialog.querySelector<HTMLButtonElement>(`button[data-agent-ask="${kind}"]`);
    if (!found) throw new Error(`the question has no "${kind}" button`);
    return found;
  };
  return {
    dialog,
    link: dialog.dataset["agentAskDialog"],
    title: text("h2"),
    host: text("[data-agent-ask-host]"),
    name: text("[data-agent-ask-name]"),
    /** Everything the question says, in the order it says it. */
    lines: [...dialog.querySelectorAll("h2, p")].map((line) => line.textContent),
    buttons: [...dialog.querySelectorAll("button")].map((one) => one.textContent),
    allow: button("allow"),
    refuse: button("refuse"),
    /** Presses "Let it in" once its first moment is over. */
    letIn: (): void => {
      button("allow").disabled = false;
      button("allow").click();
    },
    /** Escape, Back or a click outside: the dialog closes with no button pressed. */
    dismiss: (): void => { dialog.close(); },
  };
}

/**
 * An assistant typed the code and the person let it in from the row: the relay asks, the app allows, the relay
 * confirms and lists it beside the ones let in before.
 * @returns the relay's list after it
 */
export function letIn(made: { readonly relay: FakeRelay; readonly state: AgentState; readonly door: ReturnType<typeof connectRemoteDoor> }, given: Partial<LinkAsk> = {}): AllowedLink[] {
  const asked = signIn(given);
  const socket = made.relay.last();
  socket.say({ t: "asking", ...asked });
  made.door.allow(asked.link);
  expect(socket.framesOf("allow").at(-1)).toEqual({ t: "allow", link: asked.link });
  const links = [...made.door.assistants, { ...asked, since: made.relay.now }];
  socket.say({ t: "linked", host: asked.host });
  socket.say({ t: "links", links });
  return links;
}
