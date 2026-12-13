// Which browser's install steps the install sheet shows (install-sheet.ts), and whether the Home offer may show at all
// (install-offer.ts: never in an app's built-in browser). Pure: reads only what is passed in.
// The steps themselves are in install-sheet-texts.ts, checked against each browser's own help page (DECISIONS 2026-12-13).

/**
 * A browser whose own way of installing the sheet describes; "in-app" is an app's built-in browser, which cannot install
 * at all (the sheet sends the person to the phone's own browser first).
 */
export type InstallBrowser = "in-app" | "ios" | "android-chromium" | "samsung" | "firefox-android" | "desktop-chrome" | "desktop-edge" | "other";

/**
 * The marks an app's built-in browser leaves in its user agent: Facebook (`FBAN`, `FBAV`), Instagram, LINE (`Line/`),
 * the Google app (`GSA/`) and any Android WebView (`; wv)`). Neither installs, and their menus have no "Add to Home Screen".
 */
const IN_APP_BROWSER = /FBAN|FBAV|Instagram|Line\/|GSA\/|; wv\)/;

/** What {@link installBrowser} reads from `navigator`. */
export interface BrowserSigns {
  readonly userAgent: string;
  readonly platform: string;
  readonly maxTouchPoints: number;
}

/**
 * Returns the browser whose install steps fit this device.
 * @remarks Order matters: an app's built-in browser names Safari or Chrome too; Samsung Internet, Edge and Firefox name
 * "Chrome" or "Mobile" in their user agents too, and an iPad says it is a Mac with touch. Every browser on an iPhone or
 * iPad installs through Share → Add to Home Screen.
 */
export function installBrowser({ userAgent, platform, maxTouchPoints }: BrowserSigns): InstallBrowser {
  if (IN_APP_BROWSER.test(userAgent)) return "in-app";
  if (/iphone|ipad|ipod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ios";
  if (/android/i.test(userAgent)) {
    if (/samsungbrowser/i.test(userAgent)) return "samsung";
    if (/firefox/i.test(userAgent)) return "firefox-android";
    return /chrome|crios|edga/i.test(userAgent) ? "android-chromium" : "other";
  }
  if (/edg\//i.test(userAgent)) return "desktop-edge";
  // Opera names Chrome too, but its menu differs; Firefox and Safari on a computer name no Chrome at all.
  return /chrome\//i.test(userAgent) && !/opr\//i.test(userAgent) ? "desktop-chrome" : "other";
}
