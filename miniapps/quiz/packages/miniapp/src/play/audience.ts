// The audience's window inside the app (presenter mode of "Play"): the tool opened at
// `#/quiz?audience=1` by the host's window shows the stage alone and takes the quiz and every move
// from that window (the player's channel) — it reads no quiz from storage and saves nothing. Only
// the quiz's media files are read here, from this browser's own storage (the two windows share it),
// once the host has said which quiz is on: sending hundreds of megabytes between windows would be
// slow, and the files are already on this device. With "Play online" on, the stage also shows the
// lobby and who has answered (online ARCHITECTURE §2 `views`): the online host's chunk comes first.
import "../styles/play.css";
import { createAudience, openerTransport } from "@simeonts/quizzard-quiz-player";
import type { PlayerExtension } from "@simeonts/quizzard-quiz-player/kit";
import type { MiniAppContext, Unmount } from "../contract.ts";
import { h } from "../dom/h.ts";
import { createMediaUrls } from "../media/urls.ts";
import { readOnlineSwitch } from "../storage/online-switch.ts";
import { createQuizStore } from "../storage/store.ts";

/** The room server's origin, set by the build; none under Vitest (rooms-origin.d.ts). */
const ROOMS: string | null = typeof __QUIZZARD_ROOMS__ === "string" ? __QUIZZARD_ROOMS__ : null;

/**
 * The online views for the audience's stage while "Play online" is on on this device (the host's window shares the
 * switch); nothing when it is off, or when the chunk cannot be fetched — the stage is then the player's own.
 */
function onlineViews(context: MiniAppContext): Promise<PlayerExtension | undefined> {
  if (ROOMS === null || !readOnlineSwitch(context.storage.prefs)) return Promise.resolve(undefined);
  return import("./online-host.ts").then((module) => module.audienceViews(), () => undefined);
}

/**
 * Mounts the audience's stage.
 * @param element - the mount element of the tool
 * @param context - the host's services
 * @returns the unmount, or `null` when this window was not opened by a playing quiz
 */
export function mountAudience(element: HTMLElement, context: MiniAppContext): Unmount | null {
  const transport = openerTransport();
  if (transport === null) return null;
  const root = h("div");
  // `data-immersive`, as Play's screen: it covers the host's header, so the shell hides what lies under it (outlet.css)
  // and its menu swipe stays off (ui/menu-swipe.ts).
  element.replaceChildren(h("section", { class: "quiz-play", "data-screen": "audience", "data-immersive": "" }, h("div", { class: "quiz-play-root" }, root)));
  context.shell.setBusy(true);
  const store = createQuizStore();
  const media = createMediaUrls();
  let audience: ReturnType<typeof createAudience> | null = null;
  let isGone = false;
  // The audience says hello until the host answers, so a stage that starts a moment later misses nothing.
  void onlineViews(context).then((extension) => {
    if (isGone) return;
    audience = createAudience({
      root, transport, lang: context.language.get(),
      heroes: () => import("./heroes.ts").then((module) => module.heroes),
      prepare: async (file) => {
        media.hold(file.quiz.id, await store.media(file.quiz.id));
        return media.url;
      },
      ...(extension === undefined ? {} : { extension }),
    });
  });
  return () => {
    isGone = true;
    audience?.destroy();
    media.release();
    store.close();
    context.shell.setBusy(false);
    element.replaceChildren();
  };
}
