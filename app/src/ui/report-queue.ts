// Reports written offline (ui/report.ts queues them) are sent on the next start and when the connection is back.
// Apart from the Report sheet, which loads on first use: the queue is flushed on every start.
import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";

/** The pref the Report sheet queues offline reports under. */
export const REPORT_QUEUE_KEY = "report-queue";

/** Sends queued offline reports on start / when back online. */
export function flushReportQueue(): void {
  const webhook = app.feedback.webhook;
  const queue = prefs.get<unknown[]>(REPORT_QUEUE_KEY, []);
  if (!webhook || !queue.length || !navigator.onLine) return;
  prefs.remove(REPORT_QUEUE_KEY);
  for (const item of queue) void fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
}
