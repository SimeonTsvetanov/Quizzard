// About → "Made with" (app/src/ui/about.ts): every library the app and its mini-apps ship, named in words people
// understand, with its licence and any NOTICE. scripts/generate.ts writes it to app/src/generated/credits.json.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** One library of the credits. */
export interface Credit {
  readonly name: string;
  readonly title: string;
  /** What it is for (i18n key `shell.credit.<kind>`); "" for an unknown package, which shows its own description. */
  readonly kind: string;
  readonly what: string;
  readonly url: string;
  readonly license: string;
  /** Apache-2.0 §4(d): a NOTICE file shipped by the library, reproduced (at most 2,000 characters). */
  readonly notice?: string;
}

/** What a package.json says that the credits read. */
interface PackageJson {
  readonly name?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly description?: string;
  readonly homepage?: string;
  readonly license?: string;
}

// Credits in words people understand (About → "Made with"): a known name + what it does (i18n key
// shell.credit.<kind>); unknown packages fall back to their own description.
const KNOWN: Readonly<Record<string, { readonly title: string; readonly kind: string }>> = {
  "@fontsource/manrope": { title: "Manrope", kind: "font" },
  "@fontsource/unbounded": { title: "Unbounded", kind: "font" },
  lucide: { title: "Lucide", kind: "icons" },
  i18next: { title: "i18next", kind: "translations" },
  zod: { title: "Zod", kind: "validation" },
  // Scores (GG Counter) is built with these.
  react: { title: "React", kind: "ui" },
  "react-dom": { title: "React DOM", kind: "ui" },
  "@radix-ui/react-alert-dialog": { title: "Radix Alert Dialog", kind: "ui" },
  "@radix-ui/react-dialog": { title: "Radix Dialog", kind: "ui" },
  "@radix-ui/react-slot": { title: "Radix Slot", kind: "ui" },
  "class-variance-authority": { title: "Class Variance Authority", kind: "ui" },
  clsx: { title: "clsx", kind: "ui" },
  "tailwind-merge": { title: "tailwind-merge", kind: "ui" },
  "lucide-react": { title: "Lucide for React", kind: "icons" },
};

const readPackage = (file: string): PackageJson => JSON.parse(readFileSync(file, "utf8")) as PackageJson; // because JSON.parse returns any

/**
 * Returns the folders whose dependencies ship: the shell's packages and the vendored mini-apps' (their libraries ship
 * in this app too).
 */
function creditDirs(root: string): readonly string[] {
  return ["app", "packages/core", ...["teams", "scores", "sheet", "quiz"].flatMap((v) => ["core", "miniapp"].map((part) => `miniapps/${v}/packages/${part}`))]
    .filter((dir) => existsSync(join(root, dir, "package.json")));
}

/** Returns the names of the libraries those folders depend on; the packages themselves are Moni's own code, not credits. */
function dependencyNames(root: string, dirs: readonly string[]): readonly string[] {
  const packages = dirs.map((dir) => readPackage(join(root, dir, "package.json")));
  const ownNames = new Set(packages.map((pj) => pj.name));
  const names = new Set<string>();
  for (const pj of packages) {
    for (const d of Object.keys(pj.dependencies ?? {})) if (!d.startsWith("@simeonts/") && !ownNames.has(d)) names.add(d);
  }
  return [...names].sort();
}

/** Returns one library's credit from the first node_modules that has it, else its name and npm page alone. */
function creditOf(root: string, dirs: readonly string[], name: string): Credit {
  for (const dir of [...dirs, "."]) {
    const file = join(root, dir, "node_modules", name, "package.json");
    if (!existsSync(file)) continue;
    const pkg = readPackage(file);
    const license = pkg.license ?? "see package";
    // Apache-2.0 §4(d): a NOTICE file shipped by the dependency must be reproduced (About → Credits).
    const noticeFile = ["NOTICE", "NOTICE.md", "NOTICE.txt"].map((n) => join(dirname(file), n)).find((n) => existsSync(n));
    const known = KNOWN[name];
    const credit = { name, title: known?.title ?? name, kind: known?.kind ?? "", what: pkg.description ?? "", url: pkg.homepage ?? `https://www.npmjs.com/package/${name}`, license };
    return noticeFile ? { ...credit, notice: readFileSync(noticeFile, "utf8").trim().slice(0, 2000) } : credit;
  }
  return { name, title: KNOWN[name]?.title ?? name, kind: KNOWN[name]?.kind ?? "", what: "", url: `https://www.npmjs.com/package/${name}`, license: "see package" };
}

/**
 * Returns the credits of every library the app ships, sorted by package name.
 * @param root - the repo's root
 */
export function appCredits(root: string): readonly Credit[] {
  const dirs = creditDirs(root);
  return dependencyNames(root, dirs).map((name) => creditOf(root, dirs, name));
}
