// Side-effect stylesheet imports (Vite bundles them; `tsc` only needs to know they exist).
declare module "*.css";
// An SVG as its text (Vite `?raw`): the brand's logo, drawn from Quizmage's own file.
declare module "*.svg?raw" {
  const text: string;
  export default text;
}
// Vite's glob import, as heroes/catalogue.ts uses it (eager, one export per file): every file of a folder at build time.
interface ImportMeta {
  glob<T>(pattern: string, options: { readonly query: string; readonly import: string; readonly eager: true }): Record<string, T>;
}
// A stylesheet as its text (Vite `?raw`): the heroes' paint, palette and rig for the mascot validator (heroes/sheets.ts).
declare module "*.css?raw" {
  const text: string;
  export default text;
}
