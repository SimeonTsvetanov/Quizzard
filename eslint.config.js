// ESLint 10 flat config — engineering → typescript §4 and code-quality §9.
// Every code-quality rule a tool can check lives here, so reviews focus on judgement calls.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

/** Files whose tool requires `export default` (code-quality §2). */
const TOOL_CONFIG_FILES = ["**/*.config.{js,ts,mjs,mts}", "**/pw.*.config.ts"];
/** Tests read best as long `describe` blocks; size limits apply to source only. */
const TEST_FILES = ["**/*.test.ts", "**/*.spec.ts", "tests/**"];

// The quiz player's import and global bans. In flat config a later block that sets the same rule for the same
// files REPLACES the earlier options, so every stricter block below (game/, render/, heroes/) repeats these
// (heroes PLAN §1.1; test/heroes/lint.test.ts holds them).
const PLAYER = "miniapps/quiz/packages/player/src";
/** Packages no player file imports: the full core loads Zod, and Zod has no place in the exported page. */
const PLAYER_PATHS = [{ name: "@simeonts/quizzard-quiz-core", message: "import '@simeonts/quizzard-quiz-core/play' — the full core loads Zod." }, { name: "zod", message: "no Zod in the player." }];
/** Folders no player file imports: only core's play entry and the player's own files. */
const PLAYER_PATTERNS = [{ group: ["**/miniapp/**", "@simeonts/quizzard-quiz-miniapp*", "**/core/src/**", "**/app/**"], message: "the player imports only core's play entry and its own files (quiz-creator PLAN §2 rule 2)." }, { group: ["@simeonts/quizzard-quiz-online*", "**/online/**", "**/online-core/**"], message: "the player never imports an online package: online code plugs in through PlayerOptions.extension and stays out of the exported page (online ARCHITECTURE §2)." }];
/** Browser storage: only the exported page's entry touches it (the player is handed a `GameStorage`). */
const STORAGE_GLOBALS = ["localStorage", "sessionStorage", "indexedDB", "caches"];

