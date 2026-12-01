import type { Messages } from "./en.ts";

/** Bulgarian texts of the Teams screen (its switch "Герои" since H-15): spread into bg.ts as `teams`. */
export const bgTeams: Messages["teams"] = {
  title: "Отбори",
  hint: "От {{min}} до {{max}} отбора. Напишете името на всеки отбор.",
  name: "Име на отбор {{n}}",
  add: "Добави отбор",
  remove: "Премахни {{name}}",
  heroes: "Герои",
  heroesHint: "Всеки отбор получава герой на сцената.",
};
