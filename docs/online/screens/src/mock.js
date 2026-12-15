// What the player does in code that a still picture needs too: each stage's canvas is fitted to its box as
// ui/stage.ts `fit()` does (the same design sizes: 1600 × 900 at 16:9, wider or taller as the box is; an upright box
// a narrower canvas), and a dialog marked `data-modal` is opened as a modal, so it has the app's dimmed, blurred
// backdrop. Then the page says it is ready (shoot.mjs waits for `data-mock-ready`).

/** ui/stage.ts `designOf`: the design size of a box. */
function designOf(width, height) {
  const ratio = width / height;
  if (ratio >= 1.2) {
    const designWidth = Math.max(1600, 900 * ratio);
    return { width: designWidth, height: designWidth / ratio, shape: "wide" };
  }
  const between = Math.min(1, Math.max(0, (ratio - 0.75) / (1.2 - 0.75)));
  const designWidth = 820 + between * (1300 - 820);
  return { width: designWidth, height: designWidth / ratio, shape: "tall" };
}

/** ui/stage.ts `fit`: scales one stage's canvas to its box and tells the views its shape. */
function fit(stage) {
  const canvas = stage.querySelector(":scope > .qp-canvas");
  const { width, height } = stage.getBoundingClientRect();
  if (canvas === null || width === 0 || height === 0) return;
  const design = designOf(width, height);
  const scale = width / design.width;
  canvas.style.width = `${String(design.width)}px`;
  canvas.style.height = `${String(design.height)}px`;
  canvas.style.transform = `scale(${String(scale)})`;
  canvas.style.setProperty("--qp-touch", `${String(Math.ceil(44 / scale))}px`);
  stage.setAttribute("data-shape", design.shape);
  stage.toggleAttribute("data-compact", scale < 0.46);
  stage.toggleAttribute("data-one-part", stage.dataset.stage === "live" && (design.shape === "tall" || scale < 0.46));
}

for (const stage of document.querySelectorAll(".qp-stage")) fit(stage);
for (const dialog of document.querySelectorAll("dialog[data-modal]")) dialog.showModal();
// A field marked `data-mock-focus` has the focus, as while a team types into it (the keyboard pictures).
document.querySelector("[data-mock-focus]")?.focus();
requestAnimationFrame(() => {
  for (const stage of document.querySelectorAll(".qp-stage")) fit(stage);
  document.documentElement.setAttribute("data-mock-ready", "");
});
