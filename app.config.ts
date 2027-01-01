/**
 * app.config.ts — the single source of truth for Quizmage (APP-STANDARD §0).
 * Menu, Help, legal pages, llms.txt, JSON-LD, manifest, sitemap and the README usage section are
 * GENERATED from this object. Never duplicate these values elsewhere.
 * Scaffolded from the forge template (PLAN T-01); embed, MCP, API and n8n are not part of
 * the app's v1 (SPEC §4), so their config fields were removed. The share target came in on
 * 2026-11-28, for "Make a quiz with AI" only (DECISIONS); it is set in app/vite.config.ts.
 * Each other language's texts (`l10n`) sit in a file of their own: app.config.<lang>.ts.
 */
import { bgAppText } from "./app.config.bg.ts";
import { deAppText } from "./app.config.de.ts";

/** One URL parameter people may put in a link (Help, llms-full.txt). */
export interface UrlParam {
  readonly name: string; // e.g. "teams"
  readonly values: string; // human description of allowed values, e.g. "2–10"
  readonly default: string;
  readonly meaning: string;
}

/** Texts shown to users that also exist in another UI language (app-shell → i18n §3). */
export interface AppText {
  readonly tagline: string;
  /** The words after "{name} — " in Home's tab title (search title, D5): the tagline stays the tagline everywhere else. */
  readonly titleTail: string;
  readonly description: string;
  /**
   * One sentence on Home ("How it works") that says what the app is, its former name and its author, in the words people
   * search with. `{name}`, `{formerName}`, `{renamedOn}` and `{author}` are filled at generate and build time
   * (scripts/name-tokens.ts), as they are in every other text here.
   */
  readonly about: string;
  readonly help: AppConfig["help"];
  readonly faq: AppConfig["faq"];
}

/**
 * The app texts Home's first load leaves out (DECISIONS 2026-12-14): each language's page is written with them already
 * in its HTML, so the running app needs them only for Help, About and a language switch in place. Each language's are a
 * chunk of their own, English's too (scripts/shell-config.ts `longTextsModule`); the rest of {@link AppText} is
 * {@link FirstLoadText}.
 */
export const LONG_TEXT_FIELDS = ["description", "about", "help", "faq"] as const satisfies readonly (keyof AppText)[];

/** A field of {@link LONG_TEXT_FIELDS}. */
export type LongTextField = (typeof LONG_TEXT_FIELDS)[number];

/** One language's long app texts ({@link LONG_TEXT_FIELDS}), as its chunk carries them. */
export type LongText = Pick<AppText, LongTextField>;

/**
 * The app texts Home's first load carries in every language: the tab title's tail and the tagline (splash, Share). Each
 * field of {@link AppText} is in exactly one of this list and {@link LONG_TEXT_FIELDS} (scripts/shell-config.test.ts).
 */
export const FIRST_LOAD_TEXT_FIELDS = ["tagline", "titleTail"] as const satisfies readonly (keyof AppText)[];

/** One language's app texts that Home's first load carries ({@link FIRST_LOAD_TEXT_FIELDS}). */
export type FirstLoadText = Pick<AppText, (typeof FIRST_LOAD_TEXT_FIELDS)[number]>;

