// "Play" (lazy: loaded when the Play screen opens, so the player and its stylesheet stay out of the
// creator's first chunk): starts the player — the same code as in an exported page — on the open
// quiz. The game is kept per quiz in the mini-app's storage area; the audience window is this app
// again, opened at `#/quiz?audience=1` (audience.ts). The quiz's media files are the ones the
// creator already holds as addresses (media/urls.ts) — nothing is copied for a game. The heroes are a
// chunk of their own (heroes.ts), loaded by the player once a game has them on.
import "../styles/play.css";
import { type MediaEntry, type Quiz, toFile, usedMedia } from "@simeonts/quizzard-quiz-core";
import { withoutWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { type Player, createPlayer, findAudienceWindow, openAudienceWindow } from "@simeonts/quizzard-quiz-player";
import { AUDIENCE_PARAM } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { gameStorage, heroesChoice } from "../storage/game.ts";
import { onlineOffer } from "./online-offer.ts";

/**
 * Starts the player.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param media - the descriptions of its files
 * @param root - an empty element that fills the screen
 * @param exit - leaves the Play screen
 * @param from - the round or question the game starts at ("Play from here")
 * @returns how to stop the player (it saves the game first), and what Back does in the game (the player's `back`)
 */
export function startPlay(app: App, quiz: Quiz, media: readonly MediaEntry[], root: HTMLElement, exit: () => void, from?: string): { readonly stop: () => void; readonly back: () => Promise<boolean> } {
  const { shell, storage } = app.context;
  shell.setBusy(true); // no update offer in the middle of a game
  // What the author still has to add (its words were written for them) goes neither to the stage nor into a room.
  const played = withoutWanted(quiz);
  const games = gameStorage(storage.prefs, quiz.id);
  // "Play online" (online ARCHITECTURE §2): nothing at all while its switch is off on this device.
  const offer = onlineOffer({ app, quiz: played, saved: () => games.load(), exit });
  let player: Player | null = null;
  let isStopped = false;
  const start = (): void => {
    if (isStopped) return;
    player = createPlayer({
      root,
      file: toFile(played, usedMedia(played, media)),
      storage: games,
      heroesChoice: heroesChoice(storage.prefs),
      mediaUrl: app.media.url,
      openAudience: () => openAudienceWindow(`${location.href.split("#")[0] ?? ""}#/quiz?${AUDIENCE_PARAM}=1`),
      // The audience window left open over a reload of this page is taken over again (player C-02).
      findAudience: findAudienceWindow,
      onExit: exit,
      // A sample's game starts afresh with each Play (screens/samples.ts): ✕ says so before it leaves (player D-10).
      losesGameOnExit: app.route.screen === "sample",
      ...(from === undefined ? {} : { startAt: from }),
      notify: (message) => { shell.toast(message, { tone: "error" }); },
      // "Share result" on the final screen (E-05): the shell's share — the device's sheet, or WhatsApp and Copy — says itself what
      // became of it. No title: the text names the quiz and a chat app would print a title above it (Moni 2026-12-14).
      share: (text) => { void shell.share({ text, title: "" }); },
      // Their own chunk (heroes.ts), loaded only when a game has the heroes on.
      heroes: () => import("./heroes.ts").then((module) => module.heroes),
      ...(offer === undefined ? {} : { extension: offer.extension }),
    });
  };
  // A saved game played online waits for its online part, so the player reads it whole (the room is taken back).
  if (offer === undefined) start();
  else void offer.ready.then(start);
  return {
    stop: () => {
      isStopped = true;
      player?.destroy();
      shell.setBusy(false);
    },
    // In an online game's lobby Back asks to close the room (online H2c). Before an online game's player has started
    // there is nothing to ask: Back leaves.
    back: () => offer?.back() ?? player?.back() ?? Promise.resolve(true),
  };
}
