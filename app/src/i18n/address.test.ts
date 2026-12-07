import { describe, expect, it } from "vitest";
import { langOfPath, pathOfLang } from "./address.ts";

const LANGS = ["en", "bg", "de"] as const;

describe("langOfPath", () => {
  it("reads the language from its folder, with or without a file name", () => {
    expect(langOfPath("/bg/", "/", LANGS)).toBe("bg");
    expect(langOfPath("/de/index.html", "/", LANGS)).toBe("de");
    expect(langOfPath("/app/bg/", "/app/", LANGS)).toBe("bg");
  });

  it("is null at the app's own address: the first language has no folder", () => {
    expect(langOfPath("/", "/", LANGS)).toBeNull();
    expect(langOfPath("/index.html", "/", LANGS)).toBeNull();
    expect(langOfPath("/en/", "/", LANGS)).toBeNull(); // the first language never lives in a folder
    expect(langOfPath("/app/", "/app/", LANGS)).toBeNull();
  });

  it("ignores folders that are not languages and addresses outside the app", () => {
    expect(langOfPath("/privacy/", "/", LANGS)).toBeNull();
    expect(langOfPath("/bgx/", "/", LANGS)).toBeNull();
    expect(langOfPath("/bg", "/", LANGS)).toBe("bg"); // a host may serve the folder without the slash
    expect(langOfPath("/other/bg/", "/app/", LANGS)).toBeNull();
  });
});

describe("pathOfLang", () => {
  it("gives the first language the app's path and every other one its folder", () => {
    expect(pathOfLang("en", "/", LANGS)).toBe("/");
    expect(pathOfLang("bg", "/", LANGS)).toBe("/bg/");
    expect(pathOfLang("de", "/app/", LANGS)).toBe("/app/de/");
  });

  it("is the inverse of langOfPath for every language", () => {
    for (const lang of LANGS) expect(langOfPath(pathOfLang(lang, "/", LANGS), "/", LANGS) ?? "en").toBe(lang);
  });
});
