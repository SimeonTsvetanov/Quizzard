// Fixtures of the mascot validator's tests: the repo's registry and stylesheets, and "Stichy as a new mascot" —
// the repo without Stichy, with his drawing, his paint and palette blocks and his entry as the additions an AI
// would hand in (MASCOT-FORMAT.md §7, the worked example).
import { readFileSync } from "node:fs";
import type { MascotBase, MascotInput } from "../../src/heroes/check/index.ts";
import { bg } from "../../src/heroes/words/bg.ts";
import { de } from "../../src/heroes/words/de.ts";
import { en } from "../../src/heroes/words/en.ts";
import { MASCOTS } from "../../src/mascots.ts";

const HEROES = new URL("../../src/heroes/", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, HEROES), "utf8");

/** The repo's registry and stylesheets. */
export const REPO: MascotBase = {
  mascots: MASCOTS,
  words: { en: en.magic, bg: bg.magic, de: de.magic },
  paint: read("styles/paint.css"),
  palette: read("styles/palette.css"),
  rig: read("styles/rig.css"),
};

/** Every drawing of heroes/art by file name. */
export const ARTS: Readonly<Record<string, string>> = Object.fromEntries(MASCOTS.map((mascot) => [`${mascot.id}.svg`, read(`art/${mascot.id}.svg`)]));

/** Cuts the block that starts at the line holding `from` up to (not including) the next blank line or `/* ||` heading. */
function block(css: string, from: string): string {
  const lines = css.split("\n");
  const start = lines.findIndex((line) => line.includes(from));
  const end = lines.findIndex((line, index) => index > start && (line.trim() === "" || line.includes("/* ||")));
  return lines.slice(start, end).join("\n");
}

const STICHY_PAINT = block(REPO.paint, "/* || Stichy");
const STICHY_PALETTE = block(REPO.palette, "/* Stichy");

/** Stichy's entry as an AI writes it: the line of mascots.ts plus the words of the new family "bear". */
export const STICHY_ENTRY = `{
  id: "stichy", family: "bear", name: "Stichy",
  cup: { selector: ".ch-head", dx: 0 },
  root: { "--fx-ox": "26px", "--ch-wave-x": "-38px", "--ch-wave-y": "-34px" },
  words: { en: "throw stitched hearts at {{b}}", bg: "замеря {{b}} с плюшени сърчица", de: "bewirft {{b}} mit Plüschherzen" },
},`;

/** The repo as it was before Stichy: no Stichy in the registry, the words or the stylesheets. */
export const WITHOUT_STICHY: MascotBase = {
  ...REPO,
  mascots: MASCOTS.filter((mascot) => mascot.id !== "stichy"),
  words: { en: withoutBear(en.magic), bg: withoutBear(bg.magic), de: withoutBear(de.magic) },
  paint: REPO.paint.replace(STICHY_PAINT, ""),
  palette: REPO.palette.replace(STICHY_PALETTE, ""),
};

function withoutBear(magic: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(magic).filter(([family]) => family !== "bear"));
}

/** Stichy's drawing and additions as a new mascot (the entry still as text, read by each test). */
export const STICHY: Omit<MascotInput, "entry"> & { readonly svg: string; readonly paint: string; readonly palette: string } = {
  svg: read("art/stichy.svg"),
  file: "stichy.svg",
  paint: STICHY_PAINT,
  palette: `:root {\n${STICHY_PALETTE}\n}`,
};
