import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PWA_INJECTED, musicPackTxt, readUpstreamLicenseTexts, shippedPackages, thirdPartyLicensesTxt, withFallbackLicenseTexts, type ShippedPackage } from "./licenses.ts";

/** Writes files (path → content) into a fresh temp dir and returns it. */
function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "licenses-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const pkg = (name: string, extra: object = {}): string => JSON.stringify({ name, version: "1.0.0", license: "MIT", ...extra });

/** A shipped package for the pure functions. */
function shipped(name: string, extra: Partial<ShippedPackage> = {}): ShippedPackage {
  return { name, version: "1.0.0", license: "MIT", url: `https://${name}.example`, repository: undefined, licenseText: undefined, noticeText: undefined, ...extra };
}

describe("shippedPackages", () => {
  it("follows app deps, nested deps and a pnpm workspace symlink; the workspace package itself is not listed", () => {
    const root = fixture({
      "app/package.json": pkg("app", { dependencies: { a: "^1", core: "workspace:^" } }),
      "app/node_modules/a/package.json": pkg("a", { dependencies: { b: "^1" } }),
      "app/node_modules/a/LICENSE": "MIT License\n\nCopyright (c) 2026 A",
      "node_modules/b/package.json": pkg("b", { license: "Apache-2.0" }),
      "node_modules/b/LICENSE": "Apache License",
      "node_modules/b/NOTICE": "B notice",
      "packages/core/package.json": pkg("core", { dependencies: { c: "^1" } }),
      "packages/core/node_modules/c/package.json": pkg("c"),
      "packages/core/node_modules/c/LICENSE": "ISC",
    });
    symlinkSync(join(root, "packages", "core"), join(root, "app", "node_modules", "core"));
    const result = shippedPackages(join(root, "app"));
    expect(result.packages.map((p) => p.name)).toEqual(["a", "b", "c"]);
    expect(result.packages.find((p) => p.name === "b")?.noticeText).toBe("B notice");
    expect(result.missing).toEqual([]);
    expect(result.withoutLicense).toEqual([]);
  });

  it("reports packages that are not installed and packages without a licence file (a LICENSE directory doesn't count)", () => {
    const root = fixture({
      "app/package.json": pkg("app", { dependencies: { a: "^1", gone: "^1" } }),
      "app/node_modules/a/package.json": pkg("a"),
      "app/node_modules/a/LICENSE/readme.txt": "a directory, not a licence file",
    });
    const result = shippedPackages(join(root, "app"));
    expect(result.missing).toEqual(["gone"]);
    expect(result.withoutLicense).toEqual(["a"]);
  });

  it("adds the Workbox packages vite-plugin-pwa injects, found through workbox-build", () => {
    const files: Record<string, string> = {
      "app/package.json": pkg("app", { devDependencies: { "vite-plugin-pwa": "^2" } }),
      "app/node_modules/vite-plugin-pwa/package.json": pkg("vite-plugin-pwa"),
      "app/node_modules/vite-plugin-pwa/node_modules/workbox-build/package.json": pkg("workbox-build"),
    };
    for (const name of PWA_INJECTED) {
      const at = name === "workbox-window" ? "app/node_modules" : "app/node_modules/vite-plugin-pwa/node_modules/workbox-build/node_modules";
      files[`${at}/${name}/package.json`] = pkg(name);
      files[`${at}/${name}/LICENSE`] = "MIT";
    }
    const result = shippedPackages(join(fixture(files), "app"));
    expect(result.packages.map((p) => p.name)).toEqual([...PWA_INJECTED].sort((a, b) => a.localeCompare(b, "en")));
    expect(result.missing).toEqual([]);
  });
});

describe("thirdPartyLicensesTxt", () => {
  it("includes the full licence text, NOTICE and a fallback line for packages without a licence file", () => {
    const txt = thirdPartyLicensesTxt("Demo", [
      shipped("a", { url: "https://a.example", licenseText: "Copyright (c) 2026 A" }),
      shipped("b", { version: "2.0.0", license: "Apache-2.0", url: "https://b.example", licenseText: "Apache License", noticeText: "B notice" }),
      shipped("c", { version: "3.0.0", license: "ISC", url: "https://c.example" }),
    ]);
    expect(txt).toContain("a 1.0.0 — MIT");
    expect(txt).toContain("Copyright (c) 2026 A");
    expect(txt).toContain("NOTICE (b)\n\nB notice");
    expect(txt).toContain("No licence file is included in this package — see https://c.example.");
  });
});

