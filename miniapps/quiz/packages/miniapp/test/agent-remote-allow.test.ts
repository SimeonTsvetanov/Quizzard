// @vitest-environment jsdom
// The app allows each sign-in (agents SPEC §4b; agent/remote.ts, agent/remote-ask.ts, agent/remote-row.ts) against a
// fake relay: a typed code alone lets nobody in. The question — where the sign-in went back to first, the name as a
// claim, "Refuse" as the safe way out —, the row while a sign-in waits, the person's three answers as frames, a
// question closed without an answer, a link lost while one waits, the list of the assistants let in and the end of
// one of them, a name written to mislead, and the relay's `bye silent`.
import { ASSISTANT_NAME_MAX, PENDING_LINK_MS } from "@simeonts/quizzard-quiz-agent-link";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALLOW_WAIT_MS, ASK_SETTLE_MS } from "../src/agent/remote-links.ts";
import { ASK_ARM_MS, askAllow } from "../src/agent/remote-ask.ts";
import { openAgentSheet } from "../src/agent/sheet.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { connected, letIn, question, row, settle, signIn, sockets, stubDialogs } from "./agent-remote-door.ts";

const en = AGENT_WORDS.en;
const LINK = "L".repeat(22);
const OTHER = "M".repeat(22);

/** Connected, with the creator's element in the page, so that the focus can be looked at. */
async function inPage() {
  const made = await connected();
  document.body.append(made.state.app.host);
  return made;
}

/** The frames of the person's answers the app sent on the newest socket. */
function answers(made: Awaited<ReturnType<typeof connected>>): unknown[] {
  return made.relay.last().frames().filter((frame) => frame.t === "allow" || frame.t === "refuse" || frame.t === "drop");
}

stubDialogs();
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("the relay asks about a sign-in", () => {
  it("the question opens at once: the host first, the name as a claim nobody checked, what a yes gives; Refuse has the focus", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    const asked = question(made.state);
    expect(asked?.lines).toEqual([
      "Let this assistant in?",
      "claude.ai",
      "It calls itself “Claude” — the name is not checked.",
      "It will be able to read, make and change your quizzes while Quizmage is open here. With Quizmage closed it can still make a new quiz, which is added by itself when you next open Quizzes here. Say yes only if you just connected it yourself. What it reads goes to the company that runs it.",
    ]);
    expect(asked?.buttons).toEqual(["Refuse", "Let it in"]);
    expect(document.activeElement).toBe(asked?.refuse);
    expect([asked?.dialog.getAttribute("role"), asked?.dialog.open, asked?.link]).toEqual(["alertdialog", true, LINK]);
    // Nothing was answered for the person.
    expect(answers(made)).toEqual([]);
  });

  it("a name the relay read from the client's own address is shown without the warning; a client with no name gets no line", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn({ verified: true }) });
    expect(question(made.state)?.name).toBe("It is registered as “Claude”.");
    question(made.state)?.refuse.click();
    made.relay.last().say({ t: "asking", ...signIn({ link: OTHER, name: "" }) });
    expect(question(made.state)?.lines).toEqual(["Let this assistant in?", "claude.ai", en.remoteAskText]);
  });

  it("the code is used up: it leaves the row, and the row shows who waits, with the question's own buttons", async () => {
    const made = await inPage();
    expect(row(made.state).code).toBe("ABCD-EFGH");
    made.relay.last().say({ t: "asking", ...signIn() });
    const shown = row(made.state);
    const waiting = shown.body.querySelector(`[data-agent-pending="${LINK}"]`);
    expect([made.door.code.kind, shown.code, shown.steps]).toEqual(["none", null, []]);
    expect([...(waiting?.querySelectorAll("p") ?? [])].map((line) => line.textContent)).toEqual(["An assistant is waiting to be let in:", "claude.ai", "It calls itself “Claude” — the name is not checked."]);
    expect(shown.buttons).toEqual(["Refuse", "Let it in", "Stop"]);
    expect(made.door.pending).toEqual([signIn()]);
    expect(made.door.assistants).toEqual([]);
  });

  it("“Let it in” takes no press in the question's first moment: a tap on its way to the screen underneath allows nothing", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    const asked = question(made.state);
    expect(asked?.allow.disabled).toBe(true);
    asked?.allow.click();
    expect(answers(made)).toEqual([]);
    vi.advanceTimersByTime(ASK_ARM_MS);
    expect(asked?.allow.disabled).toBe(false);
  });

  it("no question over a game: the sign-in waits in the row", async () => {
    const made = await inPage();
    Object.assign(made.fake.app, { route: { screen: "play", quiz: "q" } });
    made.relay.last().say({ t: "asking", ...signIn() });
    expect([question(made.state), made.door.pending.length]).toEqual([null, 1]);
  });

  it("speaks the creator's language", async () => {
    const made = await inPage();
    Object.assign(made.fake.app, { lang: "bg" });
    made.relay.last().say({ t: "asking", ...signIn() });
    expect(question(made.state)?.lines).toEqual(["Да пусна ли този асистент?", "claude.ai", "Нарича се „Claude“ — името не е проверено.", AGENT_WORDS.bg.remoteAskText]);
    expect(question(made.state)?.buttons).toEqual(["Откажи", "Пусни го"]);
  });
});

