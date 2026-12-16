// P1 / P1b (SPEC O2): the PIN from the big screen — six digits in two groups, the numeric keyboard, a pasted PIN taken
// as it is ("482 913", "482-913"); "Join" asks the room, and a room that does not exist says so under the field.
import { digitsOf, groupPin } from "../address.ts";
import { h, icon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { PinError, Screen } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import { type ViewParts, actionButton, title } from "./frame.ts";

const FORM_ID = "join-pin";
const INPUT_ID = "join-pin-input";
const ERROR_ID = "join-pin-error";

const ERROR_TEXT: Readonly<Record<PinError, PhoneTextKey>> = { short: "pin.short", wrong: "pin.wrong", offline: "pin.offline" };

/**
 * Builds the PIN screen.
 * @param context - the page's words, draft and actions
 * @param screen - the PIN screen
 */
export function pinView(context: ViewContext, screen: Extract<Screen, { kind: "pin" }>): ViewParts {
  const { say, draft, actions } = context;
  const input = h("input", {
    class: "join-input join-input--pin", id: INPUT_ID, name: "pin", inputmode: "numeric", autocomplete: "off", enterkeyhint: "go",
    // No `maxlength`: it would cut a paste ("PIN: 482 913") before its digits are picked out; `digitsOf` keeps six.
    placeholder: "000 000", "aria-describedby": ERROR_ID,
  });
  input.value = groupPin(draft.pin);
  const error = h("p", { class: "join-error", id: ERROR_ID, role: "alert" });
  input.addEventListener("input", () => {
    draft.pin = digitsOf(input.value);
    input.value = groupPin(draft.pin);
    actions.typedPin();
  });
  const form = h("form", { class: "join-field", id: FORM_ID, novalidate: "" }, h("label", { class: "join-label", for: INPUT_ID }, say("pin.label")), input, error);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    actions.enterPin();
  });
  const enter = actionButton(say("pin.enter"), { primary: true, form: FORM_ID });
  const update = (next: Screen): void => {
    if (next.kind !== "pin") return;
    const text = next.error === null ? "" : say(ERROR_TEXT[next.error]);
    error.replaceChildren(...(text === "" ? [] : [icon("alert"), text]));
    input.setAttribute("aria-invalid", String(next.error === "short" || next.error === "wrong"));
    enter.textContent = next.busy ? say("link.connecting") : say("pin.enter");
    enter.setAttribute("aria-busy", String(next.busy));
  };
  update(screen);
  const intro = h("div", { class: "join-intro" }, h("p", { class: "join-kicker" }, say("pin.kicker")), title(say("pin.title")), h("p", { class: "join-text" }, say("pin.text")));
  return { top: { kind: "brand" }, centre: false, body: [intro, form, h("p", { class: "join-text" }, say("pin.qr"))], actions: [enter], update };
}
