// `pnpm mascot:check` — the mascot validator from the command line (docs/quiz-creator/MASCOT-FORMAT.md §6). A thin
// wrapper: it reads the files and hands them to the player's pure validator (heroes/check/).
//   pnpm mascot:check                                   every registered mascot and the registry (part of verify)
//   pnpm mascot:check <svg> [--paint <css>] [--palette <css>] [--entry <ts|json>]   one mascot, new or registered
import { readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { checkMascot, checkRegistry, formatReports, parseEntry, reportsHaveErrors, type MascotBase, type MascotReport } from "../miniapps/quiz/packages/player/src/heroes/check/index.ts";
import { bg } from "../miniapps/quiz/packages/player/src/heroes/words/bg.ts";
import { de } from "../miniapps/quiz/packages/player/src/heroes/words/de.ts";
import { en } from "../miniapps/quiz/packages/player/src/heroes/words/en.ts";
import { MASCOTS } from "../miniapps/quiz/packages/player/src/mascots.ts";

const HEROES = new URL("../miniapps/quiz/packages/player/src/heroes/", import.meta.url);
const ART = new URL("art/", HEROES);
const read = (url: URL | string): string => readFileSync(url, "utf8");

/** The registry and the heroes' stylesheets as they are in the repo. */
export function repoBase(): MascotBase {
  return {
    mascots: MASCOTS,
    words: { en: en.magic, bg: bg.magic, de: de.magic },
    paint: read(new URL("styles/paint.css", HEROES)),
    palette: read(new URL("styles/palette.css", HEROES)),
    rig: read(new URL("styles/rig.css", HEROES)),
  };
}

/** Every drawing of heroes/art by file name. */
export function repoArts(): Record<string, string> {
  return Object.fromEntries(readdirSync(ART).filter((name) => name.endsWith(".svg")).map((name) => [name, read(new URL(name, ART))]));
}

/** The command line, read. */
interface Options {
  readonly svg?: string;
  readonly paint?: string;
  readonly palette?: string;
  readonly entry?: string;
}

const FLAGS = { "--paint": "paint", "--palette": "palette", "--entry": "entry" } as const;

/**
 * Reads the arguments.
 * @param args - process.argv after the script
 * @throws {@link Error} on an unknown flag, a flag without its file or a second drawing
 */
export function readOptions(args: readonly string[]): Options {
  const options: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    const key = Object.hasOwn(FLAGS, arg) ? FLAGS[arg as keyof typeof FLAGS] : undefined;
    if (key === undefined && arg.startsWith("--")) throw new Error(`unknown option ${arg}: use --paint, --palette or --entry`);
    if (key !== undefined && (args[index + 1] ?? "--").startsWith("--")) throw new Error(`${arg} needs a file`);
    if (key === undefined && options["svg"] !== undefined) throw new Error(`one drawing at a time (got ${options["svg"]} and ${arg})`);
    if (key === undefined) options["svg"] = arg;
    else options[key] = args[(index += 1)] ?? "";
  }
  return options;
}

/**
 * Runs the check: every registered mascot without a drawing, else the one drawing.
 * @param args - process.argv after the script
 * @returns the reports
 */
export function run(args: readonly string[]): MascotReport[] {
  const options = readOptions(args);
  const base = repoBase();
  if (options.svg === undefined) return checkRegistry(base, repoArts());
  const optional = (file: string | undefined): string | undefined => (file === undefined ? undefined : read(file));
  const entry = options.entry === undefined ? undefined : parseEntry(read(options.entry));
  return [checkMascot({ svg: read(options.svg), file: basename(options.svg), paint: optional(options.paint), palette: optional(options.palette), entry }, base)];
}

function main(args: readonly string[]): void {
  try {
    const reports = run(args);
    for (const line of formatReports(reports)) console.log(line);
    const failed = reportsHaveErrors(reports);
    console.log(failed ? "mascot-check FAIL: fix the errors above (docs/quiz-creator/MASCOT-FORMAT.md §6)" : "mascot-check OK");
    if (failed) process.exitCode = 1;
  } catch (problem) {
    console.error(`mascot-check: ${problem instanceof Error ? problem.message : String(problem)}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
