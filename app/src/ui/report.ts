import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";
import { h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { confirmAction } from "./confirm.ts";
import { keepDraft, savedOnDeviceHint } from "./draft.ts";
import { t } from "../i18n/index.ts";
import { REPORT_QUEUE_KEY } from "./report-queue.ts";

/** How the app is running: installed, inside an iframe embed, or a normal tab. */
function displayMode(): "standalone" | "embed" | "browser" {
  if (matchMedia("(display-mode: standalone)").matches) return "standalone";
  return window.self === window.top ? "browser" : "embed";
}

const diagnostics = (): Record<string, string> => ({
  app: `${app.name} ${app.version}`,
  browser: navigator.userAgent,
  screen: `${String(screen.width)}×${String(screen.height)}`,
  display: displayMode(),
  language: navigator.language,
  time: new Date().toISOString(),
});

/**
 * Sends one report to the webhook, or queues it while offline (flushReportQueue sends it later).
 * `onDone` runs once the report is queued or delivered.
 */
function sendReport(webhook: string, payload: Record<string, unknown>, status: HTMLElement, onDone: () => void): void {
  if (!navigator.onLine) {
    prefs.set(REPORT_QUEUE_KEY, [...prefs.get<unknown[]>(REPORT_QUEUE_KEY, []), payload]);
    status.textContent = t("shell.report.offline");
    onDone();
    return;
  }
  status.textContent = t("shell.report.sending");
  void fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      onDone(); // delivered: a body we can't read must not invite a duplicate resend
      const body: unknown = await response.json().catch(() => null);
      const issue = typeof body === "object" && body !== null && "issue" in body ? Number(body.issue) : Number.NaN;
      status.textContent = Number.isFinite(issue) ? t("shell.report.sent", { issue }) : t("shell.report.sentNoNumber");
    })
    .catch(() => { status.textContent = t("shell.report.failed"); });
}

/** One technical detail the person may add: its name, its value and its checkbox. */
interface Detail {
  readonly key: string;
  readonly value: string;
  readonly box: HTMLInputElement;
}

/**
 * The technical details as a visible list of checkboxes. Opt-in (audit 2026-12-11 F-12): they go into a public issue,
 * so only the app version — nothing about the person's device — starts ticked.
 */
function detailBoxes(): { readonly details: readonly Detail[]; readonly fieldset: HTMLFieldSetElement } {
  const details = Object.entries(diagnostics()).map(([key, value]) => {
    const box = h("input", { type: "checkbox", name: `d-${key}` });
    box.checked = key === "app";
    return { key, value, box };
  });
  const fieldset = h("fieldset", { class: "diag" }, h("legend", {}, t("shell.error.details")),
    h("p", { class: "hint" }, t("shell.report.diagnostics")),
    ...details.map(({ key, value, box }) => h("label", { class: "check" }, box, `${key}: ${value}`)));
  return { details, fieldset };
}

/** The address of GitHub's new-issue page with the report filled in (feedback-reporting §3). */
function issueUrl(type: string, title: string, body: string): string {
  const template = type === "Idea" ? "feature_request" : "bug_report";
  return `${app.repo}/issues/new?template=${template}.yml&title=${encodeURIComponent(`[${type}] ${title}`)}&body=${encodeURIComponent(body.slice(0, 6000))}`;
}

/**
 * The lines above the fields: what sending does, said first (feedback-reporting §1). Without a webhook the report is a
 * public GitHub issue, so it says that anyone can read it, that it needs an account, and where to write without one.
 */
function intro(): HTMLElement[] {
  if (app.feedback.webhook) return [h("p", { class: "report-intro" }, t("shell.report.public"))];
  const address = app.contact.support ?? app.contact.email;
  // The address is a link inside the translated sentence, wherever the language puts it: split the sentence around a mark.
  const [before = "", after = ""] = t("app.report.email", { email: "\u0000" }).split("\u0000");
  return [
    h("p", { class: "report-intro" }, t("app.report.public"), " ", t("shell.report.githubOnly")),
    h("p", { class: "hint" }, before, h("a", { href: `mailto:${address}` }, address), after),
  ];
}

/** Report a problem (APP-STANDARD §7.1): send via the shared webhook, or open a pre-filled GitHub issue. */
export function openReport(): void {
  const type = h("select", { name: "type" }, ...(["Problem", "Idea", "Question"] as const).map((v) => h("option", { value: v }, t(`shell.report.type${v}`))));
  const title = h("input", { name: "title", required: "", maxlength: "120", autocomplete: "off" });
  const text = h("textarea", { name: "text", required: "", rows: "5", maxlength: "4000" });
  const email = h("input", { name: "email", type: "email", autocomplete: "email", placeholder: "you@example.com…" });
  const honeypot = h("input", { name: "website", tabindex: "-1", autocomplete: "off" });
  const trap = h("div", { class: "honeypot", "aria-hidden": "true" }, honeypot); // bots fill it, people never see it
  const draft = keepDraft("report", [type, title, text, email]); // survives reload / accidental close
  const { details, fieldset } = detailBoxes();
  const status = h("p", { class: "status", "aria-live": "polite" });
  const chosen = (): Record<string, string> => Object.fromEntries(details.filter((d) => d.box.checked).map((d) => [d.key, d.value]));
  const body = (): string => [text.value, ...(Object.keys(chosen()).length > 0 ? ["", "---", ...Object.entries(chosen()).map(([k, v]) => `${k}: ${v}`)] : [])].join("\n");
  // Without a webhook this is the one action, so it looks like one (feedback-reporting §1: the main path is primary).
  const github = h("a", { class: app.feedback.webhook ? "button" : "button button--primary", target: "_blank", rel: "noopener", href: issueUrl(type.value, "", "") });
  github.textContent = t("shell.report.github");
  const send = h("button", { class: "button button--primary", type: "submit" }, t("shell.report.send"));
  const form = h("form", { class: "form" },
    ...intro(),
    savedOnDeviceHint([type, title, text, email]), // before the fields it describes
    h("label", {}, t("shell.report.type"), type), h("label", {}, t("shell.report.shortTitle"), title), h("label", {}, t("shell.report.text"), text),
    ...(app.feedback.webhook ? [h("label", {}, t("shell.report.email"), email)] : []), trap, // email only when it can really be sent
    fieldset,
    h("div", { class: "button-stack" }, ...(app.feedback.webhook ? [send] : []), github), status); // equal-width group
  // The link is a real address at every moment (a copied or long-pressed link opens the same report), not one made on click.
  const updateLink = (): void => { github.href = issueUrl(type.value, title.value, body()); };
  form.addEventListener("input", updateLink);
  form.addEventListener("change", updateLink);
  updateLink(); // the restored draft
  let sent = false; // queued or delivered → closing needs no confirmation
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const webhook = app.feedback.webhook;
    if (!webhook) return;
    const payload = { app: app.id, repo: app.repo, version: app.version, type: type.value.toLowerCase(), title: title.value, description: text.value, email: email.value, diagnostics: chosen(), website: honeypot.value };
    sendReport(webhook, payload, status, () => { sent = true; draft.clear(); });
  });
  // Typed text is never lost silently: closing with unsent input asks first (ui-patterns §4).
  openDialog("report", t("shell.report.title"), [form], {
    beforeClose: async () => {
      if (sent || draft.isEmpty()) return true;
      const discard = await confirmAction({
        title: t("shell.report.discardTitle"), message: t("shell.report.discardMessage"),
        confirm: t("shell.report.discardConfirm"), cancel: t("shell.report.keepEditing"),
      });
      if (discard) draft.clear();
      return discard;
    },
  });
}
