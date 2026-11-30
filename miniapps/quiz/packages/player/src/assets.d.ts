// Side-effect stylesheet imports (Vite bundles them; `tsc` only needs to know they exist).
declare module "*.css";
// An SVG as its text (Vite `?raw`): the brand's logo, drawn from Quizzard's own file.
declare module "*.svg?raw" {
  const text: string;
  export default text;
}
// Vite's glob import, as heroes/catalogue.ts uses it (eager, one export per file): every file of a folder at build time.
interface ImportMeta {
  glob<T>(pattern: string, options: { readonly query: string; readonly import: string; readonly eager: true }): Record<string, T>;
}
