// The shared rig as the validator knows it: the parts every mascot has, where they sit, which ones turn round a
// point, and the limits of a drawing (docs/quiz-creator/MASCOT-FORMAT.md §2). Taken from the drawings that
// play every animation (rig.css, pack.css move the parts by these classes).

/** The drawing's root: `<svg class="ch" viewBox="0 0 200 240">`. */
export const ROOT = { className: "ch", viewBox: "0 0 200 240" } as const;

/** Parts every mascot has exactly once. */
export const ONCE_PARTS = [
  "ch-shadow", "ch-all", "ch-body", "ch-head", "ch-face", "ch-eye-l", "ch-eye-r", "ch-brow-l", "ch-brow-r", "ch-mouth", "ch-mouth-shut",
  "ch-mouth-open", "ch-arm-l", "ch-arm-r", "ch-prop", "ch-leg-l", "ch-leg-r", "ch-beard", "ch-fx", "ch-fx-glow", "ch-fx-flash", "ch-fx-daze",
  "ch-fx-orbit", "ch-fx-soul",
] as const;

/** Parts every mascot has at least once (a hat may come in two pieces, eyes have one of each per eye). */
export const SOME_PARTS = ["ch-hat", "ch-hat-tip", "ch-eye-open", "ch-eye-happy", "ch-eye-dead"] as const;

/** The magic's sparks: exactly this many `.ch-fx-spark` shapes (or groups of shapes), each with its own `--sx`/`--sy`/`--ss`. */
export const SPARKS = 5;
/** The spark's class. */
export const SPARK = "ch-fx-spark";
/** The inline style of every spark: where it flies and how big it grows. */
export const SPARK_STYLE = ["--sx", "--sy", "--ss"] as const;

/**
 * Optional parts, by the name an entry's `parts` uses: their class, where they must sit and whether the art may have
 * only one (a part that turns round its own pivot is one shape; the horn comes twice, on the head and as the shot).
 */
export const OPTIONAL_PARTS = {
  /** Wraps `.ch-all`, so the hero turns round for its magic (the duck). */
  turn: { className: "ch-turn", inside: ["ch"], isOnce: false },
  /** On the head, and inside one spark as the projectile (the unicorn; its entry declares `shot`). */
  horn: { className: "ch-horn", inside: ["ch-head", "ch-fx-spark"], isOnce: false },
  /** A tail behind the body that sways and whips round its root, a pivot (MonkY throws with it); its exact place: {@link TAIL_PLACE}. */
  tail: { className: "ch-tail", inside: ["ch-all"], isOnce: true },
} as const;

/**
 * The tail's exact place: a direct child of `.ch-all`, before the parts of `before` in the document (it is drawn behind
 * the body), holding no rig part but those of `mayHold`. The cast swings everything inside the tail 100° round its root
 * and scales it 1.5×, so a leg, the body or the tail inside another part would fly with it.
 */
export const TAIL_PLACE = { parent: "ch-all", before: ["ch-leg-l", "ch-body"], mayHold: ["ch-fx-glow"] } as const;

/** Where each part sits: inside an element with one of these classes (`ch` = the root itself is enough). */
export const INSIDE: Readonly<Record<string, readonly string[]>> = {
  "ch-all": ["ch"],
  "ch-body": ["ch-all"], "ch-head": ["ch-all"], "ch-arm-l": ["ch-all"], "ch-arm-r": ["ch-all"], "ch-leg-l": ["ch-all"], "ch-leg-r": ["ch-all"],
  "ch-beard": ["ch-all"], "ch-fx-glow": ["ch-all"],
  "ch-face": ["ch-head"], "ch-hat": ["ch-head"], "ch-hat-tip": ["ch-head"],
  "ch-eye-l": ["ch-face"], "ch-eye-r": ["ch-face"], "ch-brow-l": ["ch-face"], "ch-brow-r": ["ch-face"], "ch-mouth": ["ch-face"],
  "ch-eye-open": ["ch-eye-l", "ch-eye-r"], "ch-eye-happy": ["ch-eye-l", "ch-eye-r"], "ch-eye-dead": ["ch-eye-l", "ch-eye-r"],
  "ch-mouth-shut": ["ch-mouth"], "ch-mouth-open": ["ch-mouth"],
  "ch-prop": ["ch-arm-r"],
  "ch-fx-spark": ["ch-fx"], "ch-fx-flash": ["ch-fx"], "ch-fx-soul": ["ch-fx"], "ch-fx-daze": ["ch-fx"], "ch-fx-orbit": ["ch-fx-daze"],
};

/**
 * Parts the animations turn or scale round a point: each needs its own `transform-origin` (inline style). The
 * optional `.ch-tail` is one when the art has it.
 */
export const PIVOTS = ["ch-all", "ch-body", "ch-head", "ch-arm-l", "ch-arm-r", "ch-prop", "ch-leg-l", "ch-leg-r", "ch-hat", "ch-hat-tip", "ch-tail"] as const;

/** The only inline style properties: a pivot, and a spark's flight. */
export const STYLE_PROPERTIES: ReadonlySet<string> = new Set(["transform-origin", ...SPARK_STYLE]);

/**
 * The largest drawing in characters with its line breaks dropped (as the build ships it). The ten are 6,000–8,300;
 * a mascot adds about 1–1.5 KB gzip to the heroes' budget (scripts/size-heroes.ts).
 */
export const MAX_ART_CHARACTERS = 9000;
/** The most elements in one drawing (the ten have 82–124). */
export const MAX_ART_ELEMENTS = 160;

/** Custom properties an entry's `root` may set (pack.css header). */
export const ROOT_PROPERTIES: ReadonlySet<string> = new Set(["--fx-ox", "--fx-oy", "--ch-wave-x", "--ch-wave-y"]);

/** Paint that takes the team's colour: a figure sets these two; the art's own classes read them. */
export const TEAM_TOKENS: ReadonlySet<string> = new Set(["--c-hat", "--c-hatd"]);
