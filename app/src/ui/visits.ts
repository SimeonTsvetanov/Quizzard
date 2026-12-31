// The person's choice about the anonymous visit count (Settings). The counting itself is the pages' own small script,
// scripts/page-assets/visits.js, which reads the same key; it is in the page only while app.config
// `analytics.cloudflareToken` is set.
import { prefs } from "../storage/index.ts";

/** Whether visits of this device are counted. */
export type VisitsChoice = "on" | "off";

/** Whether this build counts visits at all: without its script in the page there is nothing to choose. */
export const hasVisitCount = (): boolean => document.querySelector('script[src$="/visits.js"]') !== null;

/** Returns the saved choice; a person who chose nothing is not counted (legal review 2026-12-31). */
export const getVisitsChoice = (): VisitsChoice => (prefs.get<string>("visits", "off") === "on" ? "on" : "off");

/** Saves the choice; it applies from the next page load. */
export const setVisitsChoice = (choice: VisitsChoice): void => { prefs.set("visits", choice); };