describe("Let it in", () => {
  it("sends allow with the sign-in's id and closes the question; the relay's list then names the assistant, since when, with its own Disconnect", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    question(made.state)?.letIn();
    expect(answers(made)).toEqual([{ t: "allow", link: LINK }]);
    expect([question(made.state), made.door.pending]).toEqual([null, []]);
    // Until the relay says so, nobody is listed.
    expect(row(made.state).assistants).toEqual([]);
    made.relay.last().say({ t: "linked", host: "claude.ai" });
    made.relay.last().say({ t: "links", links: [{ ...signIn(), since: made.relay.now }] });
    const shown = row(made.state);
    const listed = shown.body.querySelector(`[data-agent-link="${LINK}"]`);
    expect([...(listed?.querySelectorAll("p") ?? [])].map((line) => line.textContent)).toEqual(["claude.ai", "It calls itself “Claude” — the name is not checked.", expect.stringMatching(/^Connected since today, \d\d:\d\d/)]);
    expect([listed?.querySelector("button")?.textContent, listed?.querySelector("button")?.getAttribute("aria-label")]).toEqual(["Disconnect", "Disconnect claude.ai"]);
    expect([shown.code, shown.steps, shown.buttons]).toEqual([null, [], ["Disconnect", "Add another assistant", "Stop"]]);
  });

  it("is said in the list of what was done and in a toast: “Assistant connected: host”", async () => {
    const made = await inPage();
    letIn(made);
    expect(made.fake.toasts.map((toast) => toast.message)).toContain("Assistant connected: claude.ai");
    expect(made.state.log).toEqual([{ at: new Date(made.relay.now).toISOString(), tool: "", title: "", outcome: "done", host: "claude.ai" }]);
    openAgentSheet(made.state);
    expect([...(made.state.sheet?.element.querySelectorAll("[data-agent-log] > li") ?? [])].map((line) => line.querySelector(".quiz-agent-log-what")?.textContent)).toEqual(["Assistant connected: claude.ai"]);
  });

  it("from the row does the same as from the question, and closes the question", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    row(made.state).press("Let it in");
    expect(answers(made)).toEqual([{ t: "allow", link: LINK }]);
    expect(question(made.state)).toBeNull();
  });

  it("for a sign-in whose ten minutes were just over at the relay: nothing comes back, and the person is told to connect again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    made.door.allow(LINK);
    vi.advanceTimersByTime(ALLOW_WAIT_MS);
    expect(made.fake.toasts.at(-1)?.message).toBe("That request had ended. Connect the assistant again with a new code.");
    expect([made.door.pending, made.door.assistants]).toEqual([[], []]);
  });

  it("confirmed in time says nothing of the kind", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const made = await inPage();
    letIn(made);
    vi.advanceTimersByTime(ALLOW_WAIT_MS * 2);
    expect(made.fake.toasts.map((toast) => toast.message)).not.toContain(en.remoteGone);
  });

  it("is not sent for an id the relay did not ask about", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    made.door.allow(OTHER);
    made.door.refuse(OTHER);
    made.door.drop(OTHER);
    expect(answers(made)).toEqual([]);
  });
});

