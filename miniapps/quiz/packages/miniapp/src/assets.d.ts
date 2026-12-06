// Side-effect stylesheet imports (Vite bundles them; `tsc` only needs to know they exist).
declare module "*.css";

// A file's text (Vite `?raw`): the player template, built into packages/player/dist before the app.
declare module "*?raw" {
  const text: string;
  export default text;
}

// Vite's base path: the app's `base`, which is `app.config.basePath` ("/Quizzard/"); "/" under Vitest. Its mode:
// "production", "e2e" (the e2e build, app/test/vite.e2e.config.ts), "development" or "test" (Vitest).
interface ImportMeta {
  readonly env: { readonly BASE_URL: string; readonly MODE: string };
}
