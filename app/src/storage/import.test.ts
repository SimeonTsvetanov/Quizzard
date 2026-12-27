// Import reads and checks the whole file before anything is written (audit 2026-12-11 F-11): Settings asks to replace
// the data only for a file that can be imported, and a refused file leaves the browser's storage as it was.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../config.ts";
import { planArea, readArea } from "./areas.ts";
import { exportAll, readImport } from "./index.ts";

/** A localStorage stand-in that records every write. */
function fakeStorage(): { readonly store: Map<string, string>; readonly setItem: ReturnType<typeof vi.fn> } {
  const store = new Map<string, string>();
  const setItem = vi.fn((key: string, value: string) => { store.set(key, value); });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem,
    removeItem: (key: string) => { store.delete(key); },
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() { return store.size; },
  });
  return { store, setItem };
}

const fileOf = (contents: string): File => new File([contents], "data.json", { type: "application/json" });
const codeOf = async (promise: Promise<unknown>): Promise<string> => promise.then(() => "ok", (error: unknown) => (error instanceof Error ? error.message : "?"));

let storage: ReturnType<typeof fakeStorage>;
beforeEach(() => { storage = fakeStorage(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("readImport", () => {
  it("refuses a broken file, another app's file and one whose tools are too big, writing nothing", async () => {
    const huge = { size: Number.MAX_SAFE_INTEGER, write: () => 1 };
    expect(await codeOf(readImport(fileOf("not json")))).toBe("IMPORT_INVALID");
    expect(await codeOf(readImport(fileOf("[]")))).toBe("IMPORT_INVALID");
    expect(await codeOf(readImport(fileOf(JSON.stringify({ app: "someone-else" }))))).toBe("NOT_THIS_APP");
    expect(await codeOf(readImport(fileOf(JSON.stringify({ app: app.id, prefs: [] }))))).toBe("IMPORT_INVALID");
    expect(await codeOf(readImport(fileOf(JSON.stringify({ app: app.id, tools: { teams: {} } })), () => huge))).toBe("IMPORT_TOO_BIG");
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("writes nothing until the plan's write runs, then the preferences and every tool's entries", async () => {
    const tool = { size: 2, write: vi.fn(() => 3) };
    const plan = await readImport(fileOf(JSON.stringify({ app: app.id, prefs: { theme: "dark" }, tools: { teams: { a: "b" } } })), () => tool);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(tool.write).not.toHaveBeenCalled();
    expect(plan.write()).toBe(4);
    expect(tool.write).toHaveBeenCalledOnce();
    expect([...storage.store.values()]).toContain(JSON.stringify("dark"));
  });
});

// Until 0.85.0 the file held the keys of a room and of the assistants' relay (legal review 2026-12-27).
describe("what stays on this device", () => {
  const area = { prefix: "tool:v1:", deviceOnly: { keys: ["agent.remote"], parts: ["online"] } };
  const game = { teams: ["Foxes"], online: { pin: "123456", key: "secret-room" } };

  it("keeps the keys of a server's session out of an export file, and the rest in", async () => {
    localStorage.setItem(`${app.id}:v1:join`, JSON.stringify({ token: "secret-seat" }));
    localStorage.setItem("tool:v1:agent.remote", JSON.stringify({ key: "secret-relay" }));
    localStorage.setItem("tool:v1:game.a", JSON.stringify(game));
    const text = await exportAll({ tool: readAreaOf() }).text();
    expect(text).not.toContain("secret-");
    expect(readAreaOf()).toEqual({ "tool:v1:game.a": JSON.stringify({ teams: ["Foxes"] }) });
  });

  it("does not take them from an older file either", async () => {
    const older = { "tool:v1:agent.remote": JSON.stringify({ key: "secret-relay" }), "tool:v1:game.a": JSON.stringify(game) };
    const plan = await readImport(fileOf(JSON.stringify({ app: app.id, prefs: { join: { token: "secret-seat" } }, tools: { tool: older } })), (_id, data) => planArea(area, data));
    plan.write();
    expect([...storage.store]).toEqual([["tool:v1:game.a", JSON.stringify({ teams: ["Foxes"] })]]);
  });

  /** The area's part of an export; `Object.keys(localStorage)` lists a real browser's keys, so the stand-in lends them. */
  function readAreaOf(): Record<string, string> {
    for (const [key, value] of storage.store) Object.defineProperty(localStorage, key, { value, enumerable: true, configurable: true });
    return readArea(area);
  }
});