describe("Refuse", () => {
  it("sends refuse, takes the sign-in off the row and offers a new code; nobody is let in", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    question(made.state)?.refuse.click();
    expect(answers(made)).toEqual([{ t: "refuse", link: LINK }]);
    const shown = row(made.state);
    expect([question(made.state), made.door.pending, shown.assistants, shown.steps.length, shown.buttons]).toEqual([null, [], [], 3, ["Copy", "Get a code", "Stop"]]);
    expect(made.memory().host).toBeNull();
  });

  it("from the row does the same", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    row(made.state).press("Refuse");
    expect(answers(made)).toEqual([{ t: "refuse", link: LINK }]);
    expect(question(made.state)).toBeNull();
  });
});

describe("the question closed without an answer (Escape, Back, a click outside)", () => {
  it("allows nothing and refuses nothing: the sign-in keeps waiting in the row and behind “Answer” under the header", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    question(made.state)?.dismiss();
    expect(answers(made)).toEqual([]);
    expect([question(made.state), made.door.pending.length, row(made.state).buttons]).toEqual([null, 1, ["Refuse", "Let it in", "Stop"]]);
    // "Answer" under the header opens the same question again.
    expect(made.state.asking).not.toBeNull();
    made.state.asking?.();
    expect(question(made.state)?.host).toBe("claude.ai");
    question(made.state)?.dismiss();
    row(made.state).press("Let it in");
    expect(answers(made)).toEqual([{ t: "allow", link: LINK }]);
    expect(made.state.asking).toBeNull();
  });

  it("a click on the backdrop is the same: no answer", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    question(made.state)?.dialog.click();
    expect([question(made.state), answers(made), made.door.pending.length]).toEqual([null, [], 1]);
  });

  it("ends by itself after its ten minutes, as it does at the relay", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    vi.advanceTimersByTime(PENDING_LINK_MS - 1);
    expect([made.door.pending.length, question(made.state) === null]).toEqual([1, false]);
    vi.advanceTimersByTime(1);
    expect([made.door.pending, question(made.state), made.state.asking, answers(made)]).toEqual([[], null, null, []]);
  });

  it("the next sign-in that waits is asked about once the first is answered", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    made.relay.last().say({ t: "asking", ...signIn({ link: OTHER, host: "chatgpt.com", name: "ChatGPT" }) });
    expect([question(made.state)?.host, made.door.pending.length]).toEqual(["claude.ai", 2]);
    question(made.state)?.refuse.click();
    expect(question(made.state)?.host).toBe("chatgpt.com");
    question(made.state)?.dismiss();
    expect([question(made.state), made.door.pending.map((one) => one.host)]).toEqual([null, ["chatgpt.com"]]);
  });
});

