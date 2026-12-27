import { type Page, expect, test } from "@playwright/test";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { atRest, stageFaults } from "../e2e/support/stage-overlap.ts";
import { BG_QUIZ, BG_QUIZ_ID, axeFindings, joinPhone, openRoom, toQuestion } from "./support/host.ts";
import { allowClipboard, bgInvitation, clipboard, copyInvite, latePart, shareInvite, shareSheet, sharedData } from "./support/invite.ts";
import { openAudience, openTeamsScreen } from "./support/room-page.ts";

// The host sends the room's link (docs/DECISIONS.md 2026-12-27): "Share" and "Copy invitation" under the PIN and, during
// the game, in the menu while the room still takes a team; what they send, letter for letter; never in the audience's
// window; and the lobby at every size it supports, with no team, one and thirteen.

/** The test quiz in a language of the game, under another name when asked. */
const quizIn = (language: string, name = BG_QUIZ.quiz.name): object => ({ ...BG_QUIZ, quiz: { ...BG_QUIZ.quiz, language, name } });
/** The room's address as the invitation has it. */
const originOf = (baseURL: string | undefined): string => new URL(baseURL ?? "").origin;

/** The lobby of a room for a quiz; returns the PIN. */
async function lobby(page: Page, quiz: object = BG_QUIZ): Promise<string> {
  await openTeamsScreen(page, quiz);
  return openRoom(page, BG_QUIZ_ID);
}

/** Opens the menu of the stage. */
async function openMenu(page: Page): Promise<void> {
  await control(page, "menu").click();
  await expect(page.locator('[data-dialog="menu"]')).toBeVisible();
}

test("one press copies the invitation and the button says so for a moment", async ({ page, context, baseURL }) => {
  await allowClipboard(context);
  const pin = await lobby(page);
  const row = stage(page).locator("[data-invite-row]");
  await copyInvite(page).click();
  await expect(row.getByRole("status")).toHaveText("Копирано!");
  await expect(copyInvite(page)).toHaveAttribute("data-copied", "");
  expect(await clipboard(page)).toBe(bgInvitation(originOf(baseURL), pin));
  await expect(copyInvite(page)).not.toHaveAttribute("data-copied", "");
  await expect(row.getByRole("status")).toHaveText("");
  // By the keyboard too: the focus stays on the button.
  await copyInvite(page).focus();
  await page.keyboard.press("Enter");
  await expect(copyInvite(page)).toHaveAttribute("data-copied", "");
  await expect(copyInvite(page)).toBeFocused();
});

for (const { lang, name, text } of [
  { lang: "en", name: "Pub night", text: ["🧙 Join “Pub night”!", "Grab your team, pick a hero and let's see who knows the most 😎", "Room code: "] },
  { lang: "de", name: "", text: ["🧙 Spiel mit beim Quiz!", "Schnapp dir dein Team, such dir einen Helden aus und zeigt, was ihr wisst 😎", "Code: "] },
]) {
  test(`the invitation speaks the game's language: ${lang}${name === "" ? ", a quiz with no name" : ""}`, async ({ page, context, baseURL }) => {
    await allowClipboard(context);
    const pin = await lobby(page, quizIn(lang, name));
    await copyInvite(page).click();
    await expect(copyInvite(page)).toHaveAttribute("data-copied", "");
    const [first, second, code] = text;
    expect(await clipboard(page)).toBe(`${first ?? ""}\n${second ?? ""}\n👉 ${originOf(baseURL)}/join#${pin}\n${code ?? ""}${pin.slice(0, 3)} ${pin.slice(3)}`);
  });
}

test("with the game's heroes switched off, the invitation speaks of none", async ({ page, context }) => {
  await allowClipboard(context);
  await openTeamsScreen(page, BG_QUIZ);
  await stage(page).locator("[data-heroes-switch]").uncheck();
  await openRoom(page, BG_QUIZ_ID);
  await copyInvite(page).click();
  await expect(copyInvite(page)).toHaveAttribute("data-copied", "");
  expect((await clipboard(page)).split("\n")[1]).toBe("Събери отбора и да видим кой знае най-много 😎");
});

test("Share hands the device's sheet the text alone, so no app gets the address twice", async ({ page, baseURL }) => {
  await shareSheet(page, true);
  const pin = await lobby(page);
  await shareInvite(page).click();
  await expect.poll(() => sharedData(page)).toEqual([{ text: bgInvitation(originOf(baseURL), pin) }]);
});

test("Share on a device without a sheet: WhatsApp, the address whole with its #PIN", async ({ page, baseURL }) => {
  await shareSheet(page, false);
  const pin = await lobby(page);
  await shareInvite(page).click();
  const href = await page.getByRole("link", { name: "WhatsApp" }).getAttribute("href") ?? "";
  expect(href).toContain(`join%23${pin}`);
  expect(new URL(href).searchParams.get("text")).toBe(bgInvitation(originOf(baseURL), pin));
});

