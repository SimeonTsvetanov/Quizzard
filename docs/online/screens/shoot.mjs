// Takes the pictures of "Play online" before any of it is built (docs/online/PLAN.md ON-B1): every mock-up page of
// src/ in light and dark, at 2x, on the devices its screen is drawn for. Fails on a console error, a request that
// fails, or a page wider than its screen. Usage (from the repo root, after `pnpm generate` for the fonts):
//   node docs/online/screens/shoot.mjs [out-folder]   pictures as <id>-<device>-<theme>.png (never into the repo)
//   node docs/online/screens/shoot.mjs --serve        keeps the server up to look at the pages in a browser
//   … --only=H2b,P4f                                  only these screens
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, serve } from "./build.mjs";

/** Where the pictures go unless a folder is given. */
const DEFAULT_OUT = "/tmp/claude-0/s/320016120364/scratchpad/online-screens/";

/** The screens' sizes: the host's laptop and phone, the team's phone and the smallest phone the page must read on. */
const DEVICES = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
  phone360: { width: 360, height: 740 },
  phone320: { width: 320, height: 568 },
};

const HOST = ["desktop"];
const HOST_PHONE = ["desktop", "phone"];
const TEAM = ["phone360"];
const TEAM_SMALL = ["phone360", "phone320"];

/** Every screen (README.md says what each shows) and the devices it is drawn for; the page is src/<id>.html. */
const SCREENS = [
  ["H1", HOST_PHONE], ["H1b", HOST_PHONE], ["H1c", HOST],
  ["H2a", HOST_PHONE], ["H2b", HOST_PHONE], ["H2c", HOST_PHONE],
  ["H3", HOST], ["H3b", HOST],
  ["H4a", HOST], ["H4b", HOST],
  ["H5a", HOST_PHONE], ["H5b", HOST_PHONE], ["H5c", HOST_PHONE],
  ["H6", HOST],
  ["P1", TEAM_SMALL], ["P1b", TEAM], ["P2", TEAM], ["P3", TEAM],
  ["P4a", TEAM], ["P4b", TEAM], ["P4c", TEAM_SMALL], ["P4c-kb", TEAM], ["P4d", TEAM], ["P4e", TEAM], ["P4f", TEAM_SMALL], ["P4f-kb", TEAM],
  ["P5", TEAM], ["P5b", TEAM], ["P6a", TEAM], ["P6b", TEAM], ["P6c", TEAM],
  ["P7", TEAM], ["P8a", TEAM], ["P8b", TEAM],
  ["P9a", TEAM], ["P9b", TEAM], ["P9c", TEAM], ["P9d", TEAM],
];

/** Opens one page and returns what went wrong on it (console errors, failed requests). */
async function open(context, url) {
  const page = await context.newPage();
  const problems = [];
  page.on("console", (message) => { if (message.type() === "error") problems.push(`console: ${message.text()}`); });
  page.on("pageerror", (error) => { problems.push(`page error: ${error.message}`); });
  page.on("requestfailed", (request) => { problems.push(`request failed: ${request.url()}`); });
  page.on("response", (response) => { if (response.status() >= 400) problems.push(`HTTP ${String(response.status())}: ${response.url()}`); });
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(async () => { await document.fonts.ready; });
  // The mock's own script fits the stage and opens dialogs after load; one frame later everything is placed.
  await page.waitForFunction(() => document.documentElement.hasAttribute("data-mock-ready"));
  return { page, problems };
}

/** Whether anything makes the page scroll sideways (WCAG 1.4.10 at 320 px). */
async function overflow(page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll("body *")].find((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.right > width + 1 && getComputedStyle(element).position !== "fixed" && !element.closest("[data-mock-clip]");
    });
    if (document.documentElement.scrollWidth > width) return `the page is ${String(document.documentElement.scrollWidth)} px wide`;
    return wide ? `<${wide.tagName.toLowerCase()} class="${wide.className}"> ends past the screen's edge` : "";
  });
}

/** Shoots one screen on one device in one theme; returns its problems. */
async function shoot(browser, base, out, [id, device, theme]) {
  const context = await browser.newContext({ viewport: DEVICES[device], deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce", locale: "bg-BG" });
  try {
    const { page, problems } = await open(context, `${base}${id}.html`);
    const wide = await overflow(page);
    if (wide !== "") problems.push(`horizontal overflow: ${wide}`);
    await page.screenshot({ path: join(out, `${id}-${device}-${theme}.png`) });
    return problems.map((problem) => `${id} ${device} ${theme}: ${problem}`);
  } finally {
    await context.close();
  }
}

/** Every (screen, device, theme) to shoot. */
function shots() {
  const only = process.argv.find((argument) => argument.startsWith("--only="))?.slice("--only=".length).split(",");
  return SCREENS.filter(([id]) => only === undefined || only.includes(id)).flatMap(([id, devices]) => devices.flatMap((device) => ["light", "dark"].map((theme) => [id, device, theme])));
}

async function main() {
  const { server, base } = await serve();
  if (process.argv.includes("--serve")) {
    process.stdout.write(`Serving the screens at ${base}H1.html (Ctrl+C to stop)\n`);
    return;
  }
  if (!existsSync(join(ROOT, "app", "public", "fonts.css"))) throw new Error("run `pnpm generate` first: the pages use app/public/fonts.css");
  const out = resolve(process.argv.slice(2).find((argument) => !argument.startsWith("--")) ?? DEFAULT_OUT);
  mkdirSync(out, { recursive: true });
  const { chromium } = await import(join(ROOT, "node_modules", "@playwright", "test", "index.mjs"));
  const browser = await chromium.launch();
  const problems = [];
  try {
    for (const shot of shots()) problems.push(...(await shoot(browser, base, out, shot)));
  } finally {
    await browser.close();
    server.close();
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`${String(shots().length)} pictures in ${out}\n`);
}

await main();