describe("a link lost while a sign-in waits", () => {
  it("the sign-in stays in the row; when the relay asks again after the welcome, the question is there again — also one that was closed", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    question(made.state)?.dismiss();
    made.relay.last().lose();
    expect([made.door.status, made.door.pending.length, question(made.state)]).toEqual(["away", 1, null]);
    await sockets(made.relay, 2);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    made.relay.last().say({ t: "links", links: [] });
    expect(question(made.state)).toBeNull();
    made.relay.last().say({ t: "asking", ...signIn() });
    expect([question(made.state)?.host, made.door.pending.length]).toEqual(["claude.ai", 1]);
    question(made.state)?.letIn();
    expect(answers(made)).toEqual([{ t: "allow", link: LINK }]);
  });

  it("an answer while the link is down is not lost in silence: the person is told, and the sign-in keeps waiting", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    const first = made.relay.last();
    first.lose();
    // The question stays on show through the loss.
    expect(question(made.state)?.host).toBe("claude.ai");
    question(made.state)?.refuse.click();
    expect(made.fake.toasts.at(-1)?.message).toBe("Not connected just now. Try again in a moment.");
    expect([made.door.pending.length, question(made.state), first.framesOf("refuse")]).toEqual([1, null, []]);
  });

  it("one the relay does not ask about again has ended there: it leaves the row a moment after the welcome", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn() });
    made.relay.last().say({ t: "asking", ...signIn({ link: OTHER, host: "chatgpt.com" }) });
    made.relay.last().lose();
    await vi.advanceTimersByTimeAsync(2_000);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    made.relay.last().say({ t: "links", links: [] });
    made.relay.last().say({ t: "asking", ...signIn({ link: OTHER, host: "chatgpt.com" }) });
    expect(made.door.pending.map((one) => one.host)).toEqual(["claude.ai", "chatgpt.com"]);
    vi.advanceTimersByTime(ASK_SETTLE_MS);
    expect([made.door.pending.map((one) => one.host), question(made.state)?.host]).toEqual([["chatgpt.com"], "chatgpt.com"]);
  });
});

describe("the assistants the person let in", () => {
  it("are what the relay lists, never what the device remembers", async () => {
    const made = await inPage();
    const links = letIn(made);
    expect(made.memory().host).toBe("claude.ai");
    // Ended elsewhere (pushed out by a ninth sign-in): the relay's list is empty, so is the row, and a code is offered.
    made.relay.last().say({ t: "links", links: [] });
    const shown = row(made.state);
    expect([shown.assistants, shown.steps.length, shown.buttons, made.memory().host]).toEqual([[], 3, ["Copy", "Get a code", "Stop"], null]);
    made.relay.last().say({ t: "links", links });
    expect(row(made.state).assistants).toEqual(["claude.ai"]);
  });

  it("Disconnect on one of two sends drop for that one; the other stays, and no key is discarded", async () => {
    const made = await inPage();
    letIn(made);
    const both = letIn(made, { link: OTHER, host: "chatgpt.com", name: "ChatGPT", verified: true });
    expect(row(made.state).assistants).toEqual(["claude.ai", "chatgpt.com"]);
    const { key } = made.memory();
    const listed = row(made.state).body.querySelector(`[data-agent-link="${LINK}"] button`);
    if (!(listed instanceof HTMLButtonElement)) throw new Error("the first assistant has no button");
    listed.click();
    expect(answers(made).at(-1)).toEqual({ t: "drop", link: LINK });
    // It leaves the list at once; the relay's own list says the same a moment later.
    expect(row(made.state).assistants).toEqual(["chatgpt.com"]);
    made.relay.last().say({ t: "links", links: both.filter((one) => one.link !== LINK) });
    expect([row(made.state).assistants, made.memory().key, made.memory().host, made.door.status, made.relay.postsTo("/link/forget")]).toEqual([["chatgpt.com"], key, "chatgpt.com", "on", []]);
  });

  it("Disconnect on the last one leaves the door on and offers a code for the next", async () => {
    const made = await inPage();
    letIn(made);
    made.door.drop(LINK);
    made.relay.last().say({ t: "links", links: [] });
    const shown = row(made.state);
    expect([made.door.status, shown.assistants, shown.buttons, made.memory().host]).toEqual(["on", [], ["Copy", "Get a code", "Stop"], null]);
  });

  it("Stop forgets who was let in and who waits, with the question", async () => {
    const made = await inPage();
    letIn(made);
    made.relay.last().say({ t: "asking", ...signIn({ link: OTHER, host: "chatgpt.com" }) });
    expect(question(made.state)).not.toBeNull();
    made.door.stop();
    expect([made.door.assistants, made.door.pending, question(made.state), made.state.asking]).toEqual([[], [], null, null]);
  });

  it("a second connection lists them again only when the relay does", async () => {
    const made = await inPage();
    const links = letIn(made);
    made.relay.last().lose();
    // While the link is away the last list stays on show.
    expect(row(made.state).assistants).toEqual(["claude.ai"]);
    await sockets(made.relay, 2);
    made.relay.last().open();
    made.relay.last().say({ t: "welcome" });
    made.relay.last().say({ t: "links", links: [] });
    expect(row(made.state).assistants).toEqual([]);
    made.relay.last().say({ t: "links", links });
    expect(row(made.state).assistants).toEqual(["claude.ai"]);
  });
});

