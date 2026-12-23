// The beta switch of "Connect an assistant" (storage/agent-switch.ts; agents PLAN fence 2): off for everyone, on or
// off from the address the tool was opened with, kept on this device.
import { describe, expect, it } from "vitest";
import { AGENT_SWITCH_KEY, agentSwitch, readAgentSwitch, writeAgentSwitch } from "../src/storage/agent-switch.ts";

/** The area's preferences over a plain map. */
function fakePrefs(start: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(start));
  return {
    data,
    prefs: {
      get: <T>(key: string, fallback: T): T => (data.has(key) ? (data.get(key) as T) : fallback),
      set: (key: string, value: unknown) => {
        data.set(key, value);
        return true;
      },
      remove: (key: string) => { data.delete(key); },
    },
  };
}

describe("the switch on this device", () => {
  it("is off until turned on, and off leaves nothing stored", () => {
    const { data, prefs } = fakePrefs();
    expect(readAgentSwitch(prefs)).toBe(false);
    writeAgentSwitch(prefs, true);
    expect([readAgentSwitch(prefs), data.get(AGENT_SWITCH_KEY)]).toEqual([true, true]);
    writeAgentSwitch(prefs, false);
    expect([readAgentSwitch(prefs), data.size]).toEqual([false, 0]);
  });

  it("is on only for a stored true", () => {
    for (const kept of [false, "true", 1, null, {}]) expect(readAgentSwitch(fakePrefs({ [AGENT_SWITCH_KEY]: kept }).prefs)).toBe(false);
  });
});

describe("the switch's flag in the address", () => {
  it("turns it on, and it stays on for a later visit without the flag", () => {
    const { prefs } = fakePrefs();
    expect(agentSwitch(prefs, "#/quiz")).toBe(false);
    expect(agentSwitch(prefs, "#/quiz?agent=on")).toBe(true);
    expect(agentSwitch(prefs, "#/quiz")).toBe(true);
    expect(agentSwitch(prefs, "#/quiz?topic=Movies")).toBe(true);
  });

  it("turns it off again", () => {
    const { data, prefs } = fakePrefs({ [AGENT_SWITCH_KEY]: true });
    expect(agentSwitch(prefs, "#/quiz?online=on&agent=off")).toBe(false);
    expect(data.size).toBe(0);
  });

  it.each(["agent=yes", "agent=", "agent=ON", "agents=on"])("%s changes nothing", (query) => {
    expect(agentSwitch(fakePrefs().prefs, `#/quiz?${query}`)).toBe(false);
    expect(agentSwitch(fakePrefs({ [AGENT_SWITCH_KEY]: true }).prefs, `#/quiz?${query}`)).toBe(true);
  });
});
