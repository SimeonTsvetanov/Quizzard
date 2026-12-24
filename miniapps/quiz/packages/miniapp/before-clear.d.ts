// Type boundary of the creator's `beforeClear` hook (contract `MiniAppEntry.beforeClear`): the shell's `tsc` reads only
// this file and the contract, never the sources behind it; Vite bundles `src/before-clear.ts`.
import type { MiniAppContext } from "./src/contract.ts";

declare const beforeClear: (prefs: MiniAppContext["storage"]["prefs"]) => Promise<void>;
export default beforeClear;
