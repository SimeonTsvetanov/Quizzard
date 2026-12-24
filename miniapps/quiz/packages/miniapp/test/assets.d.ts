// A binary fixture as a `data:` URL (Vite `?inline`): this package's tests have no Node types to read files with.
declare module "*?inline" {
  const url: string;
  export default url;
}