export default tseslint.config(
  // miniapps/teams and miniapps/scores came from their own repos with their own lint setups and are not
  // linted here yet (STATUS); miniapps/sheet was written here and is.
  { ignores: [".claude/**", "miniapps/teams/**", "miniapps/scores/**", "**/*.d.ts", "**/dist/**", "**/.tsbuild/**", "app/public/**", "tests/e2e/fixtures/**", "coverage/**", "playwright-report/**", "test-results/**", "**/.wrangler/**"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { project: ["./tsconfig.eslint.json"], tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Types and imports
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "as", objectLiteralTypeAssertions: "never" }],
      "@typescript-eslint/explicit-module-boundary-types": "error",
      // Modules: named exports only (tool configs are exempt below)
      "no-restricted-syntax": ["error", { selector: "ExportDefaultDeclaration", message: "Use a named export (code-quality §2)." }],
      // Clarity
      eqeqeq: ["error", "always", { null: "ignore" }],
      curly: ["error", "multi-line"],
      "no-nested-ternary": "error",
      "prefer-template": "error",
      "max-depth": ["error", 3],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      // Security §1: no HTML/code sinks (string timers: @typescript-eslint/no-implied-eval, in strict)
      "no-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "no-restricted-properties": [
        "error",
        ...["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc"].map((property) => ({ property, message: "HTML sink — use textContent or h() (engineering → security §1)." })),
        ...["write", "writeln"].map((property) => ({ object: "document", property, message: "HTML sink — use textContent or h() (engineering → security §1)." })),
      ],
      // Naming (code-quality §1); object keys stay free for i18n keys, headers and JSON shapes
      "@typescript-eslint/naming-convention": [
        "error",
        { selector: "default", format: ["camelCase"], leadingUnderscore: "allow" },
        { selector: "import", format: null },
        { selector: "variable", format: ["camelCase", "UPPER_CASE", "PascalCase"] },
        { selector: "function", format: ["camelCase", "PascalCase"] },
        { selector: "typeLike", format: ["PascalCase"] },
        { selector: "enumMember", format: ["PascalCase", "UPPER_CASE"] },
        { selector: ["objectLiteralProperty", "typeProperty", "objectLiteralMethod"], format: null },
      ],
    },
  },
  { files: TOOL_CONFIG_FILES, rules: { "no-restricted-syntax": "off" } },
  { files: TEST_FILES, rules: { "max-lines-per-function": "off", "max-lines": "off" } },
  // Layers (engineering → structure §1–2): dependencies point one way, other packages by name only.
  { files: ["packages/core/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/app/**", "**/service/**"], message: "core imports nothing of ours (structure §1)." }] }], "no-restricted-globals": ["error", "document", "window", "localStorage", "sessionStorage", "indexedDB", "navigator", "fetch"] } },
  // The quiz creator's core (docs/quiz-creator/PLAN.md §2 rule 2): no DOM, no storage, never its UI or player.
  { files: ["miniapps/quiz/packages/core/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/app/**", "**/miniapp/**", "**/player/**"], message: "the quiz core never imports UI (quiz-creator PLAN §2 rule 2)." }] }], "no-restricted-globals": ["error", "document", "window", "localStorage", "sessionStorage", "indexedDB", "navigator", "fetch"] } },
  // Play online's pure package (docs/online/ARCHITECTURE.md §1): it imports only the quiz core's play entry and its own
  // files, and touches no DOM, storage, socket, network, crypto or clock — the room, the host and the phone hand them in.
  { files: ["miniapps/quiz/packages/online-core/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-core/play$|\\./)", message: "online-core imports only '@simeonts/quizzard-quiz-core/play' and its own files (online ARCHITECTURE §1)." }] }], "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "self", "navigator", "location", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "crypto", "Date", "performance", "setTimeout", "setInterval", "requestAnimationFrame", "process", "Buffer"] } },
  // Play online's host side (docs/online/ARCHITECTURE.md §1): it imports online-core, the player's types and its
  // `./kit`, and its own files — never the player's other entries, the quiz core directly or the creator — and touches no
  // browser storage. Its game (`src/host/game/`) is pure like the player's reducer: no DOM, storage, socket, network or clock.
  { files: ["miniapps/quiz/packages/online/src/host/**"], rules: { "@typescript-eslint/no-restricted-imports": ["error", { paths: [{ name: "@simeonts/quizzard-quiz-player", message: "the host takes only the player's types from its root; values come through '@simeonts/quizzard-quiz-player/kit' (online ARCHITECTURE §1).", allowTypeImports: true }], patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-online-core$|@simeonts/quizzard-quiz-player$|@simeonts/quizzard-quiz-player/kit$|\\.{1,2}/)", message: "online/host imports only online-core, the player's types and './kit', and its own files (online ARCHITECTURE §1)." }] }], "no-restricted-globals": ["error", ...STORAGE_GLOBALS] } },
  // Play online's link (docs/online/ARCHITECTURE.md §1 `link/`): the only online code with `WebSocket` and `fetch`; it
  // imports online-core and its own files, and touches no browser storage.
  { files: ["miniapps/quiz/packages/online/src/link/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-online-core$|\\./)", message: "online/link imports only online-core and its own files (online ARCHITECTURE §1)." }] }], "no-restricted-globals": ["error", ...STORAGE_GLOBALS] } },
  // Play online's phone page (docs/online/ARCHITECTURE.md §1 `phone/`, §7): online-core, the link and its own files, of the
  // player only the light `./mascots` and `./hero-stills` (never its root, `./kit` or `./heroes`: no player, no rig on
  // the phone), Lucide's marks — never the host. Browser storage only in its storage module.
  { files: ["miniapps/quiz/packages/online/src/phone/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-online-core$|@simeonts/quizzard-quiz-player/(?:mascots|hero-stills)$|lucide$|\\./|\\.\\./(?!host/|\\.\\./))", message: "online/phone imports only online-core, ../link, the player's './mascots' and './hero-stills', Lucide and its own files (online ARCHITECTURE §1)." }] }] } },
  { files: ["miniapps/quiz/packages/online/src/phone/**"], ignores: ["miniapps/quiz/packages/online/src/phone/storage.ts"], rules: { "no-restricted-globals": ["error", ...STORAGE_GLOBALS] } },
  { files: ["miniapps/quiz/packages/online/src/host/game/**"], rules: { "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "self", "navigator", "location", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "crypto", "Date", "performance", "setTimeout", "setInterval", "requestAnimationFrame"] } },
  // Agents' tool catalogue (docs/agents/SPEC.md §4a): it imports only the quiz core (its root, its `./draft` and `./wanted` doors) and
  // its own files, and touches no DOM, storage, socket, network, crypto or clock — the workspace hands them in.
  { files: ["miniapps/quiz/packages/agent-tools/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-core$|@simeonts/quizzard-quiz-core/(?:draft|wanted)$|\\.{1,2}/)", message: "agent-tools imports only the quiz core, its './draft' and './wanted' doors and its own files (agents SPEC §4a)." }] }], "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "self", "navigator", "location", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "crypto", "Date", "performance", "setTimeout", "setInterval", "requestAnimationFrame", "process", "Buffer"] } },
  // Agents' link (docs/agents/SPEC.md §4a door B): the frames between the open app and the relay, their guards and limits,
  // the pairing code. It imports only its own files and touches no DOM, storage, socket, network, crypto or clock: the
  // app and the relay hand random bytes and the time in.
  { files: ["miniapps/quiz/packages/agent-link/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!\\./)", message: "agent-link imports only its own files (agents SPEC §4a)." }] }], "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "self", "navigator", "location", "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "crypto", "Date", "performance", "setTimeout", "setInterval", "requestAnimationFrame", "process", "Buffer"] } },
  // The quiz creator's UI (quiz-creator PLAN §2 rule 2): browser storage only inside its storage module; the slide
  // renderer and the per-kind / per-answer UI parts (later also the player's) never import the creator's screens, state or storage (the slide renderer itself lives in the player package).
  { files: ["miniapps/quiz/packages/miniapp/src/**"], ignores: ["miniapps/quiz/packages/miniapp/src/storage/**"], rules: { "no-restricted-globals": ["error", "localStorage", "sessionStorage", "indexedDB", "caches"] } },
  { files: ["miniapps/quiz/packages/miniapp/src/{render,kinds-ui,answers-ui}/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/screens/**", "**/app/**", "**/storage/**"], message: "the slide renderer and the UI parts stay free of creator-only code (quiz-creator PLAN §2)." }] }] } },
  // The creator loads the player lazily ("Play", the audience window): everywhere else it imports only the slide
  // (`…-player/render`), so the game, the views and the host's tools stay out of its first chunk (SPEC AC11: 60 KB).
  // The heroes are a lazy chunk of their own, imported only by src/play/heroes.ts (heroes PLAN §1.5).
  { files: ["miniapps/quiz/packages/miniapp/src/**"], ignores: ["miniapps/quiz/packages/miniapp/src/play/**"], rules: { "@typescript-eslint/no-restricted-imports": ["error", { paths: [{ name: "@simeonts/quizzard-quiz-player", message: "import '@simeonts/quizzard-quiz-player/render'; the whole player only from src/play/ (lazy).", allowTypeImports: true }, { name: "@simeonts/quizzard-quiz-player/heroes", message: "the heroes load only from src/play/ (their own lazy chunk).", allowTypeImports: true }, { name: "@simeonts/quizzard-quiz-player/heroes-lab", message: "the heroes load only from src/play/ (their own lazy chunk).", allowTypeImports: true }, { name: "@simeonts/quizzard-quiz-player/lab", message: "the player's stage is for src/play/ only (the /mascots playground).", allowTypeImports: true }, { name: "@simeonts/quizzard-quiz-online/host", message: "\"Play online\" loads only from src/play/ (online-offer.ts, its own lazy chunk: online ARCHITECTURE §1).", allowTypeImports: true }, { name: "@simeonts/quizzard-quiz-online/link", message: "\"Play online\" loads only from src/play/ (online-offer.ts, its own lazy chunk: online ARCHITECTURE §1).", allowTypeImports: true }] }] } },
  // The quiz player (quiz-creator PLAN §2 rule 2): it imports the core's `play` entry (no Zod: the exported page has a
  // strict CSP and a size budget) and its own files — never the creator, the full core or Zod. Storage is handed to it
  // (`GameStorage`); only the exported page's entry touches localStorage.
  { files: [`${PLAYER}/**`], rules: { "no-restricted-imports": ["error", { paths: PLAYER_PATHS, patterns: PLAYER_PATTERNS }] } },
  { files: [`${PLAYER}/**`], ignores: [`${PLAYER}/standalone.ts`], rules: { "no-restricted-globals": ["error", ...STORAGE_GLOBALS] } },
  // The heroes (heroes PLAN §1.1) are loaded apart: main code gets them only as the API of hero-types.ts, handed
  // in (PlayerOptions.heroes); the heroes get plain data, never the player's screens, words or game; the
  // director's planning is pure like the reducer.
  { files: [`${PLAYER}/**`], ignores: [`${PLAYER}/heroes/**`], rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ group: ["**/heroes/**"], message: "main code reaches the heroes only through PlayerOptions.heroes (hero-types.ts); type imports are fine (heroes PLAN §1.1).", allowTypeImports: true }] }] } },
  { files: [`${PLAYER}/heroes/**`], rules: { "no-restricted-imports": ["error", { paths: PLAYER_PATHS, patterns: [...PLAYER_PATTERNS, { group: ["**/ui/**", "**/views/**", "**/i18n/**", "**/game/step.ts", "**/player.ts", "**/audience.ts", "**/channel.ts", "**/windows.ts"], message: "the heroes get plain data, never the player's screens, words or game (heroes PLAN §1.1)." }] }] } },
  { files: [`${PLAYER}/heroes/director/{planner,route,schedule,schedule-context,schedule-steps,captions}.ts`], rules: { "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "navigator", "fetch", "performance", "setTimeout", "setInterval", "requestAnimationFrame"] } },
  // The mascot validator and the art subset it reads with (MASCOT-FORMAT.md §6) are pure and browser-safe: the Node
  // CLI (scripts/mascot-check.ts) reads the files, the /mascots playground hands in a pasted drawing. No Node, no DOM.
  { files: [`${PLAYER}/heroes/check/**`, `${PLAYER}/heroes/art/subset.ts`], rules: { "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "navigator", "fetch", "process", "Buffer"], "no-restricted-imports": ["error", { paths: PLAYER_PATHS, patterns: [...PLAYER_PATTERNS, { group: ["**/ui/**", "**/views/**", "**/i18n/**", "**/game/step.ts", "**/player.ts", "**/audience.ts", "**/channel.ts", "**/windows.ts"], message: "the heroes get plain data, never the player's screens, words or game (heroes PLAN §1.1)." }, { group: ["node:*", "fs", "path", "url", "os"], message: "the mascot validator is browser-safe: files are read by scripts/mascot-check.ts, not here." }, { group: ["../rig/**", "../director/**", "../scenes/**", "../styles/**", "../art/markup.ts", "../catalogue.ts"], message: "the mascot validator reads only the registry and the art subset (pure data, no DOM)." }] }] } },
  // The game is a pure state machine: no DOM, no clock, nothing drawn.
  { files: [`${PLAYER}/game/**`], rules: { "no-restricted-globals": ["error", ...STORAGE_GLOBALS, "document", "window", "navigator", "fetch", "performance", "setTimeout", "setInterval"], "no-restricted-imports": ["error", { paths: PLAYER_PATHS, patterns: [...PLAYER_PATTERNS, { group: ["**/render/**", "**/views/**", "**/ui/**", "**/i18n/**", "**/player.ts", "**/audience.ts", "**/channel.ts", "**/windows.ts"], message: "the game knows nothing of how it is drawn or sent (quiz-creator PLAN §2)." }] }] } },
  // The slide and its parts are shared with the creator: nothing of the game, the views or the windows.
  { files: [`${PLAYER}/render/**`], rules: { "no-restricted-imports": ["error", { paths: PLAYER_PATHS, patterns: [...PLAYER_PATTERNS, { group: ["**/game/**", "**/views/**", "**/ui/**", "**/i18n/**", "**/player.ts", "**/audience.ts", "**/channel.ts", "**/windows.ts", "**/media.ts"], message: "the slide stays free of the player's game, views and windows: the creator loads it up front." }] }] } },
  { files: ["app/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["**/packages/**", "**/service/**", "../../../*"], message: "app imports core by its package name; no deep relative chains (structure §1–2)." }] }] } },
  // The phone page's entry (online ARCHITECTURE §1): the phone package and its own stylesheet — never the shell or pwa.ts.
  { files: ["app/src/join/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-online/phone$|\\.\\./styles/join-page\\.css$|\\./)", message: "the /join page imports only '@simeonts/quizzard-quiz-online/phone' and its stylesheet: no shell, no service worker (online ARCHITECTURE §1, §7)." }] }] } },
  // Play online's room server (docs/online/ARCHITECTURE.md §1, §5): a Cloudflare Worker, typed by its own tsconfigs
  // (Workers runtime types from `wrangler types`, not the DOM; tsconfig.eslint.json leaves services/ out). Its code imports
  // only online-core and the runtime's `cloudflare:workers`; the tests also Vitest and `cloudflare:test`. Nothing is
  // written to the console but through src/log.ts, whose types allow event names and counts only.
  { files: ["services/rooms/**/*.ts"], languageOptions: { parserOptions: { project: ["./services/rooms/tsconfig.json", "./services/rooms/tsconfig.node.json"] } } },
  { files: ["services/rooms/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-online-core$|cloudflare:workers$|\\./)", message: "the room server imports only online-core, 'cloudflare:workers' and its own files (online ARCHITECTURE §1)." }] }] } },
  { files: ["services/rooms/test/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-online-core$|cloudflare:(workers|test)$|vitest$|\\.{1,2}/)", message: "the room server's tests import only online-core, the runtime's test modules, Vitest and their own files." }] }] } },
  // `{}` replaces the root's `allow: ["warn", "error"]` (a severity alone would keep it): no console call at all.
  { files: ["services/rooms/**"], ignores: ["services/rooms/src/log.ts"], rules: { "no-console": ["error", {}] } },
  { files: ["services/rooms/src/log.ts"], rules: { "no-console": "off" } },
  // The Workers runtime takes a Worker's handler only as its module's default export.
  { files: ["services/rooms/src/worker.ts"], rules: { "no-restricted-syntax": "off" } },
  // Agents' relay (docs/agents/SPEC.md §4): the second Worker, with the room server's rules. Its code imports only
  // agent-link, the tool catalogue (since 2026-12-23: closed.ts reads a closed app's new quiz with the app's own code),
  // the sign-in library, the MCP SDK's server, `cloudflare:workers` and its own files; the tests also
  // Vitest and `cloudflare:test`. Nothing is written to the console but through src/log.ts, whose types
  // allow event names and counts only (agents PLAN §0a fence 5).
  { files: ["services/agents/**/*.ts"], languageOptions: { parserOptions: { project: ["./services/agents/tsconfig.json", "./services/agents/tsconfig.node.json"] } } },
  { files: ["services/agents/src/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-agent-link$|@simeonts/quizzard-quiz-agent-tools$|@cloudflare/workers-oauth-provider$|@modelcontextprotocol/server$|cloudflare:workers$|\\./)", message: "the relay imports only agent-link, the tool catalogue (for a closed app's guide and new quiz, SPEC §4d), the sign-in library, the MCP SDK's server, 'cloudflare:workers' and its own files (agents SPEC §4)." }] }] } },
  { files: ["services/agents/test/**"], rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!@simeonts/quizzard-quiz-agent-link$|@simeonts/quizzard-quiz-agent-tools(/fake)?$|cloudflare:(workers|test)$|vitest$|\\.{1,2}/)", message: "the relay's tests import only agent-link, the tool catalogue (and its fake workspace, to compare the relay's answers with the app's own), the runtime's test modules, Vitest and their own files." }] }] } },
  { files: ["services/agents/**"], ignores: ["services/agents/src/log.ts"], rules: { "no-console": ["error", {}] } },
  { files: ["services/agents/src/log.ts"], rules: { "no-console": "off" } },
  { files: ["services/agents/src/worker.ts"], rules: { "no-restricted-syntax": "off" } },
  { files: ["**/*.js", "**/*.mjs"], ...tseslint.configs.disableTypeChecked },
  { files: ["**/*.js", "**/*.mjs"], rules: { "@typescript-eslint/explicit-module-boundary-types": "off", "@typescript-eslint/naming-convention": "off" } },
  { files: ["scripts/**"], rules: { "no-console": "off" } },
);
