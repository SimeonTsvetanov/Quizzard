/**
 * app.config.ts — the single source of truth for Quizmage (APP-STANDARD §0).
 * Menu, Help, legal pages, llms.txt, JSON-LD, manifest, sitemap and the README usage section are
 * GENERATED from this object. Never duplicate these values elsewhere.
 * Scaffolded from the forge template (PLAN T-01); embed, MCP, API and n8n are not part of
 * the app's v1 (SPEC §4), so their config fields were removed. The share target came in on
 * 2026-11-28, for "Make a quiz with AI" only (DECISIONS); it is set in app/vite.config.ts.
 */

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
  readonly help: AppConfig["help"];
  readonly faq: AppConfig["faq"];
}

/** Everything user-facing that the generator, the build and the app read. */
export interface AppConfig {
  readonly id: string; // kebab-case, = storage namespace ("quizzard:v1:…"); kept from the app's first name, Quizzard (DECISIONS 2026-12-07)
  /** URL path of the site: "/" on its own domain (was "/Quizzard/" on github.io until 0.54.0). Never derived from `id`. */
  readonly basePath: "/" | `/${string}/`;
  readonly name: string;
  readonly shortName?: string; // Home Screen label, ≤ 12 chars
  readonly tagline: string; // splash, share text, manifest, og-image; the tab title uses `titleTail`
  /** Home's tab title is "{name} — {titleTail}", ≤ 60 characters in every language (scripts/seo.ts `checkPageTitles`). */
  readonly titleTail: string;
  readonly description: string; // 1–2 sentences, ≤ 155 chars for <meta description>
  readonly url: string; // canonical URL; ends with basePath (generate.ts checks)
  readonly repo: string;
  readonly version: string; // = root package.json "version" (generate.ts fails on a mismatch); build injects it into HTML + JSON-LD
  /**
   * The languages on show — addresses, sitemap, hreflang, Settings, manifest; a subset of {@link APP_LANGUAGES}. English
   * first and default: it lives at the app's address, every other language in its own folder (`bg/`).
   */
  readonly languages: readonly AppLang[];
  /**
   * The languages on show whose words no native speaker has read yet (languages SPEC D3, PLAN G-06): wherever a person
   * chooses the language its name reads "Deutsch (Beta)" ({@link languageChoiceName}), and its Home shows a short line
   * that asks for mistakes. The one place that decides it: taking a code out removes the mark everywhere.
   */
  readonly betaLanguages?: readonly AppLang[];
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
  readonly analytics: { readonly umami: boolean }; // off by default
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
  readonly author: { readonly name: string; readonly country: string; readonly linkedin?: string; readonly github?: string }; // Legal notice, About, Support, JSON-LD
  /** `wasm: true` adds 'wasm-unsafe-eval' to script-src — only when the build ships .wasm (engineering → security §1). */
  readonly csp?: { readonly wasm?: boolean; /** Origins the app fetches from besides its own (CSP connect-src). */ readonly connect?: readonly string[] };
  /**
   * `googleVerification`: Search Console meta token (growth → seo-geo §3). `indexNowKey`: the IndexNow key (Bing and
   * others; 8–128 characters of a–z, A–Z, 0–9, dash) — public by design: generate.ts serves it as `<key>.txt` and
   * the deploy workflow sends the sitemap's URLs with it (scripts/indexnow.ts). Omit what is unused.
   */
  readonly seo?: { readonly googleVerification?: string; readonly indexNowKey?: string };
  readonly faq: readonly { readonly q: string; readonly a: string }[]; // 5–10, also FAQPage JSON-LD
  readonly shortcuts?: readonly { readonly name: string; readonly url: string }[];
  /**
   * Cache Storage names an older site at `basePath` left in browsers. The new service worker takes
   * over at once when it finds one and deletes exactly these (scripts/sw-handover.ts); the page then
   * shows no update offer for that take-over (app/src/pwa.ts).
   */
  readonly legacyCacheNames?: readonly string[];
}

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

/** The word for "beta" in each language, written after its own name in the language choices ("Deutsch (Beta)"). */
const BETA_WORDS: Readonly<Record<AppLang, string>> = { en: "beta", bg: "бета", de: "Beta" };

/**
 * Returns whether a language is still marked beta (`betaLanguages`, languages PLAN G-06).
 * @param config - the app
 * @param lang - the language
 */