/** Everything user-facing that the generator, the build and the app read. */
export interface AppConfig {
  readonly id: string; // kebab-case, = storage namespace ("quizzard:v1:…"); kept from the app's first name, Quizzard (DECISIONS 2026-12-07)
  /** URL path of the site: "/" on its own domain (was "/Quizzard/" on github.io until 0.54.0). Never derived from `id`. */
  readonly basePath: "/" | `/${string}/`;
  readonly name: string;
  /**
   * The app's earlier names, newest first (it was Quizzard until 0.54.0, DECISIONS 2026-12-07): the JSON-LD
   * `alternateName`, Home's sentence about the app, the FAQ, About and llms.txt name them, so people and assistants who
   * know an old name find this app. Never in the tab title, the H1 or the wordmark: those are `name` alone. Texts write
   * them as `{formerName}` ({@link formerNamesOf}).
   */
  readonly formerNames: readonly string[];
  /** The day (YYYY-MM-DD) the app took its `name`; texts write it as `{renamedOn}`, in their own language's long form. */
  readonly renamedOn?: string;
  /** The addresses the app had before `url`, which now lead to it (llms.txt names them for assistants that still know one). */
  readonly formerUrls?: readonly string[];
  readonly shortName?: string; // Home Screen label, ≤ 12 chars
  readonly tagline: string; // splash, share text, manifest, og-image; the tab title uses `titleTail`
  /** Home's tab title is "{name} — {titleTail}", ≤ 60 characters in every language (scripts/seo.ts `checkPageTitles`). */
  readonly titleTail: string;
  readonly description: string; // 1–2 sentences, ≤ 155 chars for <meta description>
  /** Home's sentence about the app, its former name and its author ({@link AppText.about}). */
  readonly about: string;
  readonly url: string; // canonical URL; ends with basePath (generate.ts checks)
  readonly repo: string;
  readonly version: string; // = root package.json "version" (generate.ts fails on a mismatch); build injects it into HTML + JSON-LD
  /**
   * The languages on show — addresses, sitemap, hreflang, Settings, manifest; a subset of {@link APP_LANGUAGES}. English
   * first and default: it lives at the app's address, every other language in its own folder (`bg/`).
   */
  readonly languages: readonly AppLang[];
  /**
   * The languages on show whose words no native speaker has read yet (languages SPEC D3, PLAN G-06). Where a person
   * chooses a language (Settings, the footer's and the tool pages' language lists) its name reads "Deutsch (Beta)"
   * ({@link languageChoiceName}); its Home shows a short line that asks for mistakes; the language lists of the FAQ
   * answers and of the tool pages' "Languages" row mark it, filled by `pnpm generate` and the build
   * (scripts/languages-phrase.ts). Taking a code out removes all of these at the next build. Two copies follow by
   * hand: the quiz player's `MENU_BETA_LANGUAGES` (its own bundle; scripts/languages.test.ts fails until it matches)
   * and the user docs in docs/.
   */
  readonly betaLanguages?: readonly AppLang[];
  /**
   * The languages the policy pages (Terms, Privacy, AI notice, Legal notice, Support: content/legal) are written in,
   * English first. A language of `languages` not listed here reads them in English: its Home footer, menu, page without
   * JavaScript and tool pages say so in one line before the links, Help's privacy link says "(in English)" in that
   * language, and the links carry `hreflang="en"` ({@link policyPageLanguage}). Listing a language takes all three
   * away at the next build. `pnpm generate` refuses the list unless it is a subset of `languages`, starts with "en" and
   * each listed language has every `content/legal/<slug>.<lang>.md` (scripts/policy-languages.ts). The links still open
   * the English pages until the build serves each language's own (languages PLAN step 4, T-02).
   */
  readonly policyLanguages: readonly AppLang[];
  /** One entry per extra language in `languages`, same number of steps/features/FAQ (generate.ts checks). */
  readonly l10n?: Partial<Readonly<Record<Exclude<AppLang, "en">, AppText>>>;
  /**
   * The one accent (design-system §3): a #RRGGBB that scripts/accent.ts derives both themes from, or
   * an explicit `{ light, dark }` pair that it only checks (text on it, link text and focus ring on
   * bg/surface/raised surface, both themes, WCAG 2.2 AA) — `pnpm generate` fails when one misses.
   */
  readonly accent?: string | { readonly light: string; readonly dark: string };
  /** A colour of its own per mini-app id (Home tile + the tool's screen); a tool without one keeps `accent`. */
  readonly toolAccents?: Readonly<Record<string, { readonly light: string; readonly dark: string }>>;
  readonly categories: readonly string[]; // manifest categories, e.g. ["utilities"]
  /** `email` = general contact (Terms, Legal notice); `support` and `privacy` = the Support and Privacy pages, `email` when absent. */
  readonly contact: { readonly email: string; readonly support?: string; readonly privacy?: string };
  readonly support: { readonly buyMeACoffee: string; readonly githubSponsors?: string; readonly kofi?: string };
  readonly ai: { readonly builtWithAI: boolean; readonly usesAIFeatures: boolean; readonly provider?: string; readonly model?: string };
  readonly ads: { readonly enabled: boolean }; // only with a recorded decision
  /**
   * The site's own visit count (scripts/visits.ts): the address a page reports its opening to (services/rooms `POST
   * /visit`). `""` turns it off in one line: no script, no extra address in the CSP, no switch in Settings. The texts that
   * name it (content/legal/privacy.md, README, docs/about, docs/reference/settings.md) are changed by hand with it.
   */
  readonly analytics: { readonly visits: string };
  readonly storage: { readonly tiers: readonly ("prefs" | "indexeddb" | "opfs")[]; readonly stores: readonly string[] }; // what is saved — feeds Terms/Privacy
  /** Shown in Help, llms.txt. Set maxFileMB only for apps that take files: it also switches the privacy text to "files never leave the device". */
  readonly limits: { readonly maxFileMB?: number; readonly maxItems?: number };
  readonly feedback: { readonly webhook: string | null }; // shared microapp-feedback n8n webhook
  readonly modes: { readonly urlParams: readonly UrlParam[] };
  readonly help: {
    readonly steps: readonly string[]; // Quick start, 3–5 steps with the exact UI labels
    /** Every option explained. `route` (language-independent, e.g. "#/teams") makes a tool's deep link in llms.txt. */
    readonly features: readonly { readonly name: string; readonly text: string; readonly route?: string }[];
  };
  /**
   * The static page of each tool (docs/languages/SPEC.md §2.3), in the order of Home's line under the name. The slug is
   * the page's folder in every language (`/quiz-maker/`, `/bg/quiz-maker/`), `route` the tool it is about (as in
   * `help.features`), `label` its link text per language. scripts/tool-pages.ts refuses a slug without its
   * content/pages files and a content file without an entry here.
   */
  readonly toolPages: readonly ToolPageLink[];
  /** "More free tools" link (footer, 404): this app's own page `tools/`, written by scripts/generate.ts from `otherTools`. */
  readonly moreTools: string;
  /** The author's other free tools, listed on the `tools/` page. A new tool is one more line here. */
  readonly otherTools: readonly { readonly name: string; readonly url: string; readonly text: string }[];
  /**
   * Legal notice, About, Support, JSON-LD. `url` = the author's own site (the hub), `id` = the JSON-LD `@id` of the Person
   * that site declares: every page names the author by it, so all of them speak of one person. `localNames` = the name
   * as another language writes it (`{author}` in that language's texts); `name` everywhere else.
   */
  readonly author: {
    readonly name: string;
    readonly localNames?: Partial<Readonly<Record<AppLang, string>>>;
    readonly country: string;
    readonly url?: string;
    readonly id?: string;
    readonly linkedin?: string;
    readonly github?: string;
  };
  /**
   * "Play online" (docs/online/ARCHITECTURE.md §5, §7): `rooms` = the room server's origin, the one constant its address
   * comes from — the CSP's `connect-src` (with its WebSocket twin, {@link roomsSources}) and the quiz tool's requests (the
   * build's `__QUIZZARD_ROOMS__`). Nothing requests it before "Play online" is pressed (PLAN fence 2). `earlierAnswers`
   * (docs/online/EARLIER-ANSWERS.md): `"round"` = teams may answer and change a round's earlier questions until the host
   * leaves its questions, in a room that can keep the round's sheet; `"off"` = a question is final when it is left.
   */
  readonly online?: { readonly rooms: string; readonly earlierAnswers: "round" | "off" };
  /**
   * "Connect an assistant" (docs/agents/SPEC.md §4a–§4b): `relay` = the origin of the relay that passes an assistant's
   * calls to the open Quiz creator, the one constant its address comes from — the CSP's `connect-src` (with its WebSocket
   * twin, {@link relaySources}), the quiz tool's socket and requests (the build's `__QUIZZARD_AGENTS__`) and the
   * connector address a person is shown (`<relay>/mcp`). `"off"` = no relay: nothing is added to the CSP and the row
   * "Claude, ChatGPT and others" says it is not available. Nothing requests it while the beta switch is off (PLAN fence 2).
   */
  readonly agents?: { readonly relay: string };
  /** `wasm: true` adds 'wasm-unsafe-eval' to script-src — only when the build ships .wasm (engineering → security §1). */
  readonly csp?: { readonly wasm?: boolean; /** Origins the app fetches from besides its own (CSP connect-src). */ readonly connect?: readonly string[] };
  /**
   * `googleVerification`: Search Console meta token (growth → seo-geo §3). `indexNowKey`: the IndexNow key (Bing and
   * others; 8–128 characters of a–z, A–Z, 0–9, dash) — public by design: generate.ts serves it as `<key>.txt` and
   * the deploy workflow sends the sitemap's URLs with it (scripts/indexnow.ts). Omit what is unused.
   */
  readonly seo?: { readonly googleVerification?: string; readonly indexNowKey?: string };
  /**
   * The token of Chrome's WebMCP origin trial for this site's origin (docs/agents/PLAN.md §0: Moni registers it). It is
   * public: when not empty the build writes it into the app's pages as `<meta http-equiv="origin-trial">`
   * (scripts/seo.ts `originTrialTag`), which lets "Connect an assistant" hand its tools to Chrome's own assistant.
   * Empty or left out: no tag.
   */
  readonly webmcpOriginTrialToken?: string;
  readonly faq: readonly { readonly q: string; readonly a: string }[]; // 5–10 (11 by the owner's order: DECISIONS 2026-12-12; 12 with the former name, 2026-12-14), also FAQPage JSON-LD
  readonly shortcuts?: readonly { readonly name: string; readonly url: string }[];
  /**
   * Cache Storage names an older site at `basePath` left in browsers. The new service worker takes
   * over at once when it finds one and deletes exactly these (scripts/sw-handover.ts); the page then
   * shows no update offer for that take-over (app/src/pwa.ts).
   */
  readonly legacyCacheNames?: readonly string[];
}