test("a clipboard that refuses: a window says so and shows the text, selected", async ({ page, baseURL }) => {
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError")); });
  const pin = await lobby(page);
  await copyInvite(page).click();
  const dialog = page.locator('[data-dialog="invite"]');
  await expect(dialog.getByRole("heading")).toHaveText("Поканата не се копира");
  await expect(dialog.getByRole("textbox")).toHaveValue(bgInvitation(originOf(baseURL), pin));
  await expect(dialog.getByRole("textbox")).toBeFocused();
  const selected = await dialog.getByRole("textbox").evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd));
  expect(selected).toBe(bgInvitation(originOf(baseURL), pin));
  expect(await axeFindings(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(copyInvite(page)).toBeFocused();
});

test("the audience's window has no button of the invitation; the host's own panel does", async ({ page, context, baseURL }) => {
  await allowClipboard(context);
  const pin = await lobby(page);
  const audience = await openAudience(page);
  await expect(audience.locator('[data-view="lobby"]')).toBeVisible();
  await expect(audience.locator("[data-invite]")).toHaveCount(0);
  await expect(page.locator('[data-invite="copy"]:visible')).toHaveCount(1);
  await page.bringToFront();
  await page.locator('[data-invite="copy"]:visible').click();
  await expect(page.locator('[data-invite="copy"]:visible')).toHaveAttribute("data-copied", "");
  expect(await clipboard(page)).toBe(bgInvitation(originOf(baseURL), pin));
});

test("during the game the menu has the same two, until the podium", async ({ page, context, baseURL }) => {
  await allowClipboard(context);
  const pin = await lobby(page);
  const origin = originOf(baseURL);
  const owls = await joinPhone(origin, pin, { name: "Сови", hero: "duck" });
  try {
    await expect(stage(page).locator(".qp-team")).toHaveCount(1);
    await openMenu(page);
    await expect(latePart(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await toQuestion(page);
    await openMenu(page);
    await expect(latePart(page).getByRole("heading")).toHaveText("Закъснял отбор?");
    await expect(latePart(page).locator(".qp-invite-where")).toContainText(`${pin.slice(0, 3)} ${pin.slice(3)}`);
    await latePart(page).locator('[data-invite="copy"]').click();
    await expect(latePart(page).locator('[data-invite="copy"]')).toHaveAttribute("data-copied", "");
    expect(await clipboard(page)).toBe(bgInvitation(origin, pin));
    expect(await axeFindings(page)).toEqual([]);
    // The podium: the room has ended, the menu offers it no more.
    await page.locator('[data-dialog="menu"] [data-jump-screen="final"]').last().click();
    await expect(stage(page).locator('[data-view="final"]')).toBeVisible();
    await openMenu(page);
    await expect(latePart(page)).toHaveCount(0);
  } finally {
    owls.phone.close();
  }
});

/** The screens the lobby supports: a tablet both ways, laptops, a full screen, phones both ways. */
const SIZES = [[1400, 840], [900, 1290], [1280, 720], [1920, 1080], [390, 844], [360, 640], [740, 360]] as const;
/** Thirteen heroes, one per team: the room gives a hero to a second team only when none is free. */
const HEROES = ["wizard", "banana-nerd", "banana-grump", "banana-goof", "alien", "duck", "unicorn", "stichy", "monkey", "rat", "dragon", "cow", "beaver"];

/** What is wrong with the lobby at every size: parts over each other, a cut label, a button smaller than a finger. */
async function faultsAtEverySize(page: Page, when: string): Promise<string[]> {
  const faults: string[] = [];
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await atRest(page);
    const own = await stageFaults(page, ".qp-teams-box");
    const buttons = await stage(page).locator("[data-invite]").evaluateAll((all) => all.flatMap((button) => {
      const box = button.getBoundingClientRect();
      const plate = button.closest(".qp-lobby-join")?.getBoundingClientRect();
      const isCut = [...button.querySelectorAll("span")].some((words) => words.scrollWidth > words.clientWidth + 1);
      const isOut = plate !== undefined && (box.left < plate.left - 1 || box.right > plate.right + 1);
      return [...(box.height < 43.5 ? ["lower than 44 px"] : []), ...(isCut ? ["a cut label"] : []), ...(isOut ? ["wider than its plate"] : [])];
    }));
    faults.push(...[...own, ...buttons].map((fault) => `${when}, ${String(width)}×${String(height)}: ${fault}`));
  }
  return faults;
}

for (const lang of ["bg", "en", "de"]) {
  test(`the lobby with its two buttons fits every screen, with no team, one and thirteen: ${lang}`, async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    const pin = await lobby(page, quizIn(lang));
    expect(await faultsAtEverySize(page, "no team")).toEqual([]);
    const phones = [];
    try {
      for (const count of [1, 13]) {
        while (phones.length < count) phones.push(await joinPhone(originOf(baseURL), pin, { name: `Последните в класирането ${String(phones.length + 1)}`, hero: HEROES[phones.length] ?? "" }));
        await expect(stage(page).locator(".qp-team")).toHaveCount(count);
        expect(await faultsAtEverySize(page, `${String(count)} teams`)).toEqual([]);
      }
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        expect(await axeFindings(page), colorScheme).toEqual([]);
      }
    } finally {
      for (const { phone } of phones) phone.close();
    }
  });
}
