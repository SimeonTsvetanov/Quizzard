// Stands in for the player's built page (`@simeonts/quizzard-quiz-player/template.html?raw`) in unit tests: the page is
// made by `pnpm build`, and a test run on a clean checkout has none (vitest.config.ts points the import here).
const template = "";

// eslint-disable-next-line no-restricted-syntax -- because a `?raw` import is read through the module's default export
export default template;