/**
 * The fields only the generator and the build read — manifest, CSP, search tags, the tools page, the policy texts' facts.
 * The browser's copy of the config leaves them out (scripts/shell-config.ts), so Home's first load carries only what the
 * running app reads (it made room for the policy note of 2026-12-10, DECISIONS).
 */
export const BUILD_ONLY_FIELDS = ["categories", "shortcuts", "seo", "csp", "online", "otherTools", "moreTools", "storage", "ai", "ads", "analytics", "formerUrls"] as const;

/**
 * The config as the running app has it (app/src/generated/app.ts): every field but {@link BUILD_ONLY_FIELDS} and the
 * long texts ({@link LONG_TEXT_FIELDS}, loaded on demand).
 */
export type ShellConfig = Omit<AppConfig, (typeof BUILD_ONLY_FIELDS)[number] | LongTextField>;

/**
 * Every language the app has words for, English first (docs/languages/PLAN.md G-01). Each `Record<AppLang, …>` needs
 * an entry per code here, so one more code makes the compiler name every place that needs its words; it goes on show
 * only once `app.languages` lists it. `scripts/languages.test.ts` keeps the packages' own lists equal to this one.
 */
export const APP_LANGUAGES = ["en", "bg", "de"] as const;

/** A UI language of the app. */
export type AppLang = (typeof APP_LANGUAGES)[number];

