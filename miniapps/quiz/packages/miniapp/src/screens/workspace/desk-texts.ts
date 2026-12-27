// The English texts of the workspace come with its own code, not with the creator's first open (scripts/size-check.ts
// holds that to a budget): imported, for what it does, by the workspace's door (index.ts) before anything is drawn.
// Bulgarian and German are whole in their own chunks (i18n/translate.ts).
import { enDesk } from "../../i18n/en-desk.ts";
import { addEnglish } from "../../i18n/translate.ts";

addEnglish(enDesk);
