// The fill probe (agents media PLAN MD-05): filling a slot (wanted/fill.ts) in a real browser before the app has a screen
// for it (the sheet, MD-06) — in the e2e build only (app/test/probe/filling.html; never in app/dist). It opens a stored
// quiz of the creator's own library, gives every file it waits for a picker, and stores what the picks make of it; the
// app then opens that quiz as any other (tests/e2e/quiz-wanted-fill.spec.ts). A place that names a free clip also gets a
// button that tries it alone (wanted/free.ts, PLAN MD-07; tests/e2e/quiz-free-clip.spec.ts): in the app the queue does.
import { type Quiz, defaultEnv } from "@simeonts/quizzard-quiz-core";
import { type WantedSlot, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../../app/state.ts";
import type { MiniAppContext } from "../../contract.ts";
import { h } from "../../dom/h.ts";
import { createTranslator } from "../../i18n/translate.ts";
import { createMediaUrls } from "../../media/urls.ts";
import { type StoredQuiz, createQuizStore } from "../../storage/store.ts";
import { fillSlot, offerFillUndo } from "../fill.ts";
import { fillFree } from "../free.ts";

/** A shell whose toast is a line on the page with its action's button. */
function shellIn(root: HTMLElement): Pick<MiniAppContext["shell"], "toast"> {
  return {
    toast(message, options) {
      const line = h("p", { "data-toast": "" }, message);
      const action = options?.action;
      if (action) {
        const button = h("button", { type: "button" }, action.label);
        button.addEventListener("click", () => { action.run(); });
        line.append(button);
      }
      root.querySelector("[data-toast]")?.remove();
      root.append(line);
    },
  };
}

/** The part of a mounted creator that filling needs, on the real library; `saved` settles once every change is stored. */
async function probeApp(root: HTMLElement, quizId: string): Promise<{ readonly app: App; readonly saved: () => Promise<void> }> {
  const store = createQuizStore();
  const loaded = await store.get(quizId);
  if (!loaded.ok) throw new Error(`fill probe: no quiz "${quizId}" (${loaded.reason})`);
  let saving: Promise<void> = Promise.resolve();
  const current: StoredQuiz = { quiz: loaded.quiz, media: loaded.media };
  const media = createMediaUrls();
  media.hold(quizId, await store.media(quizId));
  // because filling reads only these members; a whole App would need the shell, a history and the screens
  const app = {
    signal: new AbortController().signal, store, env: defaultEnv, media, lang: "en", t: createTranslator("en"), current,
    route: { screen: "quiz", quiz: quizId }, shown: () => Promise.resolve(),
    view: { hasAskedToKeep: true }, context: { shell: shellIn(root) },
    change(quiz: Quiz, entries = app.current?.media ?? []) {
      const next: StoredQuiz = { quiz, media: entries };
      app.current = next;
      saving = saving.then(() => store.restore(next));
      return true;
    },
  } as unknown as App;
  return { app, saved: () => saving };
}

/** Tries the free clip of a place; its row tells what became of it, as after a pick. */
function freeButton({ questionId, place }: WantedSlot, row: HTMLElement, app: App, saved: () => Promise<void>): HTMLElement {
  const button = h("button", { type: "button" }, "Try the free clip");
  button.addEventListener("click", () => {
    row.removeAttribute("data-outcome");
    void fillFree({ app, questionId, place }).then(async (result) => {
      await saved();
      row.dataset["outcome"] = result.ok ? (result.note ?? "as-asked") : result.reason;
    });
  });
  return button;
}

/** One place: its picker and what became of the last pick, as `data-*` for the test to read. */
function slotRow(slot: WantedSlot, app: App, saved: () => Promise<void>): HTMLElement {
  const input = h("input", { type: "file", "aria-label": slot.wanted.what });
  const row = h("section", { "data-fill-slot": slot.questionId }, input);
  const text = h("p", {});
  row.append(text);
  input.addEventListener("change", () => {
    const [file] = input.files ?? [];
    if (!file) return;
    row.removeAttribute("data-outcome");
    void fillSlot({ app, questionId: slot.questionId, place: slot.place, file }).then(async (result) => {
      if (result.ok) offerFillUndo(app, result);
      await saved();
      text.textContent = result.text ?? "";
      row.dataset["outcome"] = result.ok ? (result.note ?? "as-asked") : result.reason;
    });
  });
  if (slot.wanted.free) row.append(freeButton(slot, row, app, saved));
  return row;
}

/**
 * Shows the files a stored quiz waits for (`?quiz=<id>`), each with a picker that fills its place.
 * @param root - the page's main element
 */
export async function mountFillProbe(root: HTMLElement): Promise<void> {
  const quizId = new URLSearchParams(location.search).get("quiz") ?? "";
  const { app, saved } = await probeApp(root, quizId);
  if (app.current) root.replaceChildren(...wantedFiles(app.current.quiz).map((slot) => slotRow(slot, app, saved)));
}