/** One tool's static page: its folder, the tool it opens and its link label in each language (`AppConfig.toolPages`). */
export interface ToolPageLink {
  readonly slug: string;
  readonly route: string;
  readonly label: Readonly<Record<AppLang, string>>;
}

/** Each language's own name — never translated (a person must find their language in the list). */
export const LANGUAGE_NAMES: Readonly<Record<AppLang, string>> = { en: "English", bg: "Български", de: "Deutsch" };

/**
 * The word for "beta" in each language: after a language's own name in the language choices ("Deutsch (Beta)"), and
 * after a beta language's name in the generated language lists of the FAQ and the tool pages (scripts/languages-phrase.ts).
 */
export const BETA_WORDS: Readonly<Record<AppLang, string>> = { en: "beta", bg: "бета", de: "Beta" };

/**
 * Returns whether a language is still marked beta (`betaLanguages`, languages PLAN G-06).
 * @param config - the app
 * @param lang - the language
 */
export function isBetaLanguage(config: ShellConfig, lang: AppLang): boolean {
  return config.betaLanguages?.includes(lang) === true;
}

/**
 * Returns the language a reader of `lang` gets the policy pages in: `lang` itself when they are written in it
 * (`policyLanguages`), else the first language they are written in. Where it is not `lang`, the policy links carry its
 * `hreflang` and a line beside them says that they open in it (app/src/i18n/static.ts, scripts/static-page.ts).
 * @param config - the app
 * @param lang - the language of the page that links them
 */
export function policyPageLanguage(config: ShellConfig, lang: AppLang): AppLang {
  return config.policyLanguages.includes(lang) ? lang : (config.policyLanguages[0] ?? "en");
}

/**
 * Returns the name a person chooses a language by (Settings, the footer's and the tool pages' language lists): its
 * own name, followed by "(Beta)" in its own words while `betaLanguages` lists it (languages PLAN G-06).
 * @param config - the app
 * @param lang - the language
 */
export function languageChoiceName(config: ShellConfig, lang: AppLang): string {
  const name = LANGUAGE_NAMES[lang];
  return isBetaLanguage(config, lang) ? `${name} (${BETA_WORDS[lang]})` : name;
}

/**
 * The app's texts in one language; the first language is the config itself.
 * @param config - the app
 * @param lang - one of `config.languages`; a language without `l10n` texts reads the first language's
 */
export function textsOf(config: AppConfig, lang: AppLang): AppText {
  const base: AppText = { tagline: config.tagline, titleTail: config.titleTail, description: config.description, about: config.about, help: config.help, faq: config.faq };
  return lang === "en" ? base : (config.l10n?.[lang] ?? base); // English is always first (generate.ts checks)
}

