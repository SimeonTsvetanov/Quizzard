import { expect, test, type Locator } from "@playwright/test";

// Pressing a control as a person does (hotfix 0.45.1, LEARNINGS 2026-12-02): Moni could not see his shootout marks take,
// and every spec had pressed them with `locator.click()` and read `aria-pressed`, never what the host sees. A person
// scrolls to a control, puts the pointer (or a finger) on its centre and presses there: whatever is drawn on top gets the
// press. So: no `force`, no `dispatchEvent`, no keyboard — the element at the centre must be the control itself (or a
// part of it), then a real mouse click, or a tap on a touch project.

/**
 * What is drawn on top at the centre of `control`: empty when it is the control or a part of it, else a description.
 * @param control - the control
 * @returns the centre in page px and what is on top there
 */
export async function hitAt(control: Locator): Promise<{ readonly x: number; readonly y: number; readonly onTop: string }> {
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  if (box === null) throw new Error(`${control.toString()} is not drawn`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const onTop = await control.evaluate((element, [px = 0, py = 0]) => {
    const top = document.elementFromPoint(px, py);
    if (top !== null && (top === element || element.contains(top))) return "";
    return top === null ? "nothing (outside the window)" : `${top.tagName.toLowerCase()}.${top.getAttribute("class") ?? ""}`;
  }, [x, y]);
  return { x, y, onTop };
}

/**
 * Presses `control` with a real pointer at its centre (a tap where the project has touch), after checking that the
 * control is what is drawn there.
 * @param control - the control
 */
export async function press(control: Locator): Promise<void> {
  const { x, y, onTop } = await hitAt(control);
  expect(onTop, `on top at the centre of ${control.toString()}`).toBe("");
  const page = control.page();
  if (test.info().project.use.hasTouch === true) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/**
 * Where `control` runs past the window or past `box` (the card it belongs to): empty when it stands inside both.
 * @param control - the control
 * @param box - what holds it
 */
export async function sticksOut(control: Locator, box: Locator): Promise<string> {
  return box.evaluate((holder, element) => {
    const inner = element.getBoundingClientRect();
    const outer = holder.getBoundingClientRect();
    const past = [inner.left < -1 && "the window's left", inner.right > innerWidth + 1 && "the window's right", inner.left < outer.left - 1 && "its box's left", inner.right > outer.right + 1 && "its box's right"].filter(Boolean);
    return past.length === 0 ? "" : `${element.textContent} runs past ${past.join(", ")} (${String(Math.round(inner.left))}–${String(Math.round(inner.right))} px)`;
  }, await control.elementHandle());
}

/**
 * How a control looks: its fill and its text colour (a toggle that is on must look different from one that is off).
 * @param control - the control
 */
export function looks(control: Locator): Promise<string> {
  return control.evaluate((element) => {
    const style = getComputedStyle(element);
    return `${style.backgroundColor} ${style.color}`;
  });
}
