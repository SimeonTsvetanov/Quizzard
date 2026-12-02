// The heroes' stylesheets as text, for the mascot validator in the browser (the /mascots playground's "Try a new
// mascot"; scripts/mascot-check.ts reads the same files from disk). Only the playground imports it: the app's heroes
// chunk and the exported page never carry this text.
import type { PaintSheets } from "./check/rules-paint.ts";
import paint from "./styles/paint.css?raw";
import palette from "./styles/palette.css?raw";
import rig from "./styles/rig.css?raw";

/** paint.css, palette.css and rig.css as the validator reads them. */
export const MASCOT_SHEETS: PaintSheets = { paint, palette, rig };