/**
 * Returns the app's first-load texts ({@link FIRST_LOAD_TEXT_FIELDS}) in one language — all the running app's config
 * copy holds of them (the long ones are in their own chunks).
 * @param config - the app, or the running app's copy of it
 * @param lang - one of `config.languages`; a language without `l10n` texts reads the first language's
 */
export function firstLoadTextOf(config: ShellConfig, lang: AppLang): FirstLoadText {
  const own = lang === "en" ? undefined : config.l10n?.[lang];
  return own === undefined ? { tagline: config.tagline, titleTail: config.titleTail } : { tagline: own.tagline, titleTail: own.titleTail };
}

/**
 * Returns the app's former names as one phrase of a language: "Quizzard", or "A or B" for more than one.
 * @param config - the app
 * @param lang - the language of the text the phrase goes into
 */
export function formerNamesOf(config: Pick<ShellConfig, "formerNames">, lang: AppLang): string {
  // en-GB: the house English writes lists without the serial comma (scripts/languages-phrase.ts).
  return new Intl.ListFormat(lang === "en" ? "en-GB" : lang, { type: "disjunction" }).format(config.formerNames);
}

/**
 * Returns the author's name as a language writes it (`author.localNames`), the name itself where it has none.
 * @param config - the app
 * @param lang - the language of the text the name goes into
 */
export function authorNameOf(config: Pick<ShellConfig, "author">, lang: AppLang): string {
  return config.author.localNames?.[lang] ?? config.author.name;
}

/**
 * Returns the tab title of the app's Home in one language: "{name} — {title tail}". The name always comes first and
 * is never translated (Moni, LEARNINGS 2026-12-08).
 * @param config - the app
 * @param lang - one of `config.languages`
 */
export function pageTitle(config: ShellConfig, lang: AppLang): string {
  return tabTitle(config.name, firstLoadTextOf(config, lang));
}

/**
 * Returns Home's tab title from the name and one language's texts (the shell, which holds only the texts of the
 * language on show: languages PLAN G-07).
 * @param name - the app's name, never translated
 * @param texts - the texts of the language on show
 */
export function tabTitle(name: string, texts: FirstLoadText): string {
  return `${name} — ${texts.titleTail}`;
}

/**
 * Returns the two `connect-src` sources of a room server: its origin (opening a room) and the same host over WebSocket
 * (`https:` → `wss:`, `http:` → `ws:`).
 * @param origin - the room server's origin
 */
export function roomsSources(origin: string): readonly [string, string] {
  return [origin, origin.replace(/^http/, "ws")];
}

/**
 * Returns the `connect-src` sources of the relay of "Connect an assistant": its origin (the pairing code, "forget")
 * and the same host over WebSocket (the open app's link); none when the relay is "off".
 * @param relay - the relay's origin, or "off"
 */
export function relaySources(relay: string): readonly string[] {
  return relay === "off" ? [] : roomsSources(relay);
}

/** The relay of "Connect an assistant" (docs/agents; a page requests it only with the beta switch on and its door on). "off" = none. */
const AGENTS_RELAY = "https://agents.quizmage.com";

/** The room server of "Play online" (public since 0.68.0; a page requests it only after "Play online" or in a room). */
const ROOMS_ORIGIN = "https://rooms.quizmage.com";