export function isBetaLanguage(config: AppConfig, lang: AppLang): boolean {
  return config.betaLanguages?.includes(lang) === true;
}

/**
 * Returns the name a person chooses a language by (Settings, the footer's and the tool pages' language lists): its
 * own name, followed by "(Beta)" in its own words while `betaLanguages` lists it (languages PLAN G-06).
 * @param config - the app
 * @param lang - the language
 */
export function languageChoiceName(config: AppConfig, lang: AppLang): string {
  const name = LANGUAGE_NAMES[lang];
  return isBetaLanguage(config, lang) ? `${name} (${BETA_WORDS[lang]})` : name;
}

/**
 * The app's texts in one language; the first language is the config itself.
 * @param config - the app
 * @param lang - one of `config.languages`; a language without `l10n` texts reads the first language's
 */
export function textsOf(config: AppConfig, lang: AppLang): AppText {
  const base: AppText = { tagline: config.tagline, titleTail: config.titleTail, description: config.description, help: config.help, faq: config.faq };
  return lang === "en" ? base : (config.l10n?.[lang] ?? base); // English is always first (generate.ts checks)
}

/**
 * Returns the tab title of the app's Home in one language: "{name} — {title tail}". The name always comes first and
 * is never translated (Moni, LEARNINGS 2026-12-08).
 * @param config - the app
 * @param lang - one of `config.languages`
 */
export function pageTitle(config: AppConfig, lang: AppLang): string {
  return tabTitle(config.name, textsOf(config, lang));
}

/**
 * Returns Home's tab title from the name and one language's texts (the shell, which holds only the texts of the
 * language on show: languages PLAN G-07).
 * @param name - the app's name, never translated
 * @param texts - the texts of the language on show
 */
export function tabTitle(name: string, texts: AppText): string {
  return `${name} — ${texts.titleTail}`;
}

