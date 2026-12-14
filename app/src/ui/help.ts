import type { HelpSection, MiniAppEntry } from "@simeonts/quizzard-core";
import { app, policyPageLanguage, type LongText } from "../config.ts";
import { pathOfLang } from "../i18n/address.ts";
import { getLanguage, t } from "../i18n/index.ts";
import { TIPS_KEYS, miniAppName, miniApps } from "../miniapps/registry.ts";
import { createPrefs } from "../storage/index.ts";
import { copyBlock, h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { showToast } from "./toast.ts";

/** One Help category = a <details> section; only categories that apply are shown (APP-STANDARD §3). */
function section(title: string, ...content: Node[]): HTMLDetailsElement {
  return h("details", { class: "help-section" }, h("summary", {}, title), h("div", {}, ...content));
}
const p = (s: string): HTMLParagraphElement => h("p", {}, s);
const list = (items: readonly string[], ordered = false): HTMLElement =>
  h(ordered ? "ol" : "ul", {}, ...items.map((i) => h("li", {}, i)));

/**
 * "About this tool": a link to the tool's own page in the language on show (app.config `toolPages`), an ordinary
 * navigation; none for a tool without a page, and none in the installed app: the pages are not saved for offline use
 * (scripts/precache.ts), so offline the link would end on "not found" inside the app's window (Home hides its line
 * of links there for the same reason).
 * @param route - the tool's route, e.g. "#/teams"
 */
function aboutTool(route: string | undefined): HTMLAnchorElement | undefined {
  const page = app.toolPages.find((p) => p.route === route);
  if (page === undefined || matchMedia("(display-mode: standalone)").matches) return undefined;
  return h("a", { href: `${pathOfLang(getLanguage(), app.basePath, app.languages)}${page.slug}/`, "data-about-tool": page.slug }, t("app.help.aboutTool"));
}

/** A feature of the app's own Help: its name, what it does and the link to its page. */
function featureLine(feature: { readonly name: string; readonly text: string }, route: string | undefined): HTMLParagraphElement {
  const about = aboutTool(route);
  return h("p", {}, h("strong", {}, `${feature.name}: `), feature.text, ...(about ? [" ", about] : []));
}

/**
 * The link to the privacy notice. In a language the policy pages are not written in (app.config `policyLanguages`), its
 * `hreflang` names theirs and its text says they are in English (generate checks that English is their first language).
 */
function privacyLink(): HTMLAnchorElement {
  const href = `${import.meta.env.BASE_URL}privacy/`;
  const lang = getLanguage();
  const policyLang = policyPageLanguage(app, lang);
  if (policyLang === lang) return h("a", { href }, t("shell.help.privacyLink"));
  return h("a", { href, hreflang: policyLang }, t("shell.help.privacyLinkInEnglish"));
}

/** "Show the tips again" for a tool that gives tips: forgets the ones it has shown, so each shows once more. */
function tipsAgain(entry: MiniAppEntry, key: string): HTMLButtonElement {
  const button = h("button", { type: "button", class: "button", "data-tips-again": entry.meta.id }, t("app.help.tipsAgain"));
  button.addEventListener("click", () => {
    createPrefs(entry.meta.storage.prefix).remove(key);
    showToast({ message: t("app.help.tipsReset") });
  });
  return button;
}

/** A mini-app's own Help (steps, features, FAQ) as one section; English when it has no translation. */
function toolSection(entry: MiniAppEntry, help: HelpSection): HTMLDetailsElement {
  const part = section(t("app.help.tool", { tool: miniAppName(entry) }),
    h("h3", {}, t("shell.help.quickStart")), list(help.steps, true),
    ...(help.features.length ? [h("h3", {}, t("shell.help.features")), ...help.features.map((f) => h("p", {}, h("strong", {}, `${f.name}: `), f.text))] : []),
    ...(help.faq.length ? [h("h3", {}, t("shell.help.faq")), ...help.faq.map((f) => h("div", { class: "faq" }, h("strong", {}, f.q), p(f.a)))] : []));
  part.dataset["helpTool"] = entry.meta.id;
  const about = aboutTool(`#/${entry.meta.id}`);
  if (about) part.lastElementChild?.append(h("p", {}, about));
  const tipsKey = TIPS_KEYS.get(entry.meta.id);
  if (tipsKey !== undefined) part.lastElementChild?.append(h("p", {}, tipsAgain(entry, tipsKey)));
  return part;
}

/**
 * Adds a section per mini-app after `anchor` once its Help chunk has loaded (precached, so also
 * offline); the section of the mini-app on screen goes first and is the one open. A chunk that fails to load
 * leaves its section out.
 */
function addToolSections(dialog: HTMLDialogElement, anchor: HTMLElement): void {
  // The mini-app on screen (the address may already be the dialog link #help).
  const onScreen = document.querySelector<HTMLElement>("[data-outlet]:not([hidden]) [data-miniapp]")?.dataset["miniapp"];
  const entries = miniApps.filter((entry) => entry.meta.status === "ready" && entry.help !== undefined);
  const load = async (entry: MiniAppEntry): Promise<({ readonly en: HelpSection } & Partial<Record<string, HelpSection>>) | undefined> => {
    try {
      return (await entry.help?.())?.default;
    } catch {
      return undefined; // offline before the chunk was cached: Help opens without this section
    }
  };
  void Promise.all(entries.map(load)).then((loaded) => {
    if (!dialog.isConnected) return; // closed or replaced meanwhile
    const language = getLanguage();
    let last = anchor;
    entries.forEach((entry, index) => {
      const help = loaded[index];
      if (help === undefined) return;
      const part = toolSection(entry, help[language] ?? help.en);
      if (entry.meta.id === onScreen) {
        part.open = true;
        dialog.querySelectorAll<HTMLDetailsElement>("details.help-section[open]").forEach((other) => { other.open = false; });
        dialog.querySelector(".help-section")?.before(part);
      } else {
        last.after(part);
        last = part;
      }
    });
  });
}

/**
 * Opens the app's Help in the language on show.
 * @param at - the long app texts of that language (main.ts loads them with this module: i18n/long-texts.ts)
 */
export function openHelp(at: LongText): void {
  const m = app.modes;
  const service: Node[] = [];
  const params = m.urlParams;
  if (params.length) {
    service.push(h("h3", {}, t("shell.help.urlParams")),
      h("table", {}, h("thead", {}, h("tr", {}, ...[t("shell.help.colName"), t("shell.help.colValues"), t("shell.help.colDefault"), t("shell.help.colMeaning")].map((c) => h("th", {}, c)))),
        h("tbody", {}, ...params.map((u) => h("tr", {}, h("td", {}, u.name), h("td", {}, u.values), h("td", {}, u.default), h("td", {}, u.meaning))))),
      copyBlock(`${app.url}?${params.map((u) => `${u.name}=${u.default}`).join("&")}`));
  }
  service.push(h("h3", {}, t("shell.help.agents")), p(t("shell.help.agentsText", { a: `${app.url}llms.txt`, b: `${app.url}llms-full.txt` })));

  const sections = [
    section(t("shell.help.whatItDoes"), p(at.description)),
    section(t("shell.help.quickStart"), list(at.help.steps, true)),
    // Every language's features carry the first language's routes (scripts/shell-config.ts `longTexts`).
    ...(at.help.features.length ? [section(t("shell.help.features"), ...at.help.features.map((f) => featureLine(f, f.route)))] : []),
    section(t("shell.help.install"), list([t("shell.help.installAndroid"), t("shell.help.installIOS"), t("shell.help.installDesktop")])),
    section(t("shell.help.service"), ...service),
    section(t("shell.help.privacy"), p(t("shell.help.privacyText")), h("p", {}, privacyLink())),
    section(t("shell.help.limits"), list([
      ...(app.limits.maxFileMB ? [t("shell.help.maxFile", { mb: app.limits.maxFileMB })] : []),
      ...(app.limits.maxItems ? [t("shell.help.maxItems", { n: app.limits.maxItems })] : []),
      t("shell.help.offline"),
      t("shell.help.problem"),
    ])),
    section(t("shell.help.faq"), ...at.faq.map((f) => h("div", { class: "faq" }, h("strong", {}, f.q), p(f.a)))),
    // data-action: the Report sheet takes this sheet's place and history entry (main.ts), no second entry at #report.
    section(t("shell.help.contact"), h("p", {}, h("a", { href: "#report", "data-action": "report" }, t("shell.menu.report")), " · ", h("a", { href: app.support.buyMeACoffee, target: "_blank", rel: "noopener" }, t("shell.help.coffee")))),
  ];
  // One section open on every screen, the rest a list of their titles: all thirteen open made a desktop Help 18,000 px
  // long with no way to see what is in it (audit 2026-12-11 F-07); the closed titles are its index.
  sections[0]?.setAttribute("open", "");
  const dialog = openDialog("help", t("shell.help.title"), sections);
  const quickStart = sections[1];
  if (quickStart) addToolSections(dialog, quickStart);
}
