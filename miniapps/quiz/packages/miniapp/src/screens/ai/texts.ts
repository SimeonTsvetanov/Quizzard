// The English texts of the AI windows come with the windows' own code, not with the creator's first open
// (scripts/size-check.ts holds that to a budget): this module is imported, for what it does, by the windows' one door
// (index.ts), and it hands them to the translator before any window is drawn. Bulgarian and German are whole in
// their own chunks, fetched only while they are on show (i18n/translate.ts).
import { enAi } from "../../i18n/en-ai.ts";
import { addEnglish } from "../../i18n/translate.ts";

addEnglish(enAi);
