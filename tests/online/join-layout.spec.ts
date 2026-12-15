import { expect, test } from "@playwright/test";
import { joinAs, joinTitle, nameField, openJoinPhone, openRoom, pinField, primaryButton } from "./support/join-page.ts";
import { HEIGHT, checkEveryPhone, expectAbove } from "./support/look.ts";

// The phone page's look on phones (online PLAN ON-06a; design: phone-first, a11y): the PIN (P1), the team (P2) and the
// lobby (P3) at 320, 360, 390 and 430 px, light and dark — no sideways scrolling, no serious axe finding (at 360 px) —
// and on a 360 × 740 phone the name field and the main button of P2 in the top 55 % of the screen while the name is typed:
// the keyboard takes the rest, and the page's viewport (`interactive-widget=resizes-content`) shrinks to it, so the
// window is made that small here. One phone goes through every width and scheme of a screen (one seat, one room for the
// file: the room server's limits).

test.describe.configure({ mode: "serial" });

test("P1, P2 and P3 fit 320 to 430 px phones, light and dark, and pass axe", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const room = await openRoom(page);
  const phone = await openJoinPhone(browser, baseURL ?? "");
  try {
    await expect(pinField(phone.page)).toBeVisible();
    await checkEveryPhone(phone.page, "P1");
    await pinField(phone.page).fill(room.pin);
    await primaryButton(phone.page).click();
    await expect(joinTitle(phone.page)).toHaveText("Your team");
    await expect(phone.page.locator(".join-hero .qh-still").first()).toBeVisible();
    await checkEveryPhone(phone.page, "P2");
    await test.step("on a 360 × 740 phone with the keyboard up, P2's name field and main button are in the top 55 %", async () => {
      await nameField(phone.page).focus();
      const above = Math.floor(HEIGHT * 0.55);
      await phone.page.setViewportSize({ width: 360, height: above });
      await expect(nameField(phone.page)).toBeInViewport();
      await expectAbove(phone.page, ["#join-team-name", ".join-actions .join-button[data-primary]"], above);
      await phone.page.setViewportSize({ width: 360, height: HEIGHT });
    });
    await joinAs(phone.page, "Night owls with a long team name", "wizard");
    await checkEveryPhone(phone.page, "P3");
  } finally {
    await phone.context.close();
  }
});