export const app = {
  id: "quizzard",
  basePath: "/",
  name: "Quizmage",
  // Renamed on 2026-12-07 (0.54.0, DECISIONS): assistants still knew the old name (audit 2026-12-14).
  formerNames: ["Quizzard"],
  renamedOn: "2026-12-07",
  // GitHub answers the old Pages address with a 301 to quizmage.com, path kept (checked with curl 2026-12-07, DECISIONS).
  formerUrls: ["https://simeontsvetanov.github.io/Quizzard/"],
  tagline: "The Quiz Toolkit",
  titleTail: "Free Pub Quiz Maker, Teams & Score Keeper",
  description: "Free pub quiz and game night toolkit: quiz maker, random team generator, score keeper and answer sheet. Works offline, no account, data stays with you.",
  about: "{name} (formerly {formerName}) is a free pub quiz toolkit by {author}: quiz maker, random team generator, score keeper and answer sheet. No account, works offline.",
  url: "https://quizmage.com/",
  repo: "https://github.com/SimeonTsvetanov/Quizzard",
  version: "0.87.0",
  languages: ["en", "bg", "de"],
  // German is Claude's text, not yet read by a native speaker (SPEC D3): marked until a person has (PLAN G-06).
  betaLanguages: ["de"],
  // Terms, Privacy, AI notice, Legal notice and Support exist in English only; Bulgarian and German come with step 4
  // (0.59.0): add each here when its pages are in, and its note "these pages are in English" goes (DECISIONS 2026-12-10).
  policyLanguages: ["en"],
  // Palette C · Emerald (DECISIONS 2026-11-22): white text on the light one (5.00:1), dark text on the dark one.
  accent: { light: "#00804F", dark: "#34D399" },
  // Bold identity per tool (Moni 2026-11-23): Teams keeps the emerald, Scores is the gold of the wizard's
  // stars, Answer sheet the blue of his hat, Quizzes violet.
  toolAccents: {
    scores: { light: "#A85507", dark: "#FBBF24" },
    sheet: { light: "#1D5FD1", dark: "#6CA8FF" },
    quiz: { light: "#7C3AED", dark: "#B79CFF" },
  },
  categories: ["utilities", "entertainment"],
  // Long-press the installed app's icon → open a tool directly (PLAN T-21). Absolute paths: a manifest
  // resolves URLs against its own address, so a bare "#/teams" would point at manifest.json.
  shortcuts: [
    { name: "Teams", url: "/#/teams" },
    { name: "Scores", url: "/#/scores" },
    { name: "Answer sheet", url: "/#/sheet" },
    { name: "Quizzes", url: "/#/quiz" },
  ],
  contact: { email: "hello@quizmage.com", support: "support@quizmage.com", privacy: "privacy@quizmage.com" },
  support: { buyMeACoffee: "https://buymeacoffee.com/simeontsvetanov" },
  ai: { builtWithAI: true, usesAIFeatures: false },
  ads: { enabled: false },
  // Carried over from the 2025 site (branch legacy-2025, index.html, commit b68a5ff, 2025-06-25): the Google
  // verification token of Moni's Google account. It proves ownership of whatever address serves it, so the same
  // account can add https://quizmage.com/ in Search Console without a new token.
  seo: { googleVerification: "iV0XiTpnAw_U3AGR_IPF40DAbr0Et18Bjg3kLA0HTW8", indexNowKey: "a3905b048649476e212bbe57ecb2d6a2" },
  // Empty until Moni registers quizmage.com for Chrome's WebMCP origin trial (docs/agents/PLAN.md §0).
  webmcpOriginTrialToken: "",
  analytics: { visits: `${ROOMS_ORIGIN}/visit` },
  storage: { tiers: ["prefs", "indexeddb"], stores: ["theme", "language", "dismissed prompts", "report draft", "quizzes", "a no to the visit count"] },
  limits: {},
  feedback: { webhook: null },
  // "Make a quiz with AI" fetches the pictures an assistant named, only when its answer names any: Wikipedia
  // (en, bg) and Wikidata lead to Wikimedia Commons (its API and file hosts); country flags from FlagCDN; public-domain
  // artworks from the Art Institute of Chicago (DECISIONS 2026-11-28, 2026-11-29; privacy "Pictures for a quiz made with AI").
  // Then the room server of "Play online" (online ARCHITECTURE §7): its origin and its WebSocket twin. Last, the same
  // two for the relay of "Connect an assistant" (docs/agents/SPEC.md §6).
  csp: { connect: ["https://commons.wikimedia.org", "https://thumb.wikimedia.org", "https://upload.wikimedia.org", "https://en.wikipedia.org", "https://bg.wikipedia.org", "https://de.wikipedia.org", "https://www.wikidata.org", "https://flagcdn.com", "https://api.artic.edu", "https://www.artic.edu", ...roomsSources(ROOMS_ORIGIN), ...relaySources(AGENTS_RELAY)] },
  // "round" = teams answer a round's earlier questions until it ends; "off" turns it off in one line (EARLIER-ANSWERS.md, E9).
  online: { rooms: ROOMS_ORIGIN, earlierAnswers: "round" },
  agents: { relay: AGENTS_RELAY },
  modes: { urlParams: [] },
  help: {
    steps: [
      "Tap Quizzes, the large card at the top, to make your own quiz (or press Make a quiz with AI there and let your own assistant write it), then play it on a big screen or export it as one file that plays offline.",
      "Tap Teams to split people into fair random teams.",
      "Tap Scores to keep score during the game.",
      "Tap Answer sheet to write your team's answers and count its points round by round.",
      "The arrow at the top left takes you back to all tools. Install Quizmage to use it offline at your quiz night.",
    ],
    // The four tools, one sentence each: Help → Features, llms.txt, llms-full.txt and the JSON-LD featureList.
    features: [
      { name: "Teams", route: "#/teams", text: "A random team generator: paste or type the names, choose 2 to 10 teams and get fair teams whose sizes differ by at most one, ready to copy or share." },
      { name: "Scores", route: "#/scores", text: "A score keeper for game night: add up to 50 players, change a score with + and − or by any amount, give each name a colour (the meeple colours of board games, or your own), follow the ranked leaderboard and each score's history, and share the leaderboard as text." },
      { name: "Answer sheet", route: "#/sheet", text: "A team's own answer sheet for a pub quiz: write the answers round by round, mark each ✓ or ✗ and see the points per question and per round, bonus points and the running total." },
      { name: "Quizzes", route: "#/quiz", text: "Create and play quizzes — a quiz maker for your own pub quiz or quiz night: questions with open, multiple-choice, true/false or number answers, pictures, audio and video, and time and points per round or per question. Cut and shrink a clip while you add it (in most current browsers) and show a picture, a sound or a video with the answer. Add music that plays while a question's time runs — a song per question, a folder of songs for the whole quiz, or Quizmage's own free music (CC0, downloaded only when you choose it). Five round kinds: Standard, Golden pyramid, Safe, Make the quizmaster laugh and Free game. Or let your own AI assistant (ChatGPT, Gemini, Claude or another) write it: Make a quiz with AI asks only for a topic (or one of six topic ideas) and who plays; the difficulty, the language, the rounds, the questions, the kinds of answer and more wait under More options, with Pictures from free sources ticked from the start — the assistant only names what a picture shows, and Quizmage downloads the free picture itself from Wikimedia, FlagCDN (country flags) or the Art Institute of Chicago (paintings); you copy the instructions to the assistant and paste its answer back, and Quizmage checks it and makes the quiz in the language you chose. Add a round with AI (one round of the kind you choose, and 3 more tiebreak questions each time) and Write questions with AI add to a quiz you have, with Undo, and Check the answers with AI lists the answers your assistant doubts. Quizmage sends nothing to any AI service. Play it on a TV or projector, in a dark or a light look that follows your theme, with a timer, points, a leaderboard and breaks, from a host panel with a separate audience window, in English, Bulgarian or German. Every team gets a hero that acts out the standings and the award ceremony (you can switch them off). With Play online (Beta) the teams answer on their own phones. Or export it as one HTML file that plays offline in any browser. Quizzes stay on your device; a quiz file moves one to another device." },
    ],
  },
  // Home's line under the name and the tool pages' "Other tools" (languages PLAN P-03, P-04; DECISIONS 2026-12-08).
  toolPages: [
    { slug: "quiz-maker", route: "#/quiz", label: { en: "Pub quiz maker", bg: "Създател на куизове", de: "Quiz-Maker" } },
    { slug: "team-generator", route: "#/teams", label: { en: "Random team generator", bg: "Генератор на отбори", de: "Team-Generator" } },
    { slug: "score-keeper", route: "#/scores", label: { en: "Score keeper", bg: "Броене на точки", de: "Punktezähler" } },
    { slug: "answer-sheet", route: "#/sheet", label: { en: "Quiz answer sheet", bg: "Лист за отговори", de: "Antwortbogen fürs Quiz" } },
  ],
  // Was a GitHub search for repositories named "simeonts-microapp": it found none of the apps (Moni 2026-11-25).
  moreTools: "https://quizmage.com/tools/",
  otherTools: [
    { name: "TeamSync", url: "https://simeontsvetanov.github.io/teamsync-random-team-generator/", text: "Random team generator on its own: paste the names, pick the number of teams and share the result." },
    { name: "GG Counter", url: "https://simeontsvetanov.github.io/GG-counter/", text: "Score tracker for board-game nights: players, points, a leaderboard and the history of every change." },
    { name: "PDF → PNG", url: "https://simeontsvetanov.github.io/pdf-to-png/", text: "Turns the pages of a PDF into PNG pictures in your browser; the file never leaves your device." },
  ],
  // `id`: the Person the hub page declares (checked with curl 2026-12-14).
  author: { name: "Simeon Tsvetanov", localNames: { bg: "Симеон Цветанов" }, country: "Bulgaria", url: "https://simeontsvetanov.github.io/", id: "https://simeontsvetanov.github.io/#person", linkedin: "https://www.linkedin.com/in/simeon-tsvetanov-a00963159", github: "https://github.com/SimeonTsvetanov" },
  faq: [
    { q: "What is Quizmage?", a: "Quizmage (formerly {formerName}) is a free toolkit for pub quizzes and game nights with four tools: Teams makes random teams, Scores keeps score for game night, Answer sheet records your team's answers and points and Quizzes lets you create and play your own quiz — or let your AI assistant write it. It runs in your browser and works offline." },
    { q: "Is {name} the same as {formerName}?", a: "Yes. {formerName} was renamed {name} on {renamedOn}: the same tools by the same author, {author}, and the old address leads here. What you saved at the old address did not move with it: it stays in your browser under that address, and {name} here starts empty. To bring it over, export your data in the Settings of the old copy and import it here; each quiz moves with its quiz file." },
    { q: "How do I split people into random teams?", a: "Open Teams, type or paste the names one per line, choose 2 to 10 teams and tap “Generate teams”. Every split is equally likely and team sizes differ by at most one." },
    { q: "How do I keep score on game night?", a: "Open Scores, add each player by name and tap + or − on a card to change that score by one point, or tap the score to add or subtract any amount. The leaderboard ranks everyone, each score keeps its history and Share sends the leaderboard as text." },
    { q: "Can I use Quizmage as a pub quiz answer and score sheet?", a: "Yes. Answer sheet is made for your team's scribe: write the answers round by round, mark each one ✓ or ✗ and it counts the points per question and per round, with bonus points and a running total. It replaces pen and paper for your own team's answers." },
    { q: "Is Quizmage free?", a: "Yes. It is free and open source (MIT), needs no account or sign-in and runs in your browser." },
    { q: "Does my data leave my device?", a: "What you enter: not unless you choose it. Teams, scores, answers and quizzes stay in this browser on your device. They leave it only when you play a quiz online (team names, answers and the questions shown pass through Quizmage's room server and are deleted with the room), share a result, save, share or export a quiz file, or send a problem report yourself. Make a quiz with AI sends nothing to any AI service: you copy the text to your assistant yourself, and only the pictures its answer names are downloaded, from free sources: Wikimedia (Wikipedia, Wikidata, Wikimedia Commons), FlagCDN and the Art Institute of Chicago. “Copy and open ChatGPT” puts the instructions in the address of the ChatGPT page it opens, so ChatGPT receives them when that page opens, before you send them. Quizmage also counts how often its pages are opened: only the page, the country, the site you came from and the time, with no cookies and nothing you enter. You can turn it off in Settings." },
    { q: "Can my data disappear on an iPhone?", a: "In a Safari tab, yes: Safari may delete the data of a site you have not opened for 7 days. Add Quizmage to the Home Screen and it is kept. To be safe, use Settings → Export my data, and save each quiz with “Save quiz file”." },
    { q: "Does Quizmage work offline?", a: "Yes. After the first visit it works without a connection, also when installed. Three things need one: the AI windows (for your assistant, and to download the pictures its answer names), downloading Quizmage's own music for a quiz, and Play online." },
    { q: "Is Quizmage available in other languages?", a: "Yes. The app is in {languages}; choose the language in Settings." },
    { q: "Can I make and run my own pub quiz with Quizmage?", a: "Yes. Open Quizzes, add rounds of five kinds (Standard, Golden pyramid, Safe, Make the quizmaster laugh, Free game) and write questions with open, multiple-choice, true/false or number answers, pictures, audio or video — or press “Make a quiz with AI”, type a topic, choose who plays, copy the instructions to your own assistant (ChatGPT, Gemini, Claude or another) and paste its answer back: Quizmage checks it and makes the quiz. Select Play to run it on a TV or projector with a timer, points per team, a leaderboard and breaks, from a host panel with an audience window. Every team gets a hero that acts out the standings and the award ceremony (you can switch them off). With Play online (Beta) the teams answer on their own phones. Or select Export to play to get one HTML file that plays offline in any browser." },
    { q: "Can teams answer on their own phones?", a: "Yes, with Play online (Beta). Open a quiz in Quizzes, select Play and press “Play online (Beta)” on the Teams screen: it shows a PIN and a QR code, and Share or Copy invitation sends the room as a link. Each team scans the code, opens the link, or opens Quizzes, presses “Join a game (Beta)” and types the PIN, then picks a name and a hero. There is no account, up to 13 teams can play with one phone each, and it needs internet. A team can go back to the round's earlier questions and change its answers until you close the round. Tapped answers are scored for you and you mark the typed ones." },
    { q: "Can I play a quiz alone?", a: "Yes. Open a quiz in Quizzes, select Play and keep one team, or press “Play alone” on the Teams screen. Tap or type your answers on the slide: the ones you tap are scored for you, and you mark typed ones ✓ or ✗ after each round. The end shows your points out of all there were. The sample quizzes and an exported quiz file play alone too, also on a phone." },
  ],
  l10n: {
    bg: bgAppText,
    // German (languages PLAN G-02), on show since 0.58.0 (G-05); not yet read by a native speaker (SPEC D3: `betaLanguages`).
    de: deAppText,
  },
} as const satisfies AppConfig;