describe("musicPackTxt", () => {
  it("names every song of Quizmage's music with its maker, licence and page", () => {
    const txt = musicPackTxt([
      { title: "Calm Currents", artist: "HoliznaCC0", licence: "CC0-1.0", sourcePage: "https://freemusicarchive.org/music/holiznacc0/x/" },
      { title: "Main Stem", artist: "U.S. Army Blues", licence: "PDM-1.0", sourcePage: "https://freemusicarchive.org/music/US_Army_Blues/y/" },
    ]);
    expect(txt).toContain("- Calm Currents · HoliznaCC0 · CC0 1.0 · https://freemusicarchive.org/music/holiznacc0/x/");
    expect(txt).toContain("- Main Stem · U.S. Army Blues · Public Domain Mark 1.0 · https://freemusicarchive.org/music/US_Army_Blues/y/");
  });

  it("names only the licences the pack has, and says what CC0 means for the song", () => {
    const txt = musicPackTxt([{ title: "Calm Currents", artist: "HoliznaCC0", licence: "CC0-1.0", sourcePage: "https://freemusicarchive.org/music/holiznacc0/x/" }]);
    expect(txt).toContain("Quizmage's music (music/v1/) — CC0 1.0, from the Free Music Archive");
    expect(txt).toContain("its maker dedicated the song (the music and the recording) to the public domain under CC0 1.0.");
    expect(txt).not.toMatch(/Public Domain Mark|as their makers marked them/);
  });
});

describe("withFallbackLicenseTexts", () => {
  it("keeps a package's own text, else uses an upstream copy, else a package of the same repository", () => {
    const repository = "https://github.com/radix-ui/primitives";
    const result = withFallbackLicenseTexts(
      [
        shipped("own", { licenseText: "Own text" }),
        shipped("cva"),
        shipped("@radix-ui/primitive", { repository, licenseText: "MIT WorkOS" }),
        shipped("@radix-ui/rect", { repository }),
        shipped("lonely", { repository: "https://github.com/x/y" }),
      ],
      new Map([["cva", "Apache text"]]),
    );
    expect(result.map((p) => p.licenseText)).toEqual(["Own text", "Apache text", "MIT WorkOS", "MIT WorkOS", undefined]);
    expect(result[1]?.licenseSource).toMatch(/upstream repository/);
    expect(result[3]?.licenseSource).toBe(`licence file of @radix-ui/primitive, same repository ${repository} (the package ships none)`);
    expect(result[0]?.licenseSource).toBeUndefined();
  });

  it("reads the repository from package.json without git+ and .git, and the file names where a fallback text came from", () => {
    const root = fixture({
      "app/package.json": pkg("app", { dependencies: { a: "^1" } }),
      "app/node_modules/a/package.json": pkg("a", { repository: { type: "git", url: "git+https://github.com/a/a.git" } }),
    });
    const [a] = shippedPackages(join(root, "app")).packages;
    expect(a?.repository).toBe("https://github.com/a/a");
    const txt = thirdPartyLicensesTxt("Demo", withFallbackLicenseTexts(a ? [a] : [], new Map([["a", "MIT text"]])));
    expect(txt).toContain("Licence text: copied from the upstream repository");
    expect(txt).toContain("MIT text");
  });
});

describe("this app's third-party-licenses.txt", () => {
  it("has a licence text for every shipped package (the Scores mini-app's Radix helpers, cva … ship none)", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const shipped = shippedPackages(join(root, "app"));
    const packages = withFallbackLicenseTexts(shipped.packages, readUpstreamLicenseTexts(join(root, "scripts", "page-assets", "licenses")));
    expect(shipped.missing).toEqual([]);
    expect(packages.filter((p) => p.licenseText === undefined).map((p) => p.name)).toEqual([]);
  });
});