describe("a name written to mislead", () => {
  const RLO = "\u202E";
  const hostile = `Claude ${RLO}ia.edualc <img src=x onerror=alert(1)> ${"A".repeat(200)}`;

  it("is shown as text, without what turns the eye around, and cut to a line — in the question", async () => {
    const made = await inPage();
    // Past the reader of frames, as if it had let the name through: the question cleans it again.
    const asked = askAllow(made.state, { ...signIn(), name: hostile }, () => undefined);
    const shown = question(made.state);
    expect(shown?.dialog.querySelector("img")).toBeNull();
    expect(shown?.name).not.toContain(RLO);
    expect(shown?.name).toContain("<img src=x onerror=alert(1)>");
    const named = /“(.*)”/su.exec(shown?.name ?? "")?.[1] ?? "";
    expect([named.length <= ASSISTANT_NAME_MAX, named.endsWith("…")]).toEqual([true, true]);
    // The host stays the first thing said, and the warning the last word about the name.
    expect([shown?.lines[1], shown?.name?.endsWith("— the name is not checked.")]).toEqual(["claude.ai", true]);
    asked.close();
  });

  it("with markup in it, as the relay lets it through, is text in the question, in the row and in the list", async () => {
    const made = await inPage();
    const name = "<b>Claude</b> (claude.ai)";
    made.relay.last().say({ t: "asking", ...signIn({ name }) });
    expect([question(made.state)?.dialog.querySelector("b"), question(made.state)?.name]).toEqual([null, `It calls itself “${name}” — the name is not checked.`]);
    const waiting = row(made.state).body;
    expect([waiting.querySelector("b"), waiting.querySelector("[data-agent-link-name]")?.textContent]).toEqual([null, `It calls itself “${name}” — the name is not checked.`]);
    made.door.allow(LINK);
    made.relay.last().say({ t: "links", links: [{ ...signIn({ name }), since: made.relay.now }] });
    const listed = row(made.state).body;
    expect([listed.querySelector("b"), listed.querySelector("[data-agent-link-name]")?.textContent]).toEqual([null, `It calls itself “${name}” — the name is not checked.`]);
  });

  it("that the reader of frames refuses never reaches the person at all", async () => {
    const made = await inPage();
    made.relay.last().say({ t: "asking", ...signIn({ name: hostile }) });
    made.relay.last().say({ t: "asking", ...signIn({ name: "x".repeat(200) }) });
    expect([question(made.state), made.door.pending]).toEqual([null, []]);
  });
});

describe("the relay closes the link because the app did not answer (bye silent)", () => {
  it("says so in the row, ends the session, tries nothing by itself, and “Connect again” opens it with the same key", async () => {
    const made = await inPage();
    letIn(made);
    const before = made.memory();
    made.relay.last().say({ t: "bye", why: "silent" });
    const shown = row(made.state);
    expect([made.door.status, made.state.session, made.memory()]).toEqual(["silent", null, before]);
    expect([shown.alert, shown.buttons, shown.assistants]).toEqual(["The link was closed because this app did not answer the assistant. Connect again.", ["Connect again", "Stop"], []]);
    await settle();
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(made.relay.sockets).toHaveLength(1);
    shown.press("Connect again");
    await sockets(made.relay, 2);
    made.relay.last().open();
    expect(made.relay.last().framesOf("hello")[0]?.key).toBe(before.key);
    made.relay.last().say({ t: "welcome" });
    await settle();
    // Somebody was let in before: no new code is drawn.
    expect([made.door.status, made.relay.postsTo("/link/code").length]).toEqual(["on", 1]);
  });
});
