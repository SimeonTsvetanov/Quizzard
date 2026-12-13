// The install sheet's words in every language (install-sheet.ts). They live in the sheet's own chunk, not in the
// language chunks: Home's first load never needs them (budget 60 KB, `/bg/` close to it). Chrome's menu names are
// copied from Chrome's help page "Use web apps" (Android and computer, en/bg/de, read 2026-12-13); Edge's from
// Microsoft's "Install, manage, or uninstall apps in Microsoft Edge"; iPhone/iPad as forge pwa-ios §1. An app's built-in
// browser ("in-app": Instagram, Facebook, …) names no exact menu entry: each app calls "Open in browser" its own way.
import type { Lang } from "../i18n/index.ts";
import type { InstallBrowser } from "./install-steps.ts";

/** The words of the install sheet in one language. */
export interface InstallSheetTexts {
  /** What installing gives, under the app's name. */
  readonly gain: string;
  /** The heading over the browser's own steps. */
  readonly stepsTitle: string;
  readonly steps: Readonly<Record<InstallBrowser, readonly string[]>>;
}

const en: InstallSheetTexts = {
  gain: "Opens like an app from your home screen and works offline.",
  stepsTitle: "In this browser",
  steps: {
    "in-app": [
      "This app's built-in browser cannot install apps.",
      "Open this page in your phone's own browser first — Safari on an iPhone or iPad, Chrome on Android: look for “Open in browser” or similar in its ⋯ or ⋮ menu.",
      "There, open the menu at the top of the page and tap “Install app”.",
    ],
    "android-chromium": [
      "Tap ⋮ at the top right (in Edge: ⋯ at the bottom).",
      "Tap “Install and create shortcut” — in older versions “Add to Home screen”.",
      "Tap “Install”.",
    ],
    samsung: ["Tap the install icon in the address bar, if it shows one.", "Or open the menu ≡ at the bottom right and add the page to the Home screen."],
    "firefox-android": ["Tap the menu ⋮.", "Tap “Add app to Home screen” (or “Add to Home screen”).", "Confirm with “Add”."],
    ios: ["Tap Share (the square with an arrow).", "Tap “Add to Home Screen”.", "Keep “Open as Web App” on.", "Tap Add."],
    "desktop-chrome": ["Select the install icon at the right of the address bar.", "Or open ⋮ → “Cast, save, and share” → “Install page as app…”.", "Select “Install”."],
    "desktop-edge": ["Select the “App available” icon in the address bar.", "Or open ⋯ → “More tools” → “Apps” → “Install this site as an app”.", "Select “Install”."],
    other: ["Open your browser's menu and choose “Install app” or “Add to Home screen”, if it has one.", "Safari on a Mac: File → “Add to Dock”."],
  },
};

const bg: InstallSheetTexts = {
  gain: "Отваря се като приложение от началния екран и работи без интернет.",
  stepsTitle: "В този браузър",
  steps: {
    "in-app": [
      "Вграденият браузър на това приложение не може да инсталира приложения.",
      "Първо отворете страницата в браузъра на телефона — Safari на iPhone или iPad, Chrome на Android: потърсете „Отваряне в браузър“ или подобно в менюто ⋯ или ⋮.",
      "Там отворете менюто горе на страницата и натиснете „Инсталирай приложението“.",
    ],
    "android-chromium": [
      "Натиснете ⋮ („Още“) горе вдясно (в Edge: ⋯ долу).",
      "Натиснете „Инсталиране и създаване на пряк път“ — в по-стари версии „Добавяне към началния екран“.",
      "Натиснете „Инсталиране“.",
    ],
    samsung: ["Натиснете иконата за инсталиране в адресната лента, ако има такава.", "Или отворете менюто ≡ долу вдясно и добавете страницата към началния екран."],
    "firefox-android": ["Натиснете менюто ⋮.", "Изберете добавяне на приложението към началния екран.", "Потвърдете."],
    ios: ["Натиснете Share (квадратчето със стрелка).", "Натиснете „Add to Home Screen“.", "Оставете „Open as Web App“ включено.", "Натиснете Add."],
    "desktop-chrome": [
      "Изберете иконата за инсталиране вдясно в адресната лента.",
      "Или отворете ⋮ („Още“) → „Предаване, запазване и споделяне“ → „Инсталиране на страницата като приложение…“.",
      "Изберете „Инсталиране“.",
    ],
    "desktop-edge": ["Изберете иконата „Налично приложение“ в адресната лента.", "Или отворете ⋯ → „Приложения“ и инсталирайте сайта като приложение.", "Изберете „Инсталиране“."],
    other: ["Отворете менюто на браузъра и изберете „Инсталиране“ или „Добавяне към началния екран“, ако го има.", "Safari на Mac: File → „Add to Dock“."],
  },
};

const de: InstallSheetTexts = {
  gain: "Öffnet sich wie eine App vom Startbildschirm und funktioniert offline.",
  stepsTitle: "In diesem Browser",
  steps: {
    "in-app": [
      "Der eingebaute Browser dieser App kann keine Apps installieren.",
      "Öffne die Seite zuerst im Browser deines Handys – Safari auf dem iPhone oder iPad, Chrome auf Android: Suche im Menü ⋯ oder ⋮ nach „Im Browser öffnen“ oder Ähnlichem.",
      "Öffne dort das Menü oben auf der Seite und tippe auf „App installieren“.",
    ],
    "android-chromium": [
      "Tippe rechts oben auf ⋮ (in Edge: unten auf ⋯).",
      "Tippe auf „Installieren und Verknüpfung erstellen“ – in älteren Versionen „Zum Startbildschirm hinzufügen“.",
      "Tippe auf „Installieren“.",
    ],
    samsung: ["Tippe auf das Installieren-Symbol in der Adressleiste, falls es eins gibt.", "Oder öffne unten rechts das Menü ≡ und füge die Seite zum Startbildschirm hinzu."],
    "firefox-android": ["Tippe auf das Menü ⋮.", "Wähle, die App zum Startbildschirm hinzuzufügen.", "Bestätige."],
    ios: ["Tippe auf „Teilen“ (das Quadrat mit dem Pfeil).", "Tippe auf „Zum Home-Bildschirm“.", "Lass „Als Web-App öffnen“ an.", "Tippe auf „Hinzufügen“."],
    "desktop-chrome": [
      "Wähle das Installieren-Symbol rechts in der Adressleiste.",
      "Oder öffne ⋮ → „Streamen, speichern und teilen“ → „Seite als App installieren…“.",
      "Wähle „Installieren“.",
    ],
    "desktop-edge": ["Wähle das Symbol „App verfügbar“ in der Adressleiste.", "Oder öffne ⋯ → „Apps“ und installiere die Website als App.", "Wähle „Installieren“."],
    other: ["Öffne das Menü deines Browsers und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“, falls es das gibt.", "Safari auf dem Mac: Ablage → „Zum Dock hinzufügen“."],
  },
};

/** The sheet's words per language of app.config `languages`. */
export const installSheetTexts: Readonly<Record<Lang, InstallSheetTexts>> = { en, bg, de };
