// The online host's chunk (online ARCHITECTURE §2 "Cost"; `assets/miniapp-quiz-online-host-*.js`, never precached until
// ON-10): `@simeonts/quizzard-quiz-online/host` with the words of the right answers in the game's language, its
// stylesheet, and the page's parts of the lobby — the QR code (the core's `qr` entry, so nothing else carries it) and
// the marks the player's icons have not. Only host-slot.ts and audience.ts import it, with `import()`. It takes the
// creator's own helpers (format.ts, the quiz words) here, inside the chunk: so the chunk reaches the quiz core through
// its main entry, as the creator's first open does, and the bundler keeps the creator's first-open chunks whole
// instead of cutting out the part the online host shares.
import "../styles/online-host.css";
import { QR_QUIET_ZONE, encodeQr, qrPathData } from "@simeonts/quizzard-core/qr";
import { type HostMark, type HostUi, type OnlineExtension, type QrCode, audienceExtension, onlineExtension } from "@simeonts/quizzard-quiz-online/host";
import { type PlayerExtension, soloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import { Copy, KeyRound, Lock, Smartphone, Undo2, Wifi, createElement } from "lucide";
import { updateHold } from "../dom/update-hold.ts";
import { slideLabels } from "../format.ts";
import { quizWords } from "../i18n/translate.ts";
import { type HostSource, langOf } from "./host-source.ts";

/** A text as the lobby's QR code: the dark modules on the symbol and its quiet zone; `null` when it is too long. */
function qrCode(text: string): QrCode | null {
  const result = encodeQr(text);
  return result.ok ? { side: result.value.size + 2 * QR_QUIET_ZONE, path: qrPathData(result.value) } : null;
}

/** The marks of the screens on paper the player's icons have not (lucide, as the rest of the creator's). */
const MARKS = { phone: Smartphone, lock: Lock, undo: Undo2, online: Wifi, pin: KeyRound, copy: Copy } as const;

/** Draws a mark, decorative: the words beside it say what it means. */
function mark(name: HostMark): SVGElement {
  return createElement(MARKS[name], { width: 24, height: 24, "stroke-width": 1.75, "aria-hidden": "true" });
}

/** Whether teams may answer a round's earlier questions (app.config `online.earlierAnswers`), set by the build; off under Vitest. */
const EARLIER: "round" | "off" = typeof __QUIZZARD_EARLIER__ === "string" ? __QUIZZARD_EARLIER__ : "off";

/** The page's parts of the online views, in the host's window and in the audience's. */
const PAGE_UI: Omit<HostUi, "act" | "share"> = { qr: qrCode, mark };

/**
 * Builds the extension of "Play online" for the quiz: the game in its language, the room server, the site's address
 * the phones join at, the words of the right answers, the update hold and the page's parts of the lobby.
 * @param options - the creator, the quiz and the creator's exit
 * @param rooms - the room server's origin
 */
export async function loadHost(options: HostSource, rooms: string): Promise<OnlineExtension> {
  const { app, quiz } = options;
  const words = await quizWords(quiz.language, app.context.language.get());
  const lang = langOf(quiz);
  return onlineExtension({
    quiz: soloQuiz(quiz, lang),
    rooms,
    site: new URL(import.meta.env.BASE_URL, location.origin).href.replace(/\/$/, ""),
    lang,
    labels: slideLabels(words.words, words.lang),
    earlierAnswers: EARLIER,
    holdUpdates: updateHold(app.context),
    exit: options.exit,
    // The room's invitation, as "Share result" (run.ts): the shell's share, no title — the text names the quiz and holds its link.
    share: (text) => { void app.context.shell.share({ text, title: "" }); },
    ...PAGE_UI,
  });
}

/**
 * The audience's window of an online game: the same lobby and row of who has answered as the host's stage, without
 * the host's controls.
 */
export function audienceViews(): Pick<PlayerExtension, "views"> {
  return audienceExtension(PAGE_UI);
}