export const app = {
  id: "quizzard",
  basePath: "/",
  name: "Quizmage",
  tagline: "The Quiz Toolkit",
  titleTail: "Free Pub Quiz Maker, Teams & Score Keeper",
  description: "Free pub quiz and game night toolkit: quiz maker, random team generator, score keeper and answer sheet. Works offline, no account, data stays with you.",
  url: "https://quizmage.com/",
  repo: "https://github.com/SimeonTsvetanov/Quizzard",
  version: "0.58.0",
  languages: ["en", "bg", "de"],
  // German is Claude's text, not yet read by a native speaker (SPEC D3): marked until a person has (PLAN G-06).
  betaLanguages: ["de"],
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
  analytics: { umami: false },
  storage: { tiers: ["prefs", "indexeddb"], stores: ["theme", "language", "dismissed prompts", "report draft", "quizzes"] },
  limits: {},
  feedback: { webhook: null },
  // "Make a quiz with AI" fetches the pictures an assistant named, only when its answer names any: Wikipedia
  // (en, bg) and Wikidata lead to Wikimedia Commons (its API and file hosts); country flags from FlagCDN; public-domain
  // artworks from the Art Institute of Chicago (DECISIONS 2026-11-28, 2026-11-29; privacy "Pictures for a quiz made with AI").
  csp: { connect: ["https://commons.wikimedia.org", "https://thumb.wikimedia.org", "https://upload.wikimedia.org", "https://en.wikipedia.org", "https://bg.wikipedia.org", "https://de.wikipedia.org", "https://www.wikidata.org", "https://flagcdn.com", "https://api.artic.edu", "https://www.artic.edu"] },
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
      { name: "Quizzes", route: "#/quiz", text: "Create and play quizzes — a quiz maker for your own pub quiz or quiz night: questions with open, multiple-choice or true/false answers, pictures, audio and video, and time and points per round or per question. Cut and shrink a clip while you add it (in most current browsers) and show a picture, a sound or a video with the answer. Add music that plays while a question's time runs — a song per question, a folder of songs for the whole quiz, or Quizmage's own free music (CC0, downloaded only when you choose it). Five round kinds: Standard, Golden pyramid, Safe, Make the quizmaster laugh and Free game. Or let your own AI assistant (ChatGPT, Gemini, Claude or another) write it: Make a quiz with AI asks for the topic, who plays, the difficulty, the language, the rounds, the questions and the kinds of answer in a short form, with pictures from Wikimedia Commons ticked from the start — the assistant only names what a picture shows, and Quizmage downloads the free picture itself from Wikimedia, FlagCDN (country flags) or the Art Institute of Chicago (paintings); you copy the instructions to the assistant and paste its answer back, and Quizmage checks it and makes the quiz in the language you chose. Write rounds with AI and Write questions with AI add to a quiz you have, with Undo, and Check the answers with AI lists the answers your assistant doubts. Quizmage sends nothing to any AI service. Play it on a TV or projector, in a dark or a light look that follows your theme, with a timer, points, a leaderboard and breaks, from a host panel with a separate audience window, in English, Bulgarian or German. Switch on the heroes and every team gets one that acts out the standings and the award ceremony. Or export it as one HTML file that plays offline in any browser. Quizzes stay on your device; a quiz file moves one to another device." },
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
  author: { name: "Simeon Tsvetanov", country: "Bulgaria", linkedin: "https://www.linkedin.com/in/simeon-tsvetanov-a00963159", github: "https://github.com/SimeonTsvetanov" },
  faq: [
    { q: "What is Quizmage?", a: "Quizmage is a free toolkit for pub quizzes and game nights with four tools: Teams makes random teams, Scores keeps score for game night, Answer sheet records your team's answers and points and Quizzes lets you create and play your own quiz — or let your AI assistant write it. It runs in your browser and works offline." },
    { q: "How do I split people into random teams?", a: "Open Teams, type or paste the names one per line, choose 2 to 10 teams and tap “Generate teams”. Every split is equally likely and team sizes differ by at most one." },
    { q: "How do I keep score on game night?", a: "Open Scores, add each player by name and tap + or − on a card to change that score by one point, or tap the score to add or subtract any amount. The leaderboard ranks everyone, each score keeps its history and Share sends the leaderboard as text." },
    { q: "Can I use Quizmage as a pub quiz answer and score sheet?", a: "Yes. Answer sheet is made for your team's scribe: write the answers round by round, mark each one ✓ or ✗ and it counts the points per question and per round, with bonus points and a running total. It replaces pen and paper for your own team's answers." },
    { q: "Is Quizmage free?", a: "Yes. It is free and open source (MIT), needs no account or sign-in and runs in your browser." },
    { q: "Does my data leave my device?", a: "No. Teams, scores, answers and quizzes stay in this browser on your device and are never uploaded. They leave it only when you share a result, save, share or export a quiz file, or send a problem report yourself. Make a quiz with AI sends nothing to any AI service: you copy the text to your assistant yourself, and only the pictures its answer names are downloaded, from free sources: Wikimedia (Wikipedia, Wikidata, Wikimedia Commons), FlagCDN and the Art Institute of Chicago." },
    { q: "Can my data disappear on an iPhone?", a: "In a Safari tab, yes: Safari may delete the data of a site you have not opened for 7 days. Add Quizmage to the Home Screen and it is kept. To be safe, use Settings → Export my data, and save each quiz with “Save quiz file”." },
    { q: "Does Quizmage work offline?", a: "Yes. After the first visit it works without a connection, also when installed. Only the AI windows need one: for your assistant, and to download the pictures its answer names." },
    { q: "Is Quizmage available in other languages?", a: "Yes. The app is in English, Bulgarian and German (beta: the German version is new); choose the language in Settings." },
    { q: "Can I make and run my own pub quiz with Quizmage?", a: "Yes. Open Quizzes, add rounds of five kinds (Standard, Golden pyramid, Safe, Make the quizmaster laugh, Free game) and write questions with open, multiple-choice or true/false answers, pictures, audio or video — or press “Make a quiz with AI”, fill in a short form, copy the instructions to your own assistant (ChatGPT, Gemini, Claude or another) and paste its answer back: Quizmage checks it and makes the quiz. Select Play to run it on a TV or projector with a timer, points per team, a leaderboard and breaks, from a host panel with an audience window. Switch on the heroes and every team gets one that acts out the standings and the award ceremony. Or select Export to play to get one HTML file that plays offline in any browser." },
  ],
  l10n: {
    bg: {
      // Moni chose it on 2026-12-09 (PLAN T-19, DECISIONS); the og-image keeps the English brand line.
      tagline: "Всичко за куиз вечерта",
      titleTail: "безплатен създател на куизове, отбори и точки",
      description: "Безплатни инструменти за куиз и игрални вечери: създател на куизове, случайни отбори, точки и лист за отговори. Офлайн, без акаунт, данните са при Вас.",
      help: {
        steps: [
          "Докоснете „Куизове“, голямата карта най-горе, за да направите свой куиз (или натиснете там „Направи куиз с ИИ“ и го оставете на Вашия асистент), после го играйте на голям екран или го експортирайте като един файл, който работи офлайн.",
          "Докоснете „Отбори“, за да разделите хората на честни случайни отбори.",
          "Докоснете „Точки“, за да водите резултата по време на играта.",
          "Докоснете „Лист за отговори“, за да записвате отговорите на отбора и да броите точките му рунд по рунд.",
          "Стрелката горе вляво връща към всички инструменти. Инсталирайте Quizmage, за да го ползвате офлайн на куиз вечерта.",
        ],
        features: [
          { name: "Отбори", text: "Генератор на случайни отбори: напишете или поставете имената, изберете от 2 до 10 отбора и получете честни отбори, чийто размер се различава най-много с един, готови за копиране или споделяне." },
          { name: "Точки", text: "Водене на резултат за игрална вечер: добавете до 50 играчи, променяйте точките с + и − или с произволна стойност, дайте цвят на всяко име (цветовете на мипълите от настолните игри или Ваш), следете класирането и историята на всеки резултат и споделете класирането като текст." },
          { name: "Лист за отговори", text: "Собствен лист за отговори на отбора за куиз: записвайте отговорите рунд по рунд, отбелязвайте всеки с ✓ или ✗ и вижте точките за въпрос и за рунд, бонус точките и общия резултат." },
          { name: "Куизове", text: "Създавайте и играйте куизове — създател на куизове за Вашия куиз или куиз вечер: въпроси с отворен отговор, избор от няколко или вярно/невярно, снимки, аудио и видео, време и точки за рунд или за отделен въпрос. Изрежете и смалете клип още при добавянето му (в повечето съвременни браузъри) и покажете картина, звук или видео с отговора. Добавете музика, която свири, докато тече времето на въпроса — песен за въпрос или папка с песни за целия куиз. Пет вида рундове: „Обикновен“, „Златна пирамида“, „Сейф“, „Разсмей куизмастъра“ и „Свободна игра“. Или оставете Вашия ИИ асистент (ChatGPT, Gemini, Claude или друг) да го напише: „Направи куиз с ИИ“ пита в кратък формуляр за темата, кой играе, трудността, езика, рундовете, въпросите и видовете отговор, като „Снимки от свободни източници“ е отметнато от самото начало — асистентът само посочва какво показва снимката, а Quizmage сам изтегля свободната снимка от Wikimedia, FlagCDN (знамена на държави) или Art Institute of Chicago (картини); копирате инструкциите в асистента и поставяте отговора му обратно, а Quizmage го проверява и прави куиза на избрания от Вас език. „Напиши рундове с ИИ“ и „Напиши въпроси с ИИ“ добавят към вече направен куиз, с „Отмени“, а „Провери отговорите с ИИ“ изброява отговорите, в които асистентът се съмнява. Quizmage не изпраща нищо на никоя ИИ услуга. Играйте на телевизор или проектор, в тъмен или светъл вид според темата Ви, с таймер, точки, класиране и почивки, от панел за водещия с отделен прозорец за публиката, на английски, български или немски. Включете героите и всеки отбор получава герой, който разиграва класирането и награждаването. Или го експортирайте като един HTML файл, който работи офлайн във всеки браузър. Куизовете остават на Вашето устройство; файл на куиз го пренася на друго устройство." },
        ],
      },
      faq: [
        { q: "Какво е Quizmage?", a: "Quizmage е безплатен комплект от инструменти за куиз и игрални вечери с четири части: „Отбори“ прави случайни отбори, „Точки“ води резултата на игралната вечер, „Лист за отговори“ записва отговорите и точките на Вашия отбор, а с „Куизове“ създавате и играете свой собствен куиз — или оставяте Вашия ИИ асистент да го напише. Работи в браузъра Ви и без интернет." },
        { q: "Как да разделя хората на случайни отбори?", a: "Отворете „Отбори“, напишете или поставете имената по едно на ред, изберете от 2 до 10 отбора и натиснете „Направи отбори“. Всяко разпределение е еднакво вероятно, а размерът на отборите се различава най-много с един." },
        { q: "Как да водя резултата на игрална вечер?", a: "Отворете „Точки“, добавете всеки играч с име и натиснете + или − на картата му, за да промените точките с една, или натиснете самия резултат, за да добавите или извадите произволна стойност. Класирането подрежда всички, всеки резултат пази историята си, а „Сподели“ изпраща класирането като текст." },
        { q: "Може ли Quizmage да е лист за отговори и точки на куиз?", a: "Да. „Лист за отговори“ е направен за човека, който записва за отбора: пишете отговорите рунд по рунд, отбелязвате всеки с ✓ или ✗, а листът брои точките за въпрос и за рунд, с бонус точки и общ резултат. Заменя химикалката и листа за собствените отговори на отбора Ви." },
        { q: "Безплатен ли е Quizmage?", a: "Да. Безплатен е, с отворен код (MIT), без акаунт и вход, и работи в браузъра Ви." },
        { q: "Напускат ли данните ми устройството?", a: "Не. Отборите, точките, отговорите и куизовете остават в този браузър на Вашето устройство и никога не се качват. Напускат го само когато Вие споделите резултат, запазите, споделите или експортирате файл на куиз, или изпратите съобщение за проблем. „Направи куиз с ИИ“ не изпраща нищо на никоя ИИ услуга: текста към асистента копирате Вие, а се изтеглят само снимките, посочени в отговора му, и то от свободни източници: Wikimedia (Уикипедия, Wikidata, Wikimedia Commons), FlagCDN и Art Institute of Chicago." },
        { q: "Могат ли данните ми да изчезнат на iPhone?", a: "В раздел на Safari — да: Safari може да изтрие данните на сайт, който не сте отваряли 7 дни. Добавете Quizmage към началния екран и те се пазят. За сигурност ползвайте Настройки → „Експортирай данните ми“ и запазете всеки куиз със „Запази файл на куиза“." },
        { q: "Работи ли Quizmage офлайн?", a: "Да. След първото посещение работи и без връзка, също и като инсталирано приложение. Връзка е нужна само за прозорците с ИИ: за асистента и за изтеглянето на снимките, посочени в отговора му." },
        { q: "Има ли Quizmage на български?", a: "Да. Приложението е на английски, български и немски (немската версия е нова, бета); изберете езика от „Настройки“." },
        { q: "Мога ли да направя и да водя свой куиз с Quizmage?", a: "Да. Отворете „Куизове“, добавете рундове от пет вида („Обикновен“, „Златна пирамида“, „Сейф“, „Разсмей куизмастъра“, „Свободна игра“) и напишете въпроси с отворен отговор, избор от няколко или вярно/невярно, със снимки, аудио или видео — или натиснете „Направи куиз с ИИ“, попълнете кратък формуляр, копирайте инструкциите в своя асистент (ChatGPT, Gemini, Claude или друг) и поставете отговора му обратно: Quizmage го проверява и прави куиза. Изберете „Играй“, за да го водите на телевизор или проектор с таймер, точки за всеки отбор, класиране и почивки, от панел за водещия с прозорец за публиката. Включете героите и всеки отбор получава герой, който разиграва класирането и награждаването. Или изберете „Експорт за игра“ за един HTML файл, който работи офлайн във всеки браузър." },
      ],
    },
    // German (languages PLAN G-02): words and voice of docs/languages/GLOSSARY-de.md; on show since 0.58.0 (G-05).
    // Written by Claude, not yet read by a native speaker (SPEC D3: `betaLanguages`).
    de: {
      tagline: "Alles für den Quizabend",
      titleTail: "Quiz erstellen, Teams auslosen & Punkte zählen",
      description: "Kostenlose Tools für Kneipenquiz und Spieleabend: Quiz erstellen, Teams auslosen, Punkte zählen, Antwortbogen. Offline, ohne Konto, Daten bleiben bei dir.",
      help: {
        steps: [
          "Tippe auf „Quizze“, die große Karte ganz oben, um dein eigenes Quiz zu machen (oder tippe dort auf „Quiz mit KI erstellen“ und lass es deinen eigenen KI-Assistenten schreiben). Spiel es dann auf einem großen Bildschirm oder exportiere es als eine Datei, die offline läuft.",
          "Tippe auf „Teams“, um Leute in faire, zufällige Teams aufzuteilen.",
          "Tippe auf „Punkte“, um während des Spiels den Punktestand zu führen.",
          "Tippe auf „Antwortbogen“, um die Antworten deines Teams aufzuschreiben und seine Punkte Runde für Runde zu zählen.",
          "Der Pfeil oben links bringt dich zurück zu allen Tools. Installiere Quizmage, um es an deinem Quizabend offline zu nutzen.",
        ],
        features: [
          { name: "Teams", text: "Ein Team-Generator per Zufall: Schreib oder füge die Namen ein, wähle 2 bis 10 Teams und bekomm faire Teams, deren Größe sich um höchstens eine Person unterscheidet – fertig zum Kopieren oder Teilen." },
          { name: "Punkte", text: "Ein Punktezähler für den Spieleabend: Füge bis zu 50 Spieler hinzu, ändere Punkte mit + und − oder um eine beliebige Zahl, gib jedem Namen eine Farbe (die Meeple-Farben von Brettspielen oder deine eigene), verfolge die Rangliste und den Verlauf jeder Punktzahl und teile die Rangliste als Text." },
          { name: "Antwortbogen", text: "Der eigene Antwortbogen eines Teams fürs Kneipenquiz: Schreib die Antworten Runde für Runde auf, markiere jede mit ✓ oder ✗ und sieh die Punkte pro Frage und pro Runde, Bonuspunkte und den Gesamtstand." },
          { name: "Quizze", text: "Quizze erstellen und spielen – ein Quiz-Maker für dein eigenes Kneipenquiz oder deinen Quizabend: Fragen mit offener Antwort, Multiple Choice oder Wahr/Falsch, Bilder, Ton und Video, Zeit und Punkte pro Runde oder pro Frage. Schneide und verkleinere einen Clip schon beim Hinzufügen (in den meisten aktuellen Browsern) und zeig ein Bild, einen Ton oder ein Video mit der Antwort. Füge Musik hinzu, die läuft, während die Zeit einer Frage abläuft – ein Song pro Frage, ein Ordner mit Songs für das ganze Quiz oder Quizmages eigene freie Musik (CC0, nur heruntergeladen, wenn du sie wählst). Fünf Rundenarten: Standardrunde, Goldene Pyramide, Der Tresor, Lachrunde und Freies Spiel. Oder lass es deinen eigenen KI-Assistenten schreiben (ChatGPT, Gemini, Claude oder einen anderen): „Quiz mit KI erstellen“ fragt in einem kurzen Formular nach Thema, Publikum, Schwierigkeit, Sprache, Runden, Fragen und Antwortarten, und „Bilder aus freien Quellen“ ist von Anfang an angehakt – der Assistent nennt nur, was ein Bild zeigt, und Quizmage lädt das freie Bild selbst von Wikimedia, FlagCDN (Länderflaggen) oder dem Art Institute of Chicago (Gemälde) herunter; du kopierst die Anweisungen zum Assistenten und fügst seine Antwort wieder ein, und Quizmage prüft sie und macht das Quiz in der Sprache, die du gewählt hast. „Runden mit KI schreiben“ und „Fragen mit KI schreiben“ ergänzen ein Quiz, das du schon hast, mit „Rückgängig“, und „Antworten mit KI prüfen“ listet die Antworten auf, die dein Assistent bezweifelt. Quizmage schickt nichts an einen KI-Dienst. Spiel es auf einem Fernseher oder Beamer, in einem dunklen oder hellen Design, das deinem Design folgt, mit Timer, Punkten, Rangliste und Pausen, über eine Steuerung mit eigenem Fenster fürs Publikum, auf Englisch, Bulgarisch oder Deutsch. Schalte die Helden ein, und jedes Team bekommt einen, der die Rangliste und die Siegerehrung nachspielt. Oder exportiere es als eine HTML-Datei, die in jedem Browser offline läuft. Quizze bleiben auf deinem Gerät; eine Quizdatei bringt eines auf ein anderes Gerät." },
        ],
      },
      faq: [
        { q: "Was ist Quizmage?", a: "Quizmage ist ein kostenloser Werkzeugkasten für Kneipenquiz und Spieleabend mit vier Tools: „Teams“ lost zufällige Teams aus, „Punkte“ zählt die Punkte am Spieleabend, „Antwortbogen“ hält die Antworten und Punkte deines Teams fest, und mit „Quizze“ erstellst und spielst du dein eigenes Quiz – oder lässt es deinen KI-Assistenten schreiben. Es läuft in deinem Browser und funktioniert offline." },
        { q: "Wie teile ich Leute in zufällige Teams auf?", a: "Öffne „Teams“, schreib oder füge die Namen ein, einen pro Zeile, wähle 2 bis 10 Teams und tippe auf „Teams auslosen“. Jede Aufteilung ist gleich wahrscheinlich, und die Teams unterscheiden sich um höchstens eine Person." },
        { q: "Wie zähle ich Punkte am Spieleabend?", a: "Öffne „Punkte“, füge alle Spieler mit Namen hinzu und tippe auf einer Karte auf + oder −, um die Punktzahl um einen Punkt zu ändern, oder tippe auf die Punktzahl, um eine beliebige Zahl dazuzugeben oder abzuziehen. Die Rangliste ordnet alle, jede Punktzahl behält ihren Verlauf, und „Teilen“ schickt die Rangliste als Text." },
        { q: "Kann ich Quizmage als Antwortbogen und Punktezettel fürs Kneipenquiz nutzen?", a: "Ja. „Antwortbogen“ ist für die Person gemacht, die fürs Team schreibt: Schreib die Antworten Runde für Runde auf, markiere jede mit ✓ oder ✗, und der Bogen zählt die Punkte pro Frage und pro Runde, mit Bonuspunkten und Gesamtstand. Er ersetzt Stift und Papier für die Antworten deines Teams." },
        { q: "Ist Quizmage kostenlos?", a: "Ja. Es ist kostenlos und Open Source (MIT), braucht kein Konto und keine Anmeldung und läuft in deinem Browser." },
        { q: "Verlassen meine Daten mein Gerät?", a: "Nein. Teams, Punkte, Antworten und Quizze bleiben in diesem Browser auf deinem Gerät und werden nie hochgeladen. Sie verlassen es nur, wenn du selbst ein Ergebnis teilst, eine Quizdatei speicherst, teilst oder exportierst oder ein Problem meldest. „Quiz mit KI erstellen“ schickt nichts an einen KI-Dienst: Den Text für deinen Assistenten kopierst du selbst, und heruntergeladen werden nur die Bilder, die seine Antwort nennt, aus freien Quellen: Wikimedia (Wikipedia, Wikidata, Wikimedia Commons), FlagCDN und das Art Institute of Chicago." },
        { q: "Können meine Daten auf einem iPhone verschwinden?", a: "In einem Safari-Tab ja: Safari kann die Daten einer Seite löschen, die du 7 Tage lang nicht geöffnet hast. Füge Quizmage zum Home-Bildschirm hinzu, dann bleiben sie erhalten. Zur Sicherheit nutze Einstellungen → „Meine Daten exportieren“ und speichere jedes Quiz mit „Quizdatei speichern“." },
        { q: "Funktioniert Quizmage offline?", a: "Ja. Nach dem ersten Besuch funktioniert es ohne Verbindung, auch installiert. Nur die KI-Fenster brauchen eine: für deinen Assistenten und um die Bilder herunterzuladen, die seine Antwort nennt." },
        { q: "Gibt es Quizmage auf Deutsch?", a: "Ja. Die App gibt es auf Englisch, Bulgarisch und Deutsch (die deutsche Fassung ist neu und noch Beta); wähle die Sprache in den Einstellungen." },
        { q: "Kann ich mit Quizmage mein eigenes Kneipenquiz erstellen und leiten?", a: "Ja. Öffne „Quizze“, füge Runden von fünf Arten hinzu (Standardrunde, Goldene Pyramide, Der Tresor, Lachrunde, Freies Spiel) und schreib Fragen mit offener Antwort, Multiple Choice oder Wahr/Falsch, mit Bildern, Ton oder Video – oder tippe auf „Quiz mit KI erstellen“, füll ein kurzes Formular aus, kopiere die Anweisungen zu deinem eigenen Assistenten (ChatGPT, Gemini, Claude oder einem anderen) und füge seine Antwort wieder ein: Quizmage prüft sie und macht das Quiz. Wähle „Spielen“, um es auf einem Fernseher oder Beamer zu leiten, mit Timer, Punkten pro Team, Rangliste und Pausen, über eine Steuerung mit Fenster fürs Publikum. Schalte die Helden ein, und jedes Team bekommt einen, der die Rangliste und die Siegerehrung nachspielt. Oder wähle „Zum Spielen exportieren“ für eine HTML-Datei, die in jedem Browser offline läuft." },
      ],
    },
  },
} as const satisfies AppConfig;
