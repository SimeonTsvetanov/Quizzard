// P2 (SPEC O2, B7): the team's name — counted as the room counts it (online-core `cleanName`: 40 characters as people
// see them) — and its hero; "Join the game". The same form changes name and hero in the lobby ("Save", "Cancel"). A
// room that has started takes a late team (B7: 0 points for the rounds played), and the form says so.
import { NAME_MAX, cleanName, cutText } from "@simeonts/quizzard-quiz-online-core";
import { groupPin } from "../address.ts";
import { h, icon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { Screen, TeamError } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import { type ViewParts, actionButton, title } from "./frame.ts";
import { heroPicker, heroToPick, takenByOthers } from "./heroes.ts";

const FORM_ID = "join-team";
const INPUT_ID = "join-team-name";
const FOOT_ID = "join-team-foot";

const ERROR_TEXT: Readonly<Record<TeamError, PhoneTextKey>> = { name: "team.nameMissing", taken: "team.heroTaken", full: "team.full", offline: "pin.offline" };

/**
 * Counts a typed name's characters as the room keeps it: trimmed, whole characters as people see them.
 * @param typed - what the field holds
 */
export function nameLength(typed: string): number {
  const name = cleanName(typed);
  return name === null ? 0 : [...new Intl.Segmenter().segment(name)].length;
}

/** The name field with its hint and counter. */
function nameField(context: ViewContext): HTMLElement {
  const { say, draft } = context;
  const input = h("input", { class: "join-input", id: INPUT_ID, name: "team", autocomplete: "off", enterkeyhint: "done", "aria-describedby": FOOT_ID });
  input.value = draft.name;
  const count = h("span", {}, say("team.count", { count: nameLength(draft.name), max: NAME_MAX }));
  input.addEventListener("input", () => {
    // Never more than the room keeps: a longer paste is cut where the room would cut it.
    const typed = input.value.trimStart();
    const kept = cutText(typed, NAME_MAX);
    if (kept !== typed) input.value = kept;
    draft.name = input.value;
    count.textContent = say("team.count", { count: nameLength(draft.name), max: NAME_MAX });
  });
  const foot = h("div", { class: "join-field-foot", id: FOOT_ID }, h("span", {}, say("team.hint")), count);
  return h("div", { class: "join-field" }, h("label", { class: "join-label", for: INPUT_ID }, say("team.name")), input, foot);
}

/**
 * What the quizmaster reads who tapped the room's own link on the device that runs the game: it is saved, and the way
 * back to it. Nothing on a team's phone. It can still join as a team (a try-out before the evening).
 */
function hostNote({ say, hosting }: ViewContext): readonly HTMLElement[] {
  const host = hosting();
  if (host === null) return [];
  const { back } = host;
  const note = h("p", { class: "join-note" }, icon("info"), say("host.note"));
  return [h("div", { class: "join-host" }, note, ...(back === null ? [] : [actionButton(say("host.back"), { onClick: back })]))];
}

/**
 * Builds the team screen: joining, or changing name and hero in the lobby.
 * @param context - the page's words, state, draft and actions
 * @param screen - the team screen
 */
export function teamView(context: ViewContext, screen: Extract<Screen, { kind: "team" }>): ViewParts {
  const { say, page, draft, actions } = context;
  const own = screen.edit ? (page().model.picture?.hero ?? null) : null;
  const takenNow = (): readonly string[] => takenByOthers(page().model.lobby?.taken ?? [], own);
  const picker = heroPicker(say, (hero) => {
    draft.hero = hero;
    picker.update(takenNow(), heroToPick(draft.hero, takenNow()));
  });
  const error = h("p", { class: "join-error", role: "alert" });
  const late = h("p", { class: "join-note" }, icon("info"), say("team.late"));
  const form = h("form", { class: "join-form", id: FORM_ID, novalidate: "" }, nameField(context), picker.element, error, late);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (screen.edit) actions.save();
    else actions.join();
  });
  // Where a team gives its name it reads what happens to it; the notice opens beside the page, so the room is not left.
  const privacy = h("p", { class: "join-legal" }, say("team.privacy"), " ", h("a", { href: `${context.home}privacy/`, target: "_blank", rel: "noopener" }, say("team.privacyLink")));
  const primary = actionButton(say(screen.edit ? "team.save" : "team.join"), { primary: true, form: FORM_ID });
  const update = (next: Screen): void => {
    if (next.kind !== "team") return;
    draft.hero = heroToPick(draft.hero, takenNow());
    picker.update(takenNow(), draft.hero);
    error.replaceChildren(...(next.error === null ? [] : [icon("alert"), say(ERROR_TEXT[next.error])]));
    late.hidden = !next.late;
    primary.setAttribute("aria-busy", String(next.busy));
    primary.textContent = next.busy ? say("link.connecting") : say(screen.edit ? "team.save" : "team.join");
  };
  update(screen);
  const kicker = h("p", { class: "join-kicker" }, say("team.kicker", { pin: groupPin(page().room ?? "") }));
  const intro = h("div", { class: "join-intro" }, kicker, title(say("team.title")));
  const cancel = screen.edit ? [actionButton(say("team.cancel"), { onClick: actions.cancel })] : [];
  const { picture } = page().model;
  const top: ViewParts["top"] = screen.edit && picture !== null ? { kind: "team", name: picture.name, hero: picture.hero } : { kind: "brand" };
  return { top, centre: false, body: [...(screen.edit ? [] : hostNote(context)), intro, form, ...(screen.edit ? [] : [privacy])], actions: [primary, ...cancel], update };
}
