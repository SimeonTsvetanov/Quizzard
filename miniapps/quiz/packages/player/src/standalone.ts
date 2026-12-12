// The script of the exported page (the template built by build.ts): reads the quiz the creator put
// into the page and starts the player — the host's, or, in the window the host opened for the room
// (`#audience`), the audience's stage. The game is saved in this browser under the quiz's id; a page
// opened from a file may have no storage, and then the game simply is not saved.
import { QUIZZARD_URL } from "./ui/brand.ts";
import "./styles/standalone.css";
import "./render/slide.css";
import "./styles/index.css";
import { EXPORT_QUIZ_ID, readEmbeddedQuiz } from "@simeonts/quizzard-quiz-core/play";
import { createAudience } from "./audience.ts";
import { warnNoHeroes } from "./hero-cast.ts";
import { HEROES_GLOBAL, type HeroesApi } from "./hero-types.ts";
import { createTranslator, playerLang } from "./i18n/translate.ts";
import { embeddedMedia } from "./media.ts";
import { createPlayer } from "./play.ts";
import type { GameStorage } from "./player.ts";
import { pageShare } from "./page-share.ts";
import { h } from "./render/h.ts";
import { findAudienceWindow, openAudienceWindow, openerTransport } from "./windows.ts";

/** The `#…` of the page in the audience window. */
const AUDIENCE_HASH = "#audience";

/** The functions of the heroes' API, every one: a function added to HeroesApi fails to compile until it is named here. */
const HEROES_API_PARTS = Object.keys({ figure: true, teams: true, scene: true } satisfies Record<keyof HeroesApi, true>);

/** The game of one quiz (`quizzard-play:<id>`), or the host's last choice of the heroes' switch, in this browser's localStorage. */
function browserStorage(key: string): GameStorage {
  return {
    load: () => {
      const text = localStorage.getItem(key);
      return text === null ? null : (JSON.parse(text) as unknown);
    },
    save: (value) => { localStorage.setItem(key, JSON.stringify(value)); },
  };
}

/**
 * The heroes of the page: the API the heroes bundle (the script before this one, build.ts) left in its
 * global. Missing or not a whole API (a page edited by hand) = a game without heroes, logged once, never a
 * broken page.
 */
function bundledHeroes(): HeroesApi | undefined {
  const bundle: unknown = Reflect.get(globalThis, HEROES_GLOBAL);
  const api: unknown = typeof bundle === "object" && bundle !== null ? Reflect.get(bundle, "heroes") : undefined;
  if (isHeroesApi(api)) return api;
  warnNoHeroes(bundle);
  return undefined;
}

/** Whether a value has every function of the heroes' API: a view calls each of them. */
function isHeroesApi(value: unknown): value is HeroesApi {
  return typeof value === "object" && value !== null && HEROES_API_PARTS.every((part) => typeof Reflect.get(value, part) === "function");
}

function start(): void {
  const root = h("div", { id: "qp-root" });
  document.body.prepend(root);
  const block = document.getElementById(EXPORT_QUIZ_ID);
  const file = readEmbeddedQuiz(block?.textContent ?? "");
  const lang = playerLang(file?.quiz.language ?? document.documentElement.lang);
  const t = createTranslator(lang);
  document.documentElement.lang = lang;
  if (file === null) {
    root.className = "qp-player";
    root.append(h("div", { class: "qp-notice", role: "alert" }, h("h1", {}, t("error.title")), h("p", {}, t("error.text"))));
    return;
  }
  if (file.quiz.name.trim() !== "") document.title = file.quiz.name;
  const mediaUrl = embeddedMedia(document);
  const transport = location.hash === AUDIENCE_HASH ? openerTransport() : null;
  const heroes = bundledHeroes();
  const withHeroes = heroes === undefined ? {} : { heroes };
  if (transport !== null) {
    // The audience's window takes the quiz from the host's (without the host's notes): its own copy,
    // answers and notes included, is taken out of the page.
    block?.remove();
    createAudience({ root, transport, lang, mediaUrl, homeUrl: QUIZZARD_URL, quiz: file.quiz.id, ...withHeroes });
    return;
  }
  const line = h("p", { class: "qp-toast", role: "status" });
  line.hidden = true;
  const notify = (message: string): void => {
    line.textContent = message;
    line.hidden = false;
    window.setTimeout(() => { line.hidden = true; }, 6000);
  };
  const share = pageShare(root, notify);
  createPlayer({
    root,
    file,
    storage: browserStorage(`quizzard-play:${file.quiz.id}`),
    // Every exported quiz in this browser shares it (H-15); the key has no ":", so no quiz id makes it.
    heroesChoice: browserStorage("quizzard-play-heroes"),
    mediaUrl,
    homeUrl: QUIZZARD_URL,
    ...withHeroes,
    openAudience: () => openAudienceWindow(`${location.href.split("#")[0] ?? ""}${AUDIENCE_HASH}`),
    findAudience: findAudienceWindow,
    notify,
    ...(share === undefined ? {} : { share }),
  });
  root.append(line);
}

start();
