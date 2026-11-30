// Entry of the exported page's heroes bundle (build.ts: an IIFE named `QuizzardHeroes`, its own inline
// script and style before the player's): the heroes' stylesheets and their API. The player's script reads
// the API from that global (src/standalone.ts), so the page has its heroes from the first frame.
import "./styles/index.css";

export { heroes } from "./index.ts";
