import type { Messages } from "./en.ts";

/** German texts of the Teams screen: same keys as en, style per docs/languages/GLOSSARY-de.md; by Claude, not yet read by a native speaker (SPEC D3, "beta"). */
export const deTeams: Messages["teams"] = {
  title: "Teams",
  hint: "{{min}} bis {{max}} Teams. Gib jedem Team einen Namen.",
  name: "Name von Team {{n}}",
  add: "Team hinzufügen",
  remove: "{{name}} entfernen",
  heroes: "Helden",
  heroesHint: "Jedes Team bekommt einen Helden auf der Bühne.",
};
