// "Connect an assistant" in the creator (docs/agents/SPEC.md §4a; PLAN AG-02, AG-03): the chunk app/mount.ts asks
// for only while the beta switch is on (`#/quiz?agent=on`, storage/agent-switch.ts). It puts the assistant's mark into
// the header, which opens the sheet, and gives a door the session to run tools in (`startAgentSession`). With the switch off none of this is fetched (PLAN fence 2).
import "../styles/agent.css";
import type { App } from "../app/state.ts";
import { mountNotice } from "./inbox-notice.ts";
import { mountMark } from "./mark.ts";
import { mountUndos } from "./undos.ts";
import type { AgentServices } from "./desk.ts";
import { createAgentState, startAgentSession } from "./session.ts";
import { resumeRemoteDoor } from "./remote.ts";
import { resumeBrowserDoor } from "./webmcp.ts";

export type { AgentServices } from "./desk.ts";
export { purgeUndos, takeQuizUndos } from "./agent-kept.ts";
export { forgetRemoteDoor } from "./remote.ts";
export { type AgentSession, type LogEntry, startAgentSession } from "./session.ts";
export { DOORS, type Door } from "./sheet.ts";

/** The global the e2e build hangs its test door on (tests/e2e/quiz-agent.spec.ts); no other build has it. */
const E2E_DOOR = "quizzardE2eAgent";

/**
 * Turns "Connect an assistant" on in a mounted creator: its mark in the header and — in the e2e build only — the door the tests call tools through. Ends with the creator.
 * @param app - the mounted creator
 * @param services - functions of the creator's own chunk the assistant's workspace uses
 */
export function connectAgent(app: App, services: AgentServices): void {
  if (app.signal.aborted || app.isAgentOn) return;
  const state = createAgentState(app, services);
  mountMark(state);
  mountNotice(state);
  void mountUndos(state);
  app.isAgentOn = true;
  // The browser's own assistant, where the person let it in before on this device (webmcp.ts).
  resumeBrowserDoor(state);
  // An assistant outside the browser, where its door was on before on this device (remote.ts).
  resumeRemoteDoor(state);
  if (import.meta.env.MODE === "e2e") {
    Reflect.set(globalThis, E2E_DOOR, {
      start: (): void => { startAgentSession(app); },
      run: (name: string, input: unknown) => startAgentSession(app).run(name, input),
      stop: (): void => { state.session?.stop(); },
    });
  }
  app.signal.addEventListener("abort", () => {
    app.isAgentOn = false;
    if (import.meta.env.MODE === "e2e") Reflect.deleteProperty(globalThis, E2E_DOOR);
  }, { once: true });
}
