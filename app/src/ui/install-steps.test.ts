// Unit tests for install-steps.ts and install-sheet-texts.ts: the right browser's steps, in every language.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { app } from "../config.ts";
import { installBrowser, type InstallBrowser } from "./install-steps.ts";
import { installSheetTexts } from "./install-sheet-texts.ts";

const desktop = { platform: "Win32", maxTouchPoints: 0 };
const phone = { platform: "Linux armv8l", maxTouchPoints: 5 };

describe("installBrowser", () => {
  const cases: readonly [string, string, typeof desktop, InstallBrowser][] = [
    ["Chrome on a Pixel 8", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36", phone, "android-chromium"],
    ["Edge on Android", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0", phone, "android-chromium"],
    ["Samsung Internet", "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36", phone, "samsung"],
    ["Firefox for Android", "Mozilla/5.0 (Android 14; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0", phone, "firefox-android"],
    ["Safari on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1", phone, "ios"],
    ["Chrome on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1", phone, "ios"],
    ["an iPad that says it is a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15", { platform: "MacIntel", maxTouchPoints: 5 }, "ios"],
    ["Chrome on a computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", desktop, "desktop-chrome"],
    ["Edge on a computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0", desktop, "desktop-edge"],
    ["Opera on a computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 OPR/120.0.0.0", desktop, "other"],
    ["Firefox on a computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0", desktop, "other"],
    ["Instagram on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.0.0 (iPhone16,2; iOS 26_1; en_US)", phone, "in-app"],
    ["Facebook on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/500.0.0.0;FBBV/1]", phone, "in-app"],
    ["Facebook on Android", "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0;]", phone, "in-app"],
    ["LINE on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.0.0", phone, "in-app"],
    ["the Google app on an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/400.0.0 Mobile/15E148 Safari/604.1", phone, "in-app"],
    ["an Android WebView", "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36", phone, "in-app"],
    ["Safari on a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15", { platform: "MacIntel", maxTouchPoints: 0 }, "other"],
  ];
  for (const [name, userAgent, signs, expected] of cases) {
    it(`${name} → ${expected}`, () => {
      expect(installBrowser({ userAgent, ...signs })).toBe(expected);
    });
  }

  it("any user agent gets steps that exist in every language", () => {
    fc.assert(fc.property(fc.string(), fc.string(), fc.nat(10), (userAgent, platform, maxTouchPoints) => {
      const browser = installBrowser({ userAgent, platform, maxTouchPoints });
      return app.languages.every((lang) => installSheetTexts[lang].steps[browser].length > 0);
    }));
  });
});

describe("installSheetTexts", () => {
  it("every language has as many steps per browser as English, and no empty line", () => {
    const english = installSheetTexts.en;
    for (const lang of app.languages) {
      const words = installSheetTexts[lang];
      for (const browser of Object.keys(english.steps) as InstallBrowser[]) {
        expect(words.steps[browser].length, `${lang} ${browser}`).toBe(english.steps[browser].length);
        expect(words.steps[browser].every((step) => step.trim().length > 0), `${lang} ${browser}`).toBe(true);
      }
      expect(words.gain.length).toBeGreaterThan(0);
    }
  });
});
